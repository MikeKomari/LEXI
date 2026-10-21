import type { LexiDatabase } from "./repositories";
import {
  conceptSchema,
  exampleSchema,
  languageEntrySchema,
  relationshipSchema,
  reviewStateSchema,
  validate,
  type Concept,
  type Example,
  type LanguageEntry,
  type LegacyFieldSet,
  type Relationship,
  type ReviewState,
} from "@/domain/entities";
import { fail, ok, type DomainIssue, type DomainResult } from "@/domain/errors";
import { createId, nowIso, type EntityId } from "@/domain/ids";
import type { LanguageCode } from "@/domain/language";
import {
  LEGACY_COLUMNS,
  LEGACY_SOURCE,
  emptyLegacyRecord,
  legacyStatusLabel,
  masteryForStatus,
  readLegacyCsv,
  writeLegacyCsv,
  type LegacyCsvReading,
  type LegacyCsvRecord,
  type LegacyRowDraft,
} from "@/domain/legacy-csv";
import { newReviewState } from "@/domain/review";
import { expectedDirection } from "@/domain/relationships";
import type { Clock, IdSource } from "./capture";
import { normalizeTags } from "./capture";

export type SkippedRow = { line: number; writtenForm: string; reason: string };

export type LegacyImportPreview = {
  reading: LegacyCsvReading;
  importable: LegacyRowDraft[];
  skipped: SkippedRow[];
  byLanguage: Record<LanguageCode, number>;
  examples: number;
  collocations: number;
};

export type LegacyImportResult = {
  concepts: number;
  entries: number;
  examples: number;
  relationships: number;
  placeholders: number;
  skipped: SkippedRow[];
};

async function liveChineseForms(db: LexiDatabase): Promise<Set<string>> {
  return db.read(async (stores) => {
    const [concepts, entries] = await Promise.all([stores.concepts.all(), stores.languageEntries.all()]);
    const live = new Set(concepts.map((concept) => concept.id));
    return new Set(
      entries
        .filter((entry) => entry.language === "zh" && live.has(entry.conceptId))
        .map((entry) => entry.writtenForm.trim()),
    );
  });
}

/** Rows whose Chinese word is already stored, or repeated in the file, are skipped rather than doubled. */
function splitDuplicates(rows: readonly LegacyRowDraft[], stored: ReadonlySet<string>) {
  const seen = new Set<string>();
  const importable: LegacyRowDraft[] = [];
  const skipped: SkippedRow[] = [];
  for (const row of rows) {
    const form = row.zh.writtenForm;
    if (stored.has(form)) {
      skipped.push({ line: row.line, writtenForm: form, reason: "Already in your vocabulary." });
    } else if (seen.has(form)) {
      skipped.push({ line: row.line, writtenForm: form, reason: "Appears earlier in this file." });
    } else {
      seen.add(form);
      importable.push(row);
    }
  }
  return { importable, skipped };
}

/** Reads the file and reports what an import would write. Nothing is written. */
export async function previewLegacyImport(db: LexiDatabase, text: string): Promise<LegacyImportPreview> {
  const reading = readLegacyCsv(text);
  const { importable, skipped } = splitDuplicates(reading.rows, await liveChineseForms(db));
  const byLanguage: Record<LanguageCode, number> = { zh: 0, ja: 0, ko: 0 };
  for (const row of importable) {
    byLanguage.zh += 1;
    if (row.ja) byLanguage.ja += 1;
    if (row.ko) byLanguage.ko += 1;
  }
  return {
    reading,
    importable,
    skipped,
    byLanguage,
    examples: importable.filter((row) => row.example).length,
    collocations: importable.reduce((sum, row) => sum + row.collocations.length, 0),
  };
}

/**
 * Writes the rows in one transaction: a concept per row with up to three
 * language entries, the example on the Chinese entry, a review state per
 * entry, a legacy field set for the unmapped columns, and a collocation link
 * per fragment (TSD D-013). A fragment that is not a word yet becomes a
 * placeholder concept, which a later enrichment adopts.
 */
