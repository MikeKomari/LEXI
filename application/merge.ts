import type { LexiDatabase, LexiStores } from "./repositories";
import type { Clock } from "./capture";
import type { Concept, Example, LanguageEntry, ListMembership, Relationship, ReviewState } from "@/domain/entities";
import { findSharedForms, type SharedForm } from "@/domain/duplicates";
import { fail, issue, ok, type DomainResult } from "@/domain/errors";
import { nowIso, type EntityId } from "@/domain/ids";

export type DuplicateMatch = { concept: Concept; forms: SharedForm[] };

async function liveEntries(stores: LexiStores): Promise<LanguageEntry[]> {
  const [concepts, entries] = await Promise.all([stores.concepts.all(), stores.languageEntries.all()]);
  const live = new Set(concepts.map((concept) => concept.id));
  return entries.filter((entry) => live.has(entry.conceptId));
}

/** Live words that hold the same written form in the same language as this one. */
export async function findDuplicatesOf(db: LexiDatabase, conceptId: EntityId): Promise<DuplicateMatch[]> {
  return db.read(async (stores) => {
    const entries = await liveEntries(stores);
    const own = findSharedForms(entries).get(conceptId);
    if (!own) return [];
    const matches: DuplicateMatch[] = [];
    for (const otherId of own.others) {
      const concept = await stores.concepts.find(otherId);
      if (!concept) continue;
      const theirs = new Set(
        entries.filter((entry) => entry.conceptId === otherId).map((entry) => `${entry.language}\u0000${entry.writtenForm.trim()}`),
      );
      matches.push({
        concept,
        forms: own.forms.filter((form) => theirs.has(`${form.language}\u0000${form.writtenForm}`)),
      });
    }
    return matches.sort((a, b) => a.concept.label.localeCompare(b.concept.label));
  });
}

/** Everything a merge changed, as it was before, so an undo can put it back exactly. */
export type MergeReceipt = {
  keptId: EntityId;
  droppedId: EntityId;
  droppedLabel: string;
  before: {
    concepts: Concept[];
    entries: LanguageEntry[];
    examples: Example[];
    relationships: Relationship[];
  };
  reviewStates: { languageEntryId: EntityId; before: ReviewState | undefined }[];
  membershipsRemoved: ListMembership[];
  membershipsAdded: ListMembership[];
};

function relationshipKey(relationship: Pick<Relationship, "type" | "sourceConceptId" | "targetConceptId" | "direction">) {
  const ends =
    relationship.direction === "symmetric"
      ? [relationship.sourceConceptId, relationship.targetConceptId].sort()
      : [relationship.sourceConceptId, relationship.targetConceptId];
  return `${relationship.type}|${relationship.direction}|${ends.join("|")}`;
}

function joinNotes(kept: string, dropped: string): string {
  if (!dropped.trim() || kept.includes(dropped.trim())) return kept;
  return kept.trim() ? `${kept}\n\n${dropped.trim()}` : dropped.trim();
}

/**
 * Folds `droppedId` into `keptId` and archives the dropped word.
 *
 * - A language only the dropped word has moves across whole, with its examples,
 *   schedule and review history, since those hang off the entry id.
 * - A language both have keeps the kept entry. Its empty reading, meaning and
 *   notes are filled from the other, the other's examples move across, and the
 *   schedule with more repetitions wins, so progress is never thrown away.
 * - Links, list places and tags move to the kept word. A link that would join
 *   the word to itself, or repeat a link it already has, is archived instead.
 */
