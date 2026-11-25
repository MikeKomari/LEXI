import type { LexiDatabase } from "./repositories";
import {
  conceptSchema,
  languageEntrySchema,
  listSchema,
  validate,
  type Concept,
  type LanguageEntry,
  type List,
  type ListMembership,
  type ReviewState,
} from "@/domain/entities";
import { fail, issue, ok, type DomainResult } from "@/domain/errors";
import { createId, nowIso, type EntityId } from "@/domain/ids";
import { newReviewState } from "@/domain/review";
import { planPackInstall, type WordPack } from "@/domain/word-pack";
import { normalizeTags, type Clock, type IdSource } from "./capture";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * New cards queue by due date, oldest first. A pack's new cards are dated
 * back by level, Level 1 the furthest, and then by position in the pack, so
 * lower levels always come first whatever order packs are added in, and the
 * most frequent words lead within a level. Words you add yourself later queue
 * after the packs. Level 1 sits 7 days back, Level 7–9 1 day back.
 */
export function packNewCardDue(at: string, level: string, position: number, total: number): string {
  const rank = Number.parseInt(level, 10);
  const daysBack = Number.isFinite(rank) ? Math.min(7, Math.max(1, 8 - rank)) : 1;
  return new Date(new Date(at).getTime() - daysBack * DAY_MS - (total - position)).toISOString();
}

/** What one install changed, so it can be reported and taken back exactly. */
export type PackInstallReceipt = {
  packId: string;
  packTag: string;
  listId: EntityId;
  listName: string;
  listCreated: boolean;
  /** Words new to the vocabulary. */
  createdConceptIds: EntityId[];
  createdEntryIds: EntityId[];
  /** Words you already had, now tagged and listed with the pack. */
  reused: number;
  /** Words added to the list by this install, new or reused. */
  addedToList: EntityId[];
  /** Reused words this install gave the pack's tag. */
  retagged: EntityId[];
};

/**
 * Adds a word pack to the vocabulary in one transaction (TSD D-037):
 * - each word you do not have yet becomes a word with a Chinese entry, tagged
 *   with the pack's tag and ready to review;
 * - words you already have keep everything they hold and just gain the tag;
 * - all of them join the pack's list (made if needed), in pack order.
 * New cards are dated so the daily new-card limit introduces lower levels
 * first and, within a level, the most frequent words first (packNewCardDue). Installing the same pack
 * again changes nothing.
 */