export async function commitLegacyImport(
  db: LexiDatabase,
  rows: readonly LegacyRowDraft[],
  options: { clock?: Clock; idSource?: IdSource } = {},
): Promise<DomainResult<LegacyImportResult>> {
  const at = nowIso(options.clock);

  return db.run(async (stores) => {
    const [concepts, entries] = await Promise.all([stores.concepts.all(), stores.languageEntries.all()]);
    const liveConcepts = new Map(concepts.map((concept) => [concept.id, concept]));
    const zhIndex = new Map<string, Concept>();
    const withEntries = new Set<EntityId>();
    for (const entry of entries) {
      const concept = liveConcepts.get(entry.conceptId);
      if (!concept || entry.archivedAt !== undefined) continue;
      withEntries.add(concept.id);
      if (entry.language === "zh") zhIndex.set(entry.writtenForm.trim(), concept);
    }
    const placeholderIndex = new Map<string, Concept>();
    for (const concept of concepts) {
      if (!withEntries.has(concept.id)) placeholderIndex.set(concept.label.trim().toLowerCase(), concept);
    }

    // Re-checked inside the transaction, in case another tab added a word since the preview.
    const { importable, skipped } = splitDuplicates(rows, new Set(zhIndex.keys()));

    const issues: DomainIssue[] = [];
    const newConcepts: Concept[] = [];
    const newEntries: LanguageEntry[] = [];
    const newExamples: Example[] = [];
    const newStates: ReviewState[] = [];
    const newRelationships: Relationship[] = [];
    const legacy: LegacyFieldSet[] = [];
    let placeholders = 0;

    function checked<T>(result: DomainResult<T>): T | undefined {
      if (result.ok) return result.value;
      issues.push(...result.issues);
      return undefined;
    }

    function makeConcept(label: string, notes: string, tags: readonly string[], path: string) {
      const concept = checked(
        validate(
          conceptSchema,
          {
            id: createId("concept", options.idSource),
            label,
            notes,
            tags: normalizeTags(tags),
            createdAt: at,
            updatedAt: at,
          },
          "LEXI-CSV-001",
          path,
        ),
      );
      if (concept) newConcepts.push(concept);
      return concept;
    }

    const rowConcepts: [LegacyRowDraft, Concept][] = [];

    for (const row of importable) {
      const path = `csv.line${row.line}`;
      const placeholder = placeholderIndex.get(row.zh.writtenForm.toLowerCase());
      let concept: Concept | undefined;
      if (placeholder) {
        // An earlier link already points at this word: the row fills it in.
        placeholderIndex.delete(row.zh.writtenForm.toLowerCase());
        concept = { ...placeholder, label: row.label, notes: row.conceptNotes, tags: normalizeTags(row.tags), updatedAt: at };
        newConcepts.push(concept);
      } else {
        concept = makeConcept(row.label, row.conceptNotes, row.tags, path);
      }
      if (!concept) continue;
      zhIndex.set(row.zh.writtenForm, concept);
      rowConcepts.push([row, concept]);

      for (const language of ["zh", "ja", "ko"] as const) {
        const draft = row[language];
        if (!draft) continue;
        const entry = checked(
          validate(
            languageEntrySchema,
            {
              id: createId("languageEntry", options.idSource),
              conceptId: concept.id,
              language,
              ...draft,
              createdAt: at,
              updatedAt: at,
            },
            "LEXI-CSV-001",
            `${path}.${language}`,
          ),
        );
        if (!entry) continue;
        newEntries.push(entry);

        // The CSV's status describes the Chinese word. The other languages start new (per-language review).
        const status = language === "zh" ? row.status : "new";
        const state = checked(
          validate(
            reviewStateSchema,
            { ...newReviewState(entry.id, at), status, mastery: masteryForStatus(status) },
            "LEXI-CSV-001",
            `${path}.${language}.review`,
          ),
        );
        if (state) newStates.push(state);

        if (language === "zh" && row.example) {
          const example = checked(
            validate(
              exampleSchema,
              {
                id: createId("example", options.idSource),
                languageEntryId: entry.id,
                text: row.example.text,
                translation: row.example.translation,
                notes: "",
                position: 0,
                createdAt: at,
                updatedAt: at,
              },
              "LEXI-CSV-001",
              `${path}.example`,
            ),
          );
          if (example) newExamples.push(example);
        }
      }

      if (Object.keys(row.legacyFields).length > 0) {
        legacy.push({ recordId: concept.id, source: LEGACY_SOURCE, fields: row.legacyFields });
      }
    }

    // Collocations last, so a fragment that is itself a row in this file links to that row.
    for (const [row, concept] of rowConcepts) {
      for (const fragment of row.collocations) {
        let target = zhIndex.get(fragment) ?? placeholderIndex.get(fragment.toLowerCase());
        if (!target) {
          target = makeConcept(fragment, "", [], `csv.line${row.line}.collocations`);
          if (!target) continue;
          placeholderIndex.set(fragment.toLowerCase(), target);
          placeholders += 1;
        }
        if (target.id === concept.id) continue;
        const relationship = checked(
          validate(
            relationshipSchema,
            {
              id: createId("relationship", options.idSource),
              sourceConceptId: concept.id,
              targetConceptId: target.id,
              type: "collocation",
              direction: expectedDirection("collocation"),
              note: "",
              createdAt: at,
              updatedAt: at,
            },
            "LEXI-CSV-001",
            `csv.line${row.line}.collocations`,
          ),
        );
        if (relationship) newRelationships.push(relationship);
      }
    }

    if (issues.length > 0) return fail(issues);

    await Promise.all([
      stores.concepts.putMany(newConcepts),
      stores.languageEntries.putMany(newEntries),
      stores.examples.putMany(newExamples),
      stores.reviewStates.putMany(newStates),
      stores.relationships.putMany(newRelationships),
      stores.legacyFieldSets.putMany(legacy),
    ]);

    return ok({
      concepts: rowConcepts.length,
      entries: newEntries.length,
      examples: newExamples.length,
      relationships: newRelationships.length,
      placeholders,
      skipped,
    });
  });
}

