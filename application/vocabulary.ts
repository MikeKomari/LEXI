import type { LexiDatabase } from "./repositories";
import {
  conceptSchema,
  exampleSchema,
  languageEntrySchema,
  validate,
  type Concept,
  type Example,
  type LanguageEntry,
  type Relationship,
} from "@/domain/entities";
import { fail, issue, type DomainResult } from "@/domain/errors";
import { createId, nowIso, type EntityId } from "@/domain/ids";
import type { LanguageCode } from "@/domain/language";
import { relationshipLabel } from "@/domain/relationships";
import type { Clock, IdSource } from "./capture";

export type VocabularyFilter = {
  query?: string;
  language?: LanguageCode | "all";
  tag?: string | "all";
  includeArchived?: boolean;
};

export type ConceptWithEntries = {
  concept: Concept;
  entries: LanguageEntry[];
};

export type RelationshipView = {
  relationship: Relationship;
  typeLabel: string;
  outgoing: boolean;
  other: Concept | undefined;
  otherForms?: string[];
};

export type ConceptDetail = {
  concept: Concept;
  entries: LanguageEntry[];
  examples: Example[];
  relationships: RelationshipView[];
};

export function conceptMatches(
  concept: Concept,
  entries: readonly LanguageEntry[],
  filter: VocabularyFilter,
): boolean {
  if (!filter.includeArchived && concept.archivedAt !== undefined) {
    return false;
  }

  const language = filter.language ?? "all";
  if (language !== "all" && !entries.some((entry) => entry.language === language)) {
    return false;
  }

  const tag = filter.tag ?? "all";
  if (tag !== "all" && !concept.tags.includes(tag)) {
    return false;
  }

  const query = (filter.query ?? "").trim().toLowerCase();
  if (!query) return true;

  const haystack = [
    concept.label,
    concept.notes,
    ...concept.tags,
    ...entries.flatMap((entry) => [entry.writtenForm, entry.reading, entry.meaning, entry.notes]),
  ]
    .join(" ")
    .toLowerCase();

  return haystack.includes(query);
}

export async function listVocabulary(
  db: LexiDatabase,
  filter: VocabularyFilter = {},
): Promise<ConceptWithEntries[]> {
  return db.run(async (stores) => {
    const concepts = await stores.concepts.all({ includeArchived: true });
    const entries = await stores.languageEntries.all({ includeArchived: true });

    const byConcept = new Map<EntityId, LanguageEntry[]>();
    for (const entry of entries) {
      const bucket = byConcept.get(entry.conceptId);
      if (bucket) {
        bucket.push(entry);
      } else {
        byConcept.set(entry.conceptId, [entry]);
      }
    }

    return concepts
      .map((concept) => ({ concept, entries: byConcept.get(concept.id) ?? [] }))
      .filter((row) => conceptMatches(row.concept, row.entries, filter))
      .sort((a, b) => a.concept.label.localeCompare(b.concept.label));
  });
}

export async function collectTags(db: LexiDatabase): Promise<string[]> {
  const concepts = await db.run((stores) => stores.concepts.all({ includeArchived: true }));
  const tags = new Set<string>();
  for (const concept of concepts) {
    for (const tag of concept.tags) tags.add(tag);
  }
  return [...tags].sort();
}

export async function getConceptDetail(
  db: LexiDatabase,
  conceptId: EntityId,
): Promise<ConceptDetail | undefined> {
  return db.run(async (stores): Promise<ConceptDetail | undefined> => {
    const concept = await stores.concepts.find(conceptId);
    if (!concept) return undefined;

    const allEntries = await stores.languageEntries.all({ includeArchived: true });
    const entries = allEntries
      .filter((entry) => entry.conceptId === conceptId)
      .sort((a, b) => a.language.localeCompare(b.language));
    const entryIds = new Set(entries.map((entry) => entry.id));

    const allExamples = await stores.examples.all({ includeArchived: true });
    const examples = allExamples
      .filter((example) => entryIds.has(example.languageEntryId))
      .sort((a, b) => a.position - b.position);

    const allRelationships = await stores.relationships.all({ includeArchived: true });
    const relationships = allRelationships.filter(
      (relationship) =>
        relationship.sourceConceptId === conceptId || relationship.targetConceptId === conceptId,
    );

    const allConcepts = await stores.concepts.all({ includeArchived: true });
    const conceptById = new Map(allConcepts.map((item) => [item.id, item] as const));

    return {
      concept,
      entries,
      examples,
      relationships: relationships.map((relationship) => {
        const outgoing = relationship.sourceConceptId === conceptId;
        const otherId = outgoing ? relationship.targetConceptId : relationship.sourceConceptId;
        const otherForms = allEntries
          .filter((entry) => entry.conceptId === otherId)
          .map((entry) => entry.writtenForm);
        return {
          relationship,
          typeLabel: relationshipLabel(relationship.type),
          outgoing,
          other: conceptById.get(otherId),
          otherForms: [...new Set(otherForms)],
        };
      }),
    };
  });
}

