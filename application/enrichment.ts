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
  type ListMembership,
  type Relationship,
  type ReviewState,
} from "@/domain/entities";
import {
  buildPromptText,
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

const ENRICHABLE_STATUSES = new Set(["captured", "selected", "enriched", "needs_review"]);

export function isEnrichable(item: CaptureItem): boolean {
  return item.archivedAt === undefined && ENRICHABLE_STATUSES.has(item.status);
}

// Enough to give the model useful link targets without making the prompt unwieldy.
const KNOWN_WORDS_IN_PROMPT = 300;

export type EnrichmentPrompt = {
  text: string;
  itemCount: number;
  captureIds: string[];
};

export async function buildEnrichmentPrompt(
  db: LexiDatabase,
  captureIds: readonly EntityId[],
): Promise<DomainResult<EnrichmentPrompt>> {
  const [all, entries] = await db.read((stores) =>
    Promise.all([stores.captureItems.all(), stores.languageEntries.all()]),
  );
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

  const known = [
    ...new Set(entries.filter((entry) => entry.language === "zh").map((entry) => entry.writtenForm)),
  ]
    .sort()
    .slice(0, KNOWN_WORDS_IN_PROMPT);

  return ok({
    text: buildPromptText(items, known),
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
  /** Words added to the lists their captures named (TSD D-035). */
  listMemberships: number;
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
     * How a word finds its concept:
     *   1. its Chinese written form matches a live Chinese entry: same word, same concept;
     *   2. otherwise a placeholder labelled with that form (or with the label) is
     *      adopted, which is what turns an earlier relationship target into a real link;
     *   3. otherwise a new concept.
     * The English label is never enough on its own: synonyms share glosses such
     * as "to know", and merging on it silently dropped the second word. Forms are
     * matched per language, because 丈夫 is "husband" in Chinese but "sturdy" in
     * Japanese. Archived concepts are never adopted.
     */
    const conceptById = new Map(existingConcepts.map((concept) => [concept.id, concept] as const));
    const liveEntryLanguages = new Map<EntityId, Map<LanguageCode, LanguageEntry>>();
    const zhFormIndex = new Map<string, Concept>();

    for (const entry of existingEntries) {
      const concept = conceptById.get(entry.conceptId);
      if (!concept || concept.archivedAt !== undefined || entry.archivedAt !== undefined) continue;
      const owned = liveEntryLanguages.get(entry.conceptId) ?? new Map<LanguageCode, LanguageEntry>();
      owned.set(entry.language, entry);
      liveEntryLanguages.set(entry.conceptId, owned);
      if (entry.language === "zh" && !zhFormIndex.has(entry.writtenForm.trim())) {
        zhFormIndex.set(entry.writtenForm.trim(), concept);
      }
    }

    const placeholderIndex = new Map<string, Concept>();
    for (const concept of existingConcepts) {
      if (concept.archivedAt !== undefined || liveEntryLanguages.has(concept.id)) continue;
      const key = concept.label.trim().toLowerCase();
      if (!placeholderIndex.has(key)) placeholderIndex.set(key, concept);
    }

    const nextExamplePosition = new Map<EntityId, number>();
    for (const example of await stores.examples.all({ includeArchived: true })) {
      const next = Math.max(nextExamplePosition.get(example.languageEntryId) ?? 0, example.position + 1);
      nextExamplePosition.set(example.languageEntryId, next);
    }

    const adoptedConcepts = new Map<EntityId, Concept>();

    const newConcepts: Concept[] = [];
    const newEntries: LanguageEntry[] = [];
    const newExamples: Example[] = [];
    const newRelationships: Relationship[] = [];
    const newStates: ReviewState[] = [];
    const convertedCaptures: CaptureItem[] = [];
    // Concepts to add to the lists their captures named, in batch order.
    const listJoins: { conceptId: string; listIds: readonly string[] }[] = [];
    const issues: DomainIssue[] = [];

    function createConcept(label: string, tags: readonly string[], notes: string, path: string): Concept | undefined {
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
      conceptById.set(parsed.value.id, parsed.value);
      newConcepts.push(parsed.value);
      return parsed.value;
    }

    /** A relationship target: an existing Chinese word, an existing placeholder, or a new placeholder. */
    function resolveTarget(form: string, notes: string): Concept | undefined {
      const key = form.trim();
      const found = zhFormIndex.get(key) ?? placeholderIndex.get(key.toLowerCase());
      if (found) return found;
      const created = createConcept(key, [], notes, `concepts.${key}`);
      if (created) placeholderIndex.set(key.toLowerCase(), created);
      return created;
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

      const zhForm = zhEntry?.writtenForm.trim();
      let concept = zhForm ? zhFormIndex.get(zhForm) : undefined;

      if (!concept) {
        const placeholder =
          (zhForm ? placeholderIndex.get(zhForm.toLowerCase()) : undefined) ??
          placeholderIndex.get(label.toLowerCase());
        if (placeholder) {
          // Adopted: it stops being a placeholder and takes the real label.
          for (const [key, value] of placeholderIndex) if (value.id === placeholder.id) placeholderIndex.delete(key);
          const adopted = { ...placeholder, label, tags: normalizeTags(result.tags ?? capture.tags), updatedAt: at };
          conceptById.set(adopted.id, adopted);
          const pending = newConcepts.findIndex((item) => item.id === adopted.id);
          if (pending >= 0) newConcepts[pending] = adopted;
          else adoptedConcepts.set(adopted.id, adopted);
          concept = adopted;
        }
      }

      concept ??= createConcept(label, result.tags ?? capture.tags, "", `concepts.${label}`);
      if (!concept) continue;

      const owned = liveEntryLanguages.get(concept.id) ?? new Map<LanguageCode, LanguageEntry>();

      const entriesByLanguage = new Map<LanguageCode, LanguageEntry>();
      for (const entry of result.entries) {
        const existingEntry = owned.get(entry.language);
        if (existingEntry) {
          // The word was enriched before. Keep the entry and its review history;
          // new examples below still attach to it.
          entriesByLanguage.set(entry.language, existingEntry);
          continue;
        }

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
        owned.set(entry.language, parsed.value);
        liveEntryLanguages.set(concept.id, owned);
        newEntries.push(parsed.value);
        if (entry.language === "zh") zhFormIndex.set(parsed.value.writtenForm, concept);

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

        // Continue after examples already stored or added earlier in this batch.
        const position = nextExamplePosition.get(host.id) ?? 0;
        nextExamplePosition.set(host.id, position + 1);

        const parsed = validate(
          exampleSchema,
          {
            id: createId("example", options.idSource),
            languageEntryId: host.id,
            text: example.text.trim(),
            ...(host.language === "zh" && example.reading?.trim() ? { reading: example.reading.trim() } : {}),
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
        const target = resolveTarget(relationship.targetWrittenForm, relationship.targetMeaning?.trim() ?? "");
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
      if (capture.listIds && capture.listIds.length > 0) {
        listJoins.push({ conceptId: concept.id, listIds: capture.listIds });
      }
    }

    if (issues.length > 0) {
      return fail(issues);
    }

    await stores.concepts.putMany([...newConcepts, ...adoptedConcepts.values()]);
    await stores.languageEntries.putMany(newEntries);
    await stores.examples.putMany(newExamples);
    await stores.relationships.putMany(newRelationships);
    await stores.reviewStates.putMany(newStates);
    await stores.captureItems.putMany(convertedCaptures);

    // Archived or deleted lists are skipped; a word already in a list keeps its place.
    let listMemberships = 0;
    const listIds = [...new Set(listJoins.flatMap((join) => join.listIds))];
    for (const listId of listIds) {
      const list = await stores.lists.find(listId);
      if (!list || list.archivedAt !== undefined) continue;
      const existing = await stores.listMemberships.forList(listId);
      const present = new Set(existing.map((membership) => membership.targetId));
      let position = existing.reduce((max, membership) => Math.max(max, membership.position + 1), 0);
      const added: ListMembership[] = [];
      for (const join of listJoins) {
        if (!join.listIds.includes(listId) || present.has(join.conceptId)) continue;
        present.add(join.conceptId);
        added.push({ listId, targetId: join.conceptId, targetType: "concept", position: position++ });
      }
      await stores.listMemberships.putMany(added);
      listMemberships += added.length;
    }

    return ok({
      concepts: newConcepts.length,
      entries: newEntries.length,
      examples: newExamples.length,
      relationships: newRelationships.length,
      reviewStates: newStates.length,
      capturesConverted: convertedCaptures.length,
      listMemberships,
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
