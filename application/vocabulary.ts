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
  type ReviewState,
  type ReviewStatus,
} from "@/domain/entities";
import { fail, issue, type DomainResult } from "@/domain/errors";
import { createId, nowIso, type EntityId } from "@/domain/ids";
import type { LanguageCode } from "@/domain/language";
import { relationshipLabel } from "@/domain/relationships";
import { isTricky } from "@/domain/review";
import { buildCharacterIndex, characterLinksFor, type CharacterLink } from "@/domain/characters";
import { findSharedForms } from "@/domain/duplicates";
import type { Clock, IdSource } from "./capture";

/**
 * Which words a list shows: live ones, ones with a card due now, ones you keep
 * forgetting, live ones sharing a written form with another word, or archived ones.
 */
export type VocabularyShow = "active" | "due" | "tricky" | "duplicates" | "archived";

export type VocabularyFilter = {
  query?: string;
  language?: LanguageCode | "all";
  tag?: string | "all";
  includeArchived?: boolean;
  show?: VocabularyShow;
};

export type ConceptWithEntries = {
  concept: Concept;
  entries: LanguageEntry[];
  /**
   * Review status of the Chinese entry, or of the first entry when there is no
   * Chinese one. "new" when it has never been rated.
   */
  status: ReviewStatus;
  /** Whether that entry is due now. */
  due: boolean;
};

export type RelationshipView = {
  relationship: Relationship;
  typeLabel: string;
  outgoing: boolean;
  other: Concept | undefined;
  otherForms?: string[];
  /** The stored reading of the other concept's Chinese entry, when it has one. */
  otherReading?: string;
};