export async function updateConcept(
  db: LexiDatabase,
  conceptId: EntityId,
  patch: { label?: string; notes?: string; tags?: readonly string[] },
  options: { clock?: Clock } = {},
): Promise<DomainResult<Concept>> {
  const at = nowIso(options.clock);

  return db.run(async (stores) => {
    const existing = await stores.concepts.find(conceptId);
    if (!existing) {
      return fail<Concept>([
        issue("LEXI-DB-001", `concepts.${conceptId}`, `No concept with id "${conceptId}".`),
      ]);
    }

    const parsed = validate(
      conceptSchema,
      {
        ...existing,
        label: patch.label === undefined ? existing.label : patch.label.trim(),
        notes: patch.notes === undefined ? existing.notes : patch.notes.trim(),
        tags:
          patch.tags === undefined
            ? existing.tags
            : [...new Set(patch.tags.map((tag) => tag.trim()).filter(Boolean))],
        updatedAt: at,
      },
      "LEXI-JSON-001",
      `concepts.${conceptId}`,
    );

    if (!parsed.ok) return parsed;

    await stores.concepts.put(parsed.value);
    return parsed;
  });
}

export async function updateEntry(
  db: LexiDatabase,
  entryId: EntityId,
  patch: { writtenForm?: string; reading?: string; meaning?: string; notes?: string },
  options: { clock?: Clock } = {},
): Promise<DomainResult<LanguageEntry>> {
  const at = nowIso(options.clock);

  return db.run(async (stores) => {
    const existing = await stores.languageEntries.find(entryId);
    if (!existing) {
      return fail<LanguageEntry>([
        issue(
          "LEXI-DB-001",
          `languageEntries.${entryId}`,
          `No language entry with id "${entryId}".`,
        ),
      ]);
    }

    const parsed = validate(
      languageEntrySchema,
      {
        ...existing,
        writtenForm: patch.writtenForm === undefined ? existing.writtenForm : patch.writtenForm.trim(),
        reading: patch.reading === undefined ? existing.reading : patch.reading.trim(),
        meaning: patch.meaning === undefined ? existing.meaning : patch.meaning.trim(),
        notes: patch.notes === undefined ? existing.notes : patch.notes.trim(),
        updatedAt: at,
      },
      "LEXI-JSON-001",
      `languageEntries.${entryId}`,
    );

    if (!parsed.ok) return parsed;

    await stores.languageEntries.put(parsed.value);
    return parsed;
  });
}

export async function addExample(
  db: LexiDatabase,
  languageEntryId: EntityId,
  input: { text: string; translation?: string; notes?: string },
  options: { clock?: Clock; idSource?: IdSource } = {},
): Promise<DomainResult<Example>> {
  const at = nowIso(options.clock);

  return db.run(async (stores) => {
    const entry = await stores.languageEntries.find(languageEntryId);
    if (!entry) {
      return fail<Example>([
        issue(
          "LEXI-REF-001",
          `examples.${languageEntryId}`,
          `No language entry with id "${languageEntryId}".`,
        ),
      ]);
    }

    const siblings = (await stores.examples.all({ includeArchived: true })).filter(
      (example) => example.languageEntryId === languageEntryId,
    );
    const position = siblings.reduce((max, example) => Math.max(max, example.position + 1), 0);

    const parsed = validate(
      exampleSchema,
      {
        id: createId("example", options.idSource),
        languageEntryId,
        text: input.text.trim(),
        translation: input.translation?.trim() ?? "",
        notes: input.notes?.trim() ?? "",
        position,
        createdAt: at,
        updatedAt: at,
      },
      "LEXI-JSON-001",
      `examples.${languageEntryId}`,
    );

    if (!parsed.ok) return parsed;

    await stores.examples.put(parsed.value);
    return parsed;
  });
}

export async function removeExample(
  db: LexiDatabase,
  exampleId: EntityId,
  options: { clock?: Clock } = {},
): Promise<void> {
  await db.run((stores) => stores.examples.archive(exampleId, nowIso(options.clock)));
}

export type VocabularyCounts = {
  concepts: number;
  entries: number;
  byLanguage: Record<LanguageCode, number>;
  examples: number;
  relationships: number;
};

export async function vocabularyCounts(db: LexiDatabase): Promise<VocabularyCounts> {
  return db.run(async (stores) => {
    const concepts = await stores.concepts.all();
    const entries = await stores.languageEntries.all();
    const examples = await stores.examples.all();
    const relationships = await stores.relationships.all();

    const byLanguage: Record<LanguageCode, number> = { zh: 0, ja: 0, ko: 0 };
    for (const entry of entries) {
      byLanguage[entry.language] += 1;
    }

    return {
      concepts: concepts.length,
      entries: entries.length,
      byLanguage,
      examples: examples.length,
      relationships: relationships.length,
    };
  });
}