export async function installWordPack(
  db: LexiDatabase,
  pack: WordPack,
  options: { clock?: Clock; idSource?: IdSource } = {},
): Promise<DomainResult<PackInstallReceipt>> {
  const at = nowIso(options.clock);

  return db.run(async (stores) => {
    const [concepts, entries, lists] = await Promise.all([
      stores.concepts.all(),
      stores.languageEntries.all(),
      stores.lists.all(),
    ]);

    let list: List | undefined = lists.find((item) => item.name.toLowerCase() === pack.name.toLowerCase());
    const listCreated = !list;
    if (!list) {
      const parsed = validate(
        listSchema,
        {
          id: createId("list", options.idSource),
          name: pack.name,
          description: `${pack.standard} words, from ${pack.source.name}`,
          createdAt: at,
          updatedAt: at,
        },
        "LEXI-JSON-001",
        "list",
      );
      if (!parsed.ok) return parsed;
      list = parsed.value;
      await stores.lists.put(list);
    }

    const plan = planPackInstall(pack, concepts, entries);
    const conceptByForm = new Map<string, EntityId>(plan.reuse.map(({ word, conceptId }) => [word.w, conceptId]));

    const newConcepts: Concept[] = [];
    const newEntries: LanguageEntry[] = [];
    const newStates: ReviewState[] = [];
    const total = pack.words.length;
    const positionOf = new Map(pack.words.map((word, index) => [word.w, index]));
    for (const word of plan.create) {
      const concept = validate(
        conceptSchema,
        { id: createId("concept", options.idSource), label: word.l, notes: "", tags: [pack.tag], createdAt: at, updatedAt: at },
        "LEXI-JSON-001",
        `concepts.${word.w}`,
      );
      if (!concept.ok) return concept;
      const entry = validate(
        languageEntrySchema,
        {
          id: createId("languageEntry", options.idSource),
          conceptId: concept.value.id,
          language: "zh",
          writtenForm: word.w,
          reading: word.r,
          meaning: word.m,
          notes: word.n ?? "",
          createdAt: at,
          updatedAt: at,
        },
        "LEXI-JSON-001",
        `languageEntries.${word.w}`,
      );
      if (!entry.ok) return entry;
      newConcepts.push(concept.value);
      newEntries.push(entry.value);
      conceptByForm.set(word.w, concept.value.id);
      newStates.push(newReviewState(entry.value.id, packNewCardDue(at, pack.level, positionOf.get(word.w) ?? 0, total)));
    }

    const conceptById = new Map(concepts.map((concept) => [concept.id, concept]));
    const retagged: PackInstallReceipt["retagged"] = [];
    const updatedConcepts: Concept[] = [];
    for (const { conceptId } of plan.reuse) {
      const concept = conceptById.get(conceptId);
      if (!concept || concept.tags.includes(pack.tag) || retagged.includes(conceptId)) continue;
      retagged.push(conceptId);
      updatedConcepts.push({ ...concept, tags: normalizeTags([...concept.tags, pack.tag]), updatedAt: at });
    }

    const existing = await stores.listMemberships.forList(list.id);
    const present = new Set(existing.map((membership) => membership.targetId));
    let position = existing.reduce((max, membership) => Math.max(max, membership.position + 1), 0);
    const memberships: ListMembership[] = [];
    for (const word of pack.words) {
      const conceptId = conceptByForm.get(word.w);
      if (!conceptId || present.has(conceptId)) continue;
      present.add(conceptId);
      memberships.push({ listId: list.id, targetId: conceptId, targetType: "concept", position: position++ });
    }

    await stores.concepts.putMany([...newConcepts, ...updatedConcepts]);
    await stores.languageEntries.putMany(newEntries);
    await stores.reviewStates.putMany(newStates);
    await stores.listMemberships.putMany(memberships);

    return ok({
      packId: pack.id,
      packTag: pack.tag,
      listId: list.id,
      listName: list.name,
      listCreated,
      createdConceptIds: newConcepts.map((concept) => concept.id),
      createdEntryIds: newEntries.map((entry) => entry.id),
      reused: plan.reuse.length,
      addedToList: memberships.map((membership) => membership.targetId),
      retagged,
    });
  });
}

/**
 * Takes an install back in one transaction: the new words are archived (not
 * deleted, AGENTS.md rule 7), reused words lose the pack's tag, the list
 * loses what the install added, and a list the install made is archived. It
 * refuses once any new word has been reviewed, so no review history is hidden.
 */
export async function undoWordPackInstall(
  db: LexiDatabase,
  receipt: PackInstallReceipt,
  options: { clock?: Clock } = {},
): Promise<DomainResult<true>> {
  const at = nowIso(options.clock);
  return db.run(async (stores) => {
    const states = await stores.reviewStates.forEntries(receipt.createdEntryIds);
    if (states.some((state) => state.lastReviewedAt !== null)) {
      return fail<true>([
        issue(
          "LEXI-REVIEW-001",
          "wordPack.undo",
          "Some of these words have been reviewed since, so the import can no longer be undone as a whole. Archive words from Vocabulary instead.",
        ),
      ]);
    }

    for (const id of receipt.createdEntryIds) {
      await stores.languageEntries.archive(id, at);
      await stores.reviewStates.remove(id);
    }
    for (const id of receipt.createdConceptIds) await stores.concepts.archive(id, at);
    // Only the pack's tag comes off, so tag edits made since are kept.
    for (const conceptId of receipt.retagged) {
      const concept = await stores.concepts.find(conceptId);
      if (concept) await stores.concepts.put({ ...concept, tags: concept.tags.filter((tag) => tag !== receipt.packTag), updatedAt: at });
    }
    for (const conceptId of receipt.addedToList) await stores.listMemberships.remove(receipt.listId, conceptId);
    if (receipt.listCreated) await stores.lists.archive(receipt.listId, at);
    return ok(true as const);
  });
}