export async function mergeConcepts(
  db: LexiDatabase,
  keptId: EntityId,
  droppedId: EntityId,
  options: { clock?: Clock } = {},
): Promise<DomainResult<MergeReceipt>> {
  const at = nowIso(options.clock);
  if (keptId === droppedId) {
    return fail([issue("LEXI-REF-001", "droppedId", "A word cannot be merged into itself.")]);
  }

  return db.run(async (stores) => {
    const [kept, dropped] = await Promise.all([stores.concepts.find(keptId), stores.concepts.find(droppedId)]);
    if (!kept || kept.archivedAt || !dropped || dropped.archivedAt) {
      return fail<MergeReceipt>([issue("LEXI-DB-001", "concepts", "Both words must exist and not be archived.")]);
    }

    const receipt: MergeReceipt = {
      keptId,
      droppedId,
      droppedLabel: dropped.label,
      before: { concepts: [kept, dropped], entries: [], examples: [], relationships: [] },
      reviewStates: [],
      membershipsRemoved: [],
      membershipsAdded: [],
    };

    const live = <T extends { archivedAt?: string }>(rows: T[]) => rows.filter((row) => row.archivedAt === undefined);
    const keptEntries = live(await stores.languageEntries.where("byConcept", keptId));
    const droppedEntries = live(await stores.languageEntries.where("byConcept", droppedId));

    for (const entry of droppedEntries) {
      const target = keptEntries.find((candidate) => candidate.language === entry.language);
      receipt.before.entries.push(entry);

      if (!target) {
        await stores.languageEntries.put({ ...entry, conceptId: keptId, updatedAt: at });
        continue;
      }

      receipt.before.entries.push(target);
      await stores.languageEntries.put({
        ...target,
        reading: target.reading || entry.reading,
        meaning: target.meaning || entry.meaning,
        notes: joinNotes(target.notes, entry.notes),
        updatedAt: at,
      });
      await stores.languageEntries.archive(entry.id, at);

      const targetExamples = live(await stores.examples.where("byEntry", target.id));
      const texts = new Set(targetExamples.map((example) => example.text.trim()));
      let position = targetExamples.reduce((max, example) => Math.max(max, example.position + 1), 0);
      for (const example of live(await stores.examples.where("byEntry", entry.id)).sort((a, b) => a.position - b.position)) {
        if (texts.has(example.text.trim())) continue;
        texts.add(example.text.trim());
        receipt.before.examples.push(example);
        await stores.examples.put({ ...example, languageEntryId: target.id, position: position++, updatedAt: at });
      }

      const [ownState, otherState] = await Promise.all([
        stores.reviewStates.find(target.id),
        stores.reviewStates.find(entry.id),
      ]);
      if (otherState && (!ownState || otherState.repetitions > ownState.repetitions)) {
        receipt.reviewStates.push({ languageEntryId: target.id, before: ownState });
        await stores.reviewStates.put({ ...otherState, languageEntryId: target.id });
      }
    }

    const keptRelationships = live([
      ...(await stores.relationships.where("bySource", keptId)),
      ...(await stores.relationships.where("byTarget", keptId)),
    ]);
    const seen = new Set(keptRelationships.map(relationshipKey));
    const droppedRelationships = new Map<EntityId, Relationship>();
    for (const relationship of live([
      ...(await stores.relationships.where("bySource", droppedId)),
      ...(await stores.relationships.where("byTarget", droppedId)),
    ])) {
      droppedRelationships.set(relationship.id, relationship);
    }
    for (const relationship of droppedRelationships.values()) {
      receipt.before.relationships.push(relationship);
      const moved = {
        ...relationship,
        sourceConceptId: relationship.sourceConceptId === droppedId ? keptId : relationship.sourceConceptId,
        targetConceptId: relationship.targetConceptId === droppedId ? keptId : relationship.targetConceptId,
        updatedAt: at,
      };
      const key = relationshipKey(moved);
      if (moved.sourceConceptId === moved.targetConceptId || seen.has(key)) {
        await stores.relationships.archive(relationship.id, at);
      } else {
        seen.add(key);
        await stores.relationships.put(moved);
      }
    }

    const memberships = await stores.listMemberships.all();
    const keptLists = new Set(memberships.filter((m) => m.targetId === keptId).map((m) => m.listId));
    for (const membership of memberships.filter((m) => m.targetId === droppedId)) {
      receipt.membershipsRemoved.push(membership);
      await stores.listMemberships.remove(membership.listId, droppedId);
      if (keptLists.has(membership.listId)) continue;
      const moved = { ...membership, targetId: keptId };
      receipt.membershipsAdded.push(moved);
      await stores.listMemberships.put(moved);
    }

    await stores.concepts.put({
      ...kept,
      tags: [...new Set([...kept.tags, ...dropped.tags])],
      notes: joinNotes(kept.notes, dropped.notes),
      updatedAt: at,
    });
    await stores.concepts.archive(droppedId, at);

    return ok(receipt);
  });
}

/** Puts every record a merge touched back as it was. */
export async function undoMerge(db: LexiDatabase, receipt: MergeReceipt): Promise<void> {
  await db.run(async (stores) => {
    await stores.concepts.putMany(receipt.before.concepts);
    await stores.languageEntries.putMany(receipt.before.entries);
    await stores.examples.putMany(receipt.before.examples);
    await stores.relationships.putMany(receipt.before.relationships);
    for (const { languageEntryId, before } of receipt.reviewStates) {
      if (before) await stores.reviewStates.put(before);
      else await stores.reviewStates.remove(languageEntryId);
    }
    for (const membership of receipt.membershipsAdded) {
      await stores.listMemberships.remove(membership.listId, membership.targetId);
    }
    await stores.listMemberships.putMany(receipt.membershipsRemoved);
  });
}
