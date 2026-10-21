import type { LexiDatabase } from "./repositories";
import type { Clock } from "./capture";
import { appendToList } from "./lists";
import { fail, issue, ok, type DomainResult } from "@/domain/errors";
import { nowIso, type EntityId } from "@/domain/ids";

/*
 * Edits applied to many words at once from the vocabulary table. Each runs in
 * one transaction and returns exactly what it changed, so a single undo puts
 * the whole batch back.
 */

export type BulkChange =
  | { kind: "archive"; conceptIds: EntityId[] }
  | { kind: "restore"; conceptIds: EntityId[] }
  | { kind: "tags"; previous: { conceptId: EntityId; tags: string[] }[] }
  | { kind: "list"; listId: EntityId; conceptIds: EntityId[] };

/** How many words a change touched, for the status line. */
export function bulkChangeSize(change: BulkChange): number {
  return change.kind === "tags" ? change.previous.length : change.conceptIds.length;
}

/** Archives the live words among `conceptIds`; ones already archived are left alone. */
export async function archiveConcepts(
  db: LexiDatabase,
  conceptIds: readonly EntityId[],
  options: { clock?: Clock } = {},
): Promise<BulkChange> {
  const at = nowIso(options.clock);
  return db.run(async (stores) => {
    const changed: EntityId[] = [];
    for (const id of new Set(conceptIds)) {
      const concept = await stores.concepts.find(id);
      if (!concept || concept.archivedAt) continue;
      await stores.concepts.archive(id, at);
      changed.push(id);
    }
    return { kind: "archive", conceptIds: changed };
  });
}

/** Brings back the archived words among `conceptIds`. */
export async function restoreConcepts(db: LexiDatabase, conceptIds: readonly EntityId[]): Promise<BulkChange> {
  return db.run(async (stores) => {
    const changed: EntityId[] = [];
    for (const id of new Set(conceptIds)) {
      const concept = await stores.concepts.find(id);
      if (!concept?.archivedAt) continue;
      await stores.concepts.restore(id);
      changed.push(id);
    }
    return { kind: "restore", conceptIds: changed };
  });
}

async function retag(
  db: LexiDatabase,
  conceptIds: readonly EntityId[],
  tag: string,
  edit: (tags: readonly string[], tag: string) => string[],
  clock: Clock | undefined,
): Promise<DomainResult<BulkChange>> {
  const name = tag.trim();
  if (!name) return fail<BulkChange>([issue("LEXI-JSON-001", "tag", "A tag needs at least one character.")]);
  const at = nowIso(clock);
  return db.run(async (stores) => {
    const previous: { conceptId: EntityId; tags: string[] }[] = [];
    for (const id of new Set(conceptIds)) {
      const concept = await stores.concepts.find(id);
      if (!concept) continue;
      const tags = edit(concept.tags, name);
      if (tags.length === concept.tags.length && tags.every((value, index) => value === concept.tags[index])) continue;
      previous.push({ conceptId: id, tags: [...concept.tags] });
      await stores.concepts.put({ ...concept, tags, updatedAt: at });
    }
    return ok<BulkChange>({ kind: "tags", previous });
  });
}

/** Adds `tag` to every word that does not have it yet. */
export function addTagToConcepts(
  db: LexiDatabase,
  conceptIds: readonly EntityId[],
  tag: string,
  options: { clock?: Clock } = {},
): Promise<DomainResult<BulkChange>> {
  return retag(db, conceptIds, tag, (tags, name) => (tags.includes(name) ? [...tags] : [...tags, name]), options.clock);
}

/** Takes `tag` off every word that has it. */
export function removeTagFromConcepts(
  db: LexiDatabase,
  conceptIds: readonly EntityId[],
  tag: string,
  options: { clock?: Clock } = {},
): Promise<DomainResult<BulkChange>> {
  return retag(db, conceptIds, tag, (tags, name) => tags.filter((value) => value !== name), options.clock);
}

/** Appends the words to a list; words already in it keep their place and are not part of the undo. */
export async function addConceptsToList(
  db: LexiDatabase,
  listId: EntityId,
  conceptIds: readonly EntityId[],
): Promise<BulkChange> {
  return { kind: "list", listId, conceptIds: await appendToList(db, listId, conceptIds) };
}

/** Reverses a change returned by one of the functions above. */
export async function undoBulkChange(
  db: LexiDatabase,
  change: BulkChange,
  options: { clock?: Clock } = {},
): Promise<void> {
  const at = nowIso(options.clock);
  await db.run(async (stores) => {
    if (change.kind === "archive") {
      for (const id of change.conceptIds) await stores.concepts.restore(id);
    } else if (change.kind === "restore") {
      for (const id of change.conceptIds) await stores.concepts.archive(id, at);
    } else if (change.kind === "tags") {
      for (const { conceptId, tags } of change.previous) {
        const concept = await stores.concepts.find(conceptId);
        if (concept) await stores.concepts.put({ ...concept, tags, updatedAt: at });
      }
    } else {
      for (const id of change.conceptIds) await stores.listMemberships.remove(change.listId, id);
    }
  });
}
