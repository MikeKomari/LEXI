import {
  exampleSchema,
  conceptSchema,
  languageEntrySchema,
  relationshipSchema,
  reviewStateSchema,
  validate,
  type CaptureItem,
  type Concept,
  type Example,
  type LanguageEntry,
  type Relationship,
  type ReviewState,
} from "@/domain/entities";
import {
  buildEnrichmentPayload,
  type EnrichmentPromptItem,
  type EnrichmentResponse,
  type EnrichmentResult,
} from "@/domain/enrichment";
import { fail, issue, ok, type DomainIssue, type DomainResult } from "@/domain/errors";
import { createId, nowIso, type EntityId } from "@/domain/ids";
import { LANGUAGE_LABELS, type LanguageCode } from "@/domain/language";
import { expectedDirection } from "@/domain/relationships";
import { newReviewState } from "@/domain/review";
import { normalizeTags, type Clock, type IdSource } from "./capture";
import type { LexiDatabase } from "./repositories";
import { APPLICATION_VERSION } from "./version";

const ENRICHABLE_STATUSES = new Set(["captured", "selected", "enriched", "needs_review"]);

export function isEnrichable(item: CaptureItem): boolean {
  return item.archivedAt === undefined && ENRICHABLE_STATUSES.has(item.status);
}

export type EnrichmentPrompt = {
  text: string;
  itemCount: number;
  captureIds: string[];
};

export async function buildEnrichmentPrompt(
  db: LexiDatabase,
  captureIds: readonly EntityId[],
  options: { clock?: Clock } = {},
): Promise<DomainResult<EnrichmentPrompt>> {
  const all = await db.run((stores) => stores.captureItems.all());
  const wanted = new Set(captureIds);
  const selected = all.filter((item) => wanted.has(item.id) && isEnrichable(item));

  if (selected.length === 0) {
    return fail([
      issue(
        "LEXI-JSON-001",
        "enrichment.items",
        "No selected captures can be enriched. Archived and already-converted items are skipped.",
      ),
    ]);
  }

  const items: EnrichmentPromptItem[] = selected.map((item) => ({
    captureId: item.id,
    sourceText: item.sourceText,
    language: item.language,
    notes: item.notes,
    tags: [...item.tags],
  }));

  const payload = buildEnrichmentPayload({
    applicationVersion: APPLICATION_VERSION,
    generatedAt: nowIso(options.clock),
    items,
  });

  const header = [
    "Enrich these Mandarin vocabulary captures into Chinese, Japanese and Korean entries.",
    "Return one JSON object and nothing else, matching responseShape exactly.",
    "Keep every captureId exactly as supplied.",
  ].join(" ");

  return ok({
    text: `${header}

\`\`\`json
${JSON.stringify(payload, null, 2)}
\`\`\``,
    itemCount: items.length,
    captureIds: items.map((item) => item.captureId),
  });
}

export type EnrichmentPreview = {
  resultCount: number;
  conceptCount: number;
  entryCount: number;
  exampleCount: number;
  relationshipCount: number;
  byLanguage: Record<LanguageCode, number>;
  labels: string[];
  uncertain: string[];
  unknownCaptureIds: string[];
};

export function summarizeEnrichment(
  response: EnrichmentResponse,
  knownCaptureIds: ReadonlySet<string>,
): EnrichmentPreview {
  const byLanguage: Record<LanguageCode, number> = { zh: 0, ja: 0, ko: 0 };
  const labels: string[] = [];
  const uncertain: string[] = [];
  const unknownCaptureIds: string[] = [];
  const conceptLabels = new Set<string>();
  let entryCount = 0;
  let exampleCount = 0;
  let relationshipCount = 0;

  for (const result of response.results) {
    if (!knownCaptureIds.has(result.captureId)) {
      unknownCaptureIds.push(result.captureId);
    }

    const zh = result.entries.find((entry) => entry.language === "zh");
    conceptLabels.add((result.label ?? zh?.writtenForm ?? result.captureId).trim());

    for (const entry of result.entries) {
      byLanguage[entry.language] += 1;
      entryCount += 1;
    }
    exampleCount += (result.examples ?? []).length;
    relationshipCount += (result.relationships ?? []).length;

    for (const item of result.relationships ?? []) {
      conceptLabels.add(item.targetWrittenForm.trim());
    }

    for (const note of result.uncertain ?? []) {
      uncertain.push(`${result.captureId}: ${note}`);
    }
  }

  labels.push(...[...conceptLabels].sort());
  return {
    resultCount: response.results.length,
    conceptCount: conceptLabels.size,
    entryCount,
    exampleCount,
    relationshipCount,
    byLanguage,
    labels,
    uncertain,
    unknownCaptureIds,
  };
}