export type ConceptDetail = {
  concept: Concept;
  entries: LanguageEntry[];
  examples: Example[];
  relationships: RelationshipView[];
  /** Concepts that share a Han character, derived on the fly and not stored. */
  characterLinks: (CharacterLink & { other: Concept })[];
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

const LANGUAGE_RANK: Record<LanguageCode, number> = { zh: 0, ja: 1, ko: 2 };

/*
 * A concept with no live entry is a placeholder: enrichment creates one when a
 * relationship points at a word you have not added yet, so that the link is
 * already there when you do. It is not vocabulary, so the list leaves it out.
 */
export async function listVocabulary(
  db: LexiDatabase,
  filter: VocabularyFilter = {},
  options: { clock?: Clock } = {},
): Promise<ConceptWithEntries[]> {
  const at = nowIso(options.clock);

  const show = filter.show ?? "active";
  const includeArchived = filter.includeArchived || show === "archived";

  return db.read(async (stores) => {
    const [concepts, entries, states] = await Promise.all([
      stores.concepts.all({ includeArchived }),
      stores.languageEntries.all(),
      stores.reviewStates.all(),
    ]);
    const stateByEntry = new Map<EntityId, ReviewState>(states.map((state) => [state.languageEntryId, state]));
    const liveIds = new Set(concepts.map((concept) => concept.id));
    const shared =
      show === "duplicates" ? findSharedForms(entries.filter((entry) => liveIds.has(entry.conceptId))) : undefined;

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
      .map((concept): ConceptWithEntries => {
        const own = byConcept.get(concept.id) ?? [];
        const primary = own.find((entry) => entry.language === "zh") ?? own[0];
        const state = primary ? stateByEntry.get(primary.id) : undefined;
        return {
          concept,
          entries: own,
          status: state?.status ?? "new",
          due: state ? state.dueAt <= at : true,
        };
      })
      .filter((row) => {
        if (show === "archived" && row.concept.archivedAt === undefined) return false;
        // Any of the word's languages being due counts, since each is reviewed on its own.
        if (show === "due" && !row.entries.some((entry) => (stateByEntry.get(entry.id)?.dueAt ?? at) <= at)) {
          return false;
        }
        if (show === "tricky" && !row.entries.some((entry) => isTricky(stateByEntry.get(entry.id)))) return false;
        if (shared && !shared.has(row.concept.id)) return false;
        return row.entries.length > 0 && conceptMatches(row.concept, row.entries, { ...filter, includeArchived });
      })
      .sort((a, b) => {
        // Duplicates sit next to each other, ordered by the form they share.
        if (shared) {
          const formA = shared.get(a.concept.id)!.forms[0]!.writtenForm;
          const formB = shared.get(b.concept.id)!.forms[0]!.writtenForm;
          if (formA !== formB) return formA.localeCompare(formB);
        }
        return a.concept.label.localeCompare(b.concept.label);
      });
  });
}

export async function collectTags(db: LexiDatabase): Promise<string[]> {
  const concepts = await db.read((stores) => stores.concepts.all());
  const tags = new Set<string>();
  for (const concept of concepts) {
    for (const tag of concept.tags) tags.add(tag);
  }
  return [...tags].sort();
}

/** Ids of the live words carrying a tag. The review queue uses this to study one tag. */
export async function conceptIdsWithTag(db: LexiDatabase, tag: string): Promise<EntityId[]> {
  const concepts = await db.read((stores) => stores.concepts.all());
  return concepts.filter((concept) => concept.tags.includes(tag)).map((concept) => concept.id);
}

export async function getConceptDetail(
  db: LexiDatabase,
  conceptId: EntityId,
): Promise<ConceptDetail | undefined> {
  return db.read(async (stores): Promise<ConceptDetail | undefined> => {
    const concept = await stores.concepts.find(conceptId);
    if (!concept) return undefined;

    const [allEntries, allConcepts, outgoing, incoming] = await Promise.all([
      stores.languageEntries.all(),
      stores.concepts.all(),
      stores.relationships.where("bySource", conceptId),
      stores.relationships.where("byTarget", conceptId),
    ]);

    const entries = allEntries
      .filter((entry) => entry.conceptId === conceptId)
      .sort((a, b) => a.language.localeCompare(b.language));

    const examples = (
      await Promise.all(entries.map((entry) => stores.examples.where("byEntry", entry.id)))
    )
      .flat()
      .filter((example) => example.archivedAt === undefined)
      .sort((a, b) => a.position - b.position);

    const conceptById = new Map(allConcepts.map((item) => [item.id, item] as const));
    const formsByConcept = new Map<EntityId, string[]>();
    const zhReadingByConcept = new Map<EntityId, string>();
    // Chinese first, so a linked word is shown in its Chinese form wherever it has one.
    const byLanguage = [...allEntries].sort((a, b) => LANGUAGE_RANK[a.language] - LANGUAGE_RANK[b.language]);
    for (const entry of byLanguage) {
      const forms = formsByConcept.get(entry.conceptId) ?? [];
      if (!forms.includes(entry.writtenForm)) forms.push(entry.writtenForm);
      formsByConcept.set(entry.conceptId, forms);
      if (entry.language === "zh" && entry.reading && !zhReadingByConcept.has(entry.conceptId)) {
        zhReadingByConcept.set(entry.conceptId, entry.reading);
      }
    }

    // A self-link would appear in both lists, so collect by id.
    const relationships = [
      ...new Map([...outgoing, ...incoming].map((row) => [row.id, row] as const)).values(),
    ].filter((relationship) => relationship.archivedAt === undefined);

    const linkedIds = new Set(
      relationships.map((relationship) =>
        relationship.sourceConceptId === conceptId
          ? relationship.targetConceptId
          : relationship.sourceConceptId,
      ),
    );

    const characterLinks = characterLinksFor(buildCharacterIndex(allEntries), conceptId)
      .filter((link) => !linkedIds.has(link.conceptId) && conceptById.has(link.conceptId))
      .map((link) => ({ ...link, other: conceptById.get(link.conceptId)! }));

    return {
      concept,
      entries,
      examples,
      characterLinks,
      relationships: relationships.map((relationship) => {
        const isOutgoing = relationship.sourceConceptId === conceptId;
        const otherId = isOutgoing ? relationship.targetConceptId : relationship.sourceConceptId;
        const other = conceptById.get(otherId);
        return {
          relationship,
          typeLabel: relationshipLabel(relationship.type),
          outgoing: isOutgoing,
          other,
          otherForms: formsByConcept.get(otherId) ?? [],
          otherReading: zhReadingByConcept.get(otherId) ?? "",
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

/** Archives a word: it leaves the list, review and lists, and keeps everything for a restore. */
export async function archiveConcept(db: LexiDatabase, conceptId: EntityId, options: { clock?: Clock } = {}) {
  await db.run((stores) => stores.concepts.archive(conceptId, nowIso(options.clock)));
}

export async function restoreConcept(db: LexiDatabase, conceptId: EntityId) {
  await db.run((stores) => stores.concepts.restore(conceptId));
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

    const siblings = await stores.examples.where("byEntry", languageEntryId);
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

/**
 * Moves a live example up (-1) or down (+1) among its entry's live examples.
 * The first example is the one review cards show, so order matters.
 * Positions are renumbered from zero; archived examples keep theirs.
 */
export async function moveExample(
  db: LexiDatabase,
  exampleId: EntityId,
  offset: -1 | 1,
  options: { clock?: Clock } = {},
): Promise<void> {
  const at = nowIso(options.clock);
  await db.run(async (stores) => {
    const example = await stores.examples.find(exampleId);
    if (!example) return;
    const ordered = (await stores.examples.where("byEntry", example.languageEntryId))
      .filter((item) => item.archivedAt === undefined)
      .sort((a, b) => a.position - b.position);
    const from = ordered.findIndex((item) => item.id === exampleId);
    const to = from + offset;
    if (from < 0 || to < 0 || to >= ordered.length) return;
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved!);
    await stores.examples.putMany(
      ordered.map((item, position) => (item.position === position ? item : { ...item, position, updatedAt: at })),
    );
  });
}

export type VocabularyCounts = {
  concepts: number;
  entries: number;
  byLanguage: Record<LanguageCode, number>;
  examples: number;
  relationships: number;
};

export async function vocabularyCounts(db: LexiDatabase): Promise<VocabularyCounts> {
  return db.read(async (stores) => {
    const [concepts, entries, examples, relationships] = await Promise.all([
      stores.concepts.all(),
      stores.languageEntries.all(),
      stores.examples.all(),
      stores.relationships.all(),
    ]);

    const live = new Set(concepts.map((concept) => concept.id));
    const withEntries = new Set<EntityId>();
    const byLanguage: Record<LanguageCode, number> = { zh: 0, ja: 0, ko: 0 };
    for (const entry of entries) {
      if (!live.has(entry.conceptId)) continue;
      withEntries.add(entry.conceptId);
      byLanguage[entry.language] += 1;
    }

    return {
      // Placeholders created for relationship targets are not counted as vocabulary.
      concepts: withEntries.size,
      entries: byLanguage.zh + byLanguage.ja + byLanguage.ko,
      byLanguage,
      examples: examples.length,
      relationships: relationships.length,
    };
  });
}

export async function restoreExample(db: LexiDatabase, exampleId: EntityId): Promise<void> {
  await db.run((stores) => stores.examples.restore(exampleId));
}

export type VocabularyGrouping = "none" | "tag" | "status" | "character";

export type VocabularyGroup = {
  key: string;
  title: string;
  /** Shown next to the title, such as the shared character's words. */
  hint?: string;
  rows: ConceptWithEntries[];
};

const STATUS_GROUPS: readonly { key: string; title: string; statuses: readonly ReviewStatus[] }[] = [
  { key: "new", title: "New", statuses: ["new"] },
  { key: "learning", title: "Learning", statuses: ["learning", "relearning"] },
  { key: "familiar", title: "Familiar", statuses: ["familiar"] },
  { key: "review", title: "Review", statuses: ["review"] },
  { key: "mastered", title: "Mastered", statuses: ["mastered"] },
];

/**
 * Groups an already filtered, sorted list. A concept with several tags, or
 * several shared characters, appears in each of its groups; group order is
 * stable so the list does not jump while you work.
 */
export function groupVocabulary(
  rows: readonly ConceptWithEntries[],
  grouping: VocabularyGrouping,
): VocabularyGroup[] {
  if (grouping === "none") {
    return [{ key: "all", title: "All words", rows: [...rows] }];
  }

  if (grouping === "status") {
    return STATUS_GROUPS.map((group) => ({
      key: group.key,
      title: group.title,
      rows: rows.filter((row) => group.statuses.includes(row.status)),
    })).filter((group) => group.rows.length > 0);
  }

  if (grouping === "tag") {
    const byTag = new Map<string, ConceptWithEntries[]>();
    const untagged: ConceptWithEntries[] = [];
    for (const row of rows) {
      if (row.concept.tags.length === 0) untagged.push(row);
      for (const tag of row.concept.tags) {
        const list = byTag.get(tag) ?? [];
        list.push(row);
        byTag.set(tag, list);
      }
    }
    const groups = [...byTag.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([tag, list]) => ({ key: `tag:${tag}`, title: tag, rows: list }));
    if (untagged.length > 0) groups.push({ key: "tag:none", title: "No tag", rows: untagged });
    return groups;
  }

  // Shared character: one group per Han character used by two or more of the listed words.
  const index = buildCharacterIndex(rows.flatMap((row) => row.entries));
  const rowById = new Map(rows.map((row) => [row.concept.id, row] as const));
  const groups: VocabularyGroup[] = [];
  const grouped = new Set<EntityId>();

  for (const [char, owners] of index.byCharacter) {
    if (owners.size < 2) continue;
    const list = [...owners].map((id) => rowById.get(id)).filter((row): row is ConceptWithEntries => !!row);
    list.sort((a, b) => a.concept.label.localeCompare(b.concept.label));
    for (const row of list) grouped.add(row.concept.id);
    groups.push({ key: `char:${char}`, title: char, rows: list });
  }

  groups.sort((a, b) => b.rows.length - a.rows.length || a.title.localeCompare(b.title));
  const loners = rows.filter((row) => !grouped.has(row.concept.id));
  if (loners.length > 0) groups.push({ key: "char:none", title: "No shared character", rows: loners });
  return groups;
}

export type TrickyWord = {
  concept: Concept;
  entry: LanguageEntry;
  lapses: number;
};

/** Entries you keep forgetting, most lapses first. One row per entry, since each language is reviewed on its own. */
export async function listTrickyWords(db: LexiDatabase, limit = Number.POSITIVE_INFINITY): Promise<TrickyWord[]> {
  return db.read(async (stores) => {
    const [concepts, entries, states] = await Promise.all([
      stores.concepts.all(),
      stores.languageEntries.all(),
      stores.reviewStates.all(),
    ]);
    const conceptById = new Map(concepts.map((concept) => [concept.id, concept]));
    const entryById = new Map(entries.map((entry) => [entry.id, entry]));
    const rows: TrickyWord[] = [];
    for (const state of states) {
      if (!isTricky(state)) continue;
      const entry = entryById.get(state.languageEntryId);
      const concept = entry && conceptById.get(entry.conceptId);
      if (entry && concept) rows.push({ concept, entry, lapses: state.lapses });
    }
    return rows
      .sort((a, b) => b.lapses - a.lapses || a.concept.label.localeCompare(b.concept.label))
      .slice(0, limit);
  });
}