export type VocabularyCsvExport = {
  text: string;
  words: number;
  /** Words with no Chinese entry. The sheet is keyed on 汉字, so they are left out. */
  skippedWithoutChinese: number;
};

/**
 * Every live word in the original 17-column layout, ready for a spreadsheet,
 * and readable again by the importer. Columns LEXI keeps only as legacy
 * fields (part of speech, register, difficulty) come back from those fields.
 */
export async function exportVocabularyCsv(db: LexiDatabase): Promise<VocabularyCsvExport> {
  return db.read(async (stores) => {
    const [concepts, entries, examples, states, relationships, legacy] = await Promise.all([
      stores.concepts.all(),
      stores.languageEntries.all(),
      stores.examples.all(),
      stores.reviewStates.all(),
      stores.relationships.all(),
      stores.legacyFieldSets.all(),
    ]);
    const entriesByConcept = new Map<EntityId, LanguageEntry[]>();
    for (const entry of entries) {
      entriesByConcept.set(entry.conceptId, [...(entriesByConcept.get(entry.conceptId) ?? []), entry]);
    }
    const stateByEntry = new Map(states.map((state) => [state.languageEntryId, state]));
    const legacyByConcept = new Map(legacy.map((set) => [set.recordId, set.fields]));
    const zhForm = (conceptId: EntityId) =>
      entriesByConcept.get(conceptId)?.find((entry) => entry.language === "zh")?.writtenForm;

    const records: LegacyCsvRecord[] = [];
    let skippedWithoutChinese = 0;

    for (const concept of [...concepts].sort(
      (a, b) => a.createdAt.localeCompare(b.createdAt) || a.label.localeCompare(b.label),
    )) {
      const own = entriesByConcept.get(concept.id) ?? [];
      if (own.length === 0) continue;
      const zh = own.find((entry) => entry.language === "zh");
      if (!zh) {
        skippedWithoutChinese += 1;
        continue;
      }
      const ja = own.find((entry) => entry.language === "ja");
      const ko = own.find((entry) => entry.language === "ko");
      const example = examples
        .filter((item) => item.languageEntryId === zh.id)
        .sort((a, b) => a.position - b.position)[0];
      const fields = legacyByConcept.get(concept.id) ?? {};
      const collocations = relationships
        .filter((link) => link.type === "collocation" && link.sourceConceptId === concept.id)
        .map((link) => zhForm(link.targetConceptId) ?? concepts.find((item) => item.id === link.targetConceptId)?.label)
        .filter((form): form is string => Boolean(form));

      records.push({
        ...emptyLegacyRecord(),
        hanzi: zh.writtenForm,
        pinyin: zh.reading,
        meaning: zh.meaning,
        partOfSpeech: fields[LEGACY_COLUMNS.partOfSpeech] ?? "",
        example: example?.text ?? "",
        translation: example?.translation ?? "",
        grammar: zh.notes,
        register: fields[LEGACY_COLUMNS.register] ?? "",
        collocations: collocations.join("/"),
        japanese: ja?.writtenForm ?? "",
        japaneseReading: ja?.reading ?? "",
        korean: ko?.writtenForm ?? "",
        koreanReading: ko?.reading ?? "",
        nuance: concept.notes,
        difficulty: fields[LEGACY_COLUMNS.difficulty] ?? "",
        status: legacyStatusLabel(stateByEntry.get(zh.id)?.status ?? "new"),
        tags: concept.tags.join(", "),
      });
    }

    return { text: writeLegacyCsv(records), words: records.length, skippedWithoutChinese };
  });
}