export type EnrichmentApplied = {
  concepts: number;
  entries: number;
  examples: number;
  relationships: number;
  reviewStates: number;
  capturesConverted: number;
};

export async function applyEnrichment(
  db: LexiDatabase,
  response: EnrichmentResponse,
  options: { clock?: Clock; idSource?: IdSource } = {},
): Promise<DomainResult<EnrichmentApplied>> {
  const at = nowIso(options.clock);

  return db.run(async (stores) => {
    const captures = await stores.captureItems.all({ includeArchived: true });
    const capturesById = new Map(captures.map((capture) => [capture.id, capture]));
    const existingConcepts = await stores.concepts.all({ includeArchived: true });
    const existingEntries = await stores.languageEntries.all({ includeArchived: true });

    /*
     * A concept is matched by its label and by the written form of any entry it
     * already owns. Matching on the label alone lets a relationship target such
     * as 空气 create a second concept for a word that already exists, because
     * the first concept's label may be the English gloss instead.
     */
    const conceptById = new Map(existingConcepts.map((concept) => [concept.id, concept] as const));
    const conceptsByKey = new Map<string, Concept>(
      existingConcepts.map((concept) => [concept.label.trim().toLowerCase(), concept] as const),
    );

    function rememberConcept(key: string, concept: Concept): void {
      const normalized = key.trim().toLowerCase();
      if (normalized && !conceptsByKey.has(normalized)) {
        conceptsByKey.set(normalized, concept);
      }
    }

    for (const entry of existingEntries) {
      const concept = conceptById.get(entry.conceptId);
      if (concept) rememberConcept(entry.writtenForm, concept);
    }

    const newConcepts: Concept[] = [];
    const newEntries: LanguageEntry[] = [];
    const newExamples: Example[] = [];
    const newRelationships: Relationship[] = [];
    const newStates: ReviewState[] = [];
    const convertedCaptures: CaptureItem[] = [];
    const issues: DomainIssue[] = [];

    function resolveConcept(
      label: string,
      tags: readonly string[],
      notes: string,
      path: string,
    ): Concept | undefined {
      const key = label.trim().toLowerCase();
      const existing = conceptsByKey.get(key);
      if (existing) return existing;

      const parsed = validate(
        conceptSchema,
        {
          id: createId("concept", options.idSource),
          label: label.trim(),
          notes,
          tags: normalizeTags(tags),
          createdAt: at,
          updatedAt: at,
        },
        "LEXI-JSON-001",
        path,
      );
      if (!parsed.ok) {
        issues.push(...parsed.issues);
        return undefined;
      }
      conceptsByKey.set(key, parsed.value);
      conceptById.set(parsed.value.id, parsed.value);
      newConcepts.push(parsed.value);
      return parsed.value;
    }

    for (const result of response.results) {
      const capture = capturesById.get(result.captureId);
      if (!capture) {
        issues.push(
          issue(
            "LEXI-REF-001",
            `enrichment.results.${result.captureId}`,
            `No capture item with id "${result.captureId}".`,
          ),
        );
        continue;
      }

      const zhEntry = result.entries.find((entry) => entry.language === "zh");
      const label = result.label?.trim() || zhEntry?.writtenForm.trim() || capture.sourceText;
      const concept = resolveConcept(
        label,
        result.tags ?? capture.tags,
        "",
        `concepts.${label}`,
      );
      if (!concept) continue;

      const entriesByLanguage = new Map<LanguageCode, LanguageEntry>();
      for (const entry of result.entries) {
        const parsed = validate(
          languageEntrySchema,
          {
            id: createId("languageEntry", options.idSource),
            conceptId: concept.id,
            language: entry.language,
            writtenForm: entry.writtenForm.trim(),
            reading: entry.reading.trim(),
            meaning: entry.meaning.trim(),
            notes: entry.notes?.trim() ?? "",
            createdAt: at,
            updatedAt: at,
          },
          "LEXI-JSON-001",
          `languageEntries.${label}.${entry.language}`,
        );
        if (!parsed.ok) {
          issues.push(...parsed.issues);
          continue;
        }
        entriesByLanguage.set(entry.language, parsed.value);
        newEntries.push(parsed.value);
        rememberConcept(parsed.value.writtenForm, concept);

        const state = validate(
          reviewStateSchema,
          newReviewState(parsed.value.id, at),
          "LEXI-REVIEW-001",
          `reviewStates.${label}.${entry.language}`,
        );
        if (state.ok) {
          newStates.push(state.value);
        } else {
          issues.push(...state.issues);
        }
      }

      const positionByLanguage = new Map<LanguageCode, number>();
      for (const example of result.examples ?? []) {
        const host = entriesByLanguage.get(example.language);
        if (!host) {
          issues.push(
            issue(
              "LEXI-REF-001",
              `enrichment.results.${result.captureId}.examples`,
              `An example is written in "${example.language}", but there is no ${example.language} entry to attach it to.`,
            ),
          );
          continue;
        }

        const position = positionByLanguage.get(example.language) ?? 0;
        positionByLanguage.set(example.language, position + 1);

        const parsed = validate(
          exampleSchema,
          {
            id: createId("example", options.idSource),
            languageEntryId: host.id,
            text: example.text.trim(),
            translation: example.translation?.trim() ?? "",
            notes: example.notes?.trim() ?? "",
            position,
            createdAt: at,
            updatedAt: at,
          },
          "LEXI-JSON-001",
          `examples.${label}`,
        );
        if (!parsed.ok) {
          issues.push(...parsed.issues);
          continue;
        }
        newExamples.push(parsed.value);
      }

      for (const relationship of result.relationships ?? []) {
        const target = resolveConcept(
          relationship.targetWrittenForm,
          [],
          relationship.targetMeaning?.trim() ?? "",
          `concepts.${relationship.targetWrittenForm}`,
        );
        if (!target) continue;
        if (target.id === concept.id) continue;

        const parsed = validate(
          relationshipSchema,
          {
            id: createId("relationship", options.idSource),
            sourceConceptId: concept.id,
            targetConceptId: target.id,
            type: relationship.type,
            direction: expectedDirection(relationship.type),
            note: relationship.note?.trim() ?? "",
            createdAt: at,
            updatedAt: at,
          },
          "LEXI-REF-001",
          `relationships.${label}`,
        );
        if (!parsed.ok) {
          issues.push(...parsed.issues);
          continue;
        }
        newRelationships.push(parsed.value);
      }

      convertedCaptures.push({
        ...capture,
        status: "converted",
        updatedAt: at,
      });
    }

    if (issues.length > 0) {
      return fail(issues);
    }

    await stores.concepts.putMany(newConcepts);
    await stores.languageEntries.putMany(newEntries);
    await stores.examples.putMany(newExamples);
    await stores.relationships.putMany(newRelationships);
    await stores.reviewStates.putMany(newStates);
    await stores.captureItems.putMany(convertedCaptures);

    return ok({
      concepts: newConcepts.length,
      entries: newEntries.length,
      examples: newExamples.length,
      relationships: newRelationships.length,
      reviewStates: newStates.length,
      capturesConverted: convertedCaptures.length,
    });
  });
}

export function describeEnrichmentPreview(preview: EnrichmentPreview): string[] {
  const lines = [
    `${preview.resultCount} results covering ${preview.conceptCount} concepts`,
    `${preview.entryCount} language entries: ${(["zh", "ja", "ko"] as const)
      .map((code) => `${LANGUAGE_LABELS[code].label} ${preview.byLanguage[code]}`)
      .join(", ")}`,
    `${preview.exampleCount} examples, ${preview.relationshipCount} relationships`,
  ];
  return lines;
}

export type { EnrichmentResult };
