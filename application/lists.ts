import type { LexiDatabase, LexiStores } from "./repositories";
import {
  listSchema,
  validate,
  type Concept,
  type LanguageEntry,
  type List,
  type ListMembership,
  type ReviewState,
} from "@/domain/entities";
import { fail, issue, ok, type DomainResult } from "@/domain/errors";
import { isDueReview, isNewCard } from "@/domain/review";
import { createId, nowIso, type EntityId } from "@/domain/ids";
import type { Clock, IdSource } from "./capture";
import { isChineseWord, isCjkWord, splitPastedWords } from "@/domain/pasted-words";
import { buildCaptureItem, splitDuplicateCaptures, type CaptureSkipReason } from "./capture";

export type ListSummary = {
  list: List;
  /** Live words in the list. */
  size: number;
  /** Language entries of those words that are due again now. */
  due: number;
  /** Language entries of those words never reviewed yet. */
  new: number;
};

export type ListMember = {
  membership: ListMembership;
  concept: Concept;
  entries: LanguageEntry[];
};

export type ListDetail = {
  list: List;
  members: ListMember[];
};

export type ListDraft = { name: string; description?: string };

const LANGUAGE_RANK = { zh: 0, ja: 1, ko: 2 } as const;

function byPosition(a: ListMembership, b: ListMembership): number {
  return a.position - b.position;
}

/** The concept ids a membership stands for. An entry membership stands for its concept. */
async function memberConceptIds(
  stores: LexiStores,
  memberships: readonly ListMembership[],
): Promise<EntityId[]> {
  const ids: EntityId[] = [];
  for (const membership of [...memberships].sort(byPosition)) {
    if (membership.targetType === "concept") {
      ids.push(membership.targetId);
    } else {
      const entry = await stores.languageEntries.find(membership.targetId);
      if (entry) ids.push(entry.conceptId);
    }
  }
  return ids;
}

export async function listLists(
  db: LexiDatabase,
  options: { includeArchived?: boolean; clock?: Clock } = {},
): Promise<ListSummary[]> {
  const at = nowIso(options.clock);
  return db.read(async (stores) => {
    const [lists, concepts, entries, states, memberships] = await Promise.all([
      stores.lists.all({ includeArchived: options.includeArchived }),
      stores.concepts.all(),
      stores.languageEntries.all(),
      stores.reviewStates.all(),
      stores.listMemberships.all(),
    ]);
    const live = new Set(concepts.map((concept) => concept.id));
    const entryById = new Map(entries.map((entry) => [entry.id, entry]));
    const stateByEntry = new Map<EntityId, ReviewState>(states.map((state) => [state.languageEntryId, state]));
    const entriesByConcept = new Map<EntityId, LanguageEntry[]>();
    for (const entry of entries) {
      entriesByConcept.set(entry.conceptId, [...(entriesByConcept.get(entry.conceptId) ?? []), entry]);
    }

    return lists
      .map((list) => {
        const conceptIds = new Set(
          memberships
            .filter((membership) => membership.listId === list.id)
            .map((membership) =>
              membership.targetType === "concept"
                ? membership.targetId
                : entryById.get(membership.targetId)?.conceptId,
            )
            .filter((id): id is EntityId => id !== undefined && live.has(id)),
        );
        let due = 0;
        let fresh = 0;
        for (const conceptId of conceptIds) {
          for (const entry of entriesByConcept.get(conceptId) ?? []) {
            if (entry.archivedAt !== undefined) continue;
            const state = stateByEntry.get(entry.id);
            if (isDueReview(state, at)) due += 1;
            if (isNewCard(state)) fresh += 1;
          }
        }
        return { list, size: conceptIds.size, due, new: fresh };
      })
      .sort((a, b) => a.list.name.localeCompare(b.list.name));
  });
}

export async function getListDetail(db: LexiDatabase, listId: EntityId): Promise<ListDetail | undefined> {
  return db.read(async (stores) => {
    const list = await stores.lists.find(listId);
    if (!list) return undefined;
    const memberships = (await stores.listMemberships.forList(listId)).sort(byPosition);
    const members: ListMember[] = [];
    for (const membership of memberships) {
      const conceptId =
        membership.targetType === "concept"
          ? membership.targetId
          : (await stores.languageEntries.find(membership.targetId))?.conceptId;
      const concept = conceptId ? await stores.concepts.find(conceptId) : undefined;
      if (!concept || concept.archivedAt !== undefined) continue;
      const entries = (await stores.languageEntries.where("byConcept", concept.id))
        .filter((entry) => entry.archivedAt === undefined)
        .sort((a, b) => LANGUAGE_RANK[a.language] - LANGUAGE_RANK[b.language]);
      members.push({ membership, concept, entries });
    }
    return { list, members };
  });
}

/** Ids of the live words in a list, in list order. The review queue uses this to study one list. */
export async function listConceptIds(db: LexiDatabase, listId: EntityId): Promise<EntityId[]> {
  return db.read(async (stores) => memberConceptIds(stores, await stores.listMemberships.forList(listId)));
}

function cleanDraft(draft: ListDraft): ListDraft {
  return { name: draft.name.trim(), description: draft.description?.trim() ?? "" };
}

async function nameTaken(stores: LexiStores, name: string, except?: EntityId): Promise<boolean> {
  const lists = await stores.lists.all();
  return lists.some((list) => list.id !== except && list.name.toLowerCase() === name.toLowerCase());
}

export async function createList(
  db: LexiDatabase,
  draft: ListDraft,
  options: { clock?: Clock; idSource?: IdSource } = {},
): Promise<DomainResult<List>> {
  const at = nowIso(options.clock);
  const clean = cleanDraft(draft);
  const parsed = validate(
    listSchema,
    {
      id: createId("list", options.idSource),
      name: clean.name,
      description: clean.description,
      createdAt: at,
      updatedAt: at,
    },
    "LEXI-JSON-001",
    "list",
  );
  if (!parsed.ok) return fail([issue("LEXI-JSON-001", "list.name", "Give the list a name.")]);

  return db.run(async (stores) => {
    if (await nameTaken(stores, clean.name)) {
      return fail([issue("LEXI-JSON-001", "list.name", `You already have a list called "${clean.name}".`)]);
    }
    await stores.lists.put(parsed.value);
    return ok(parsed.value);
  });
}

export async function updateList(
  db: LexiDatabase,
  listId: EntityId,
  draft: ListDraft,
  options: { clock?: Clock } = {},
): Promise<DomainResult<List>> {
  const clean = cleanDraft(draft);
  if (!clean.name) return fail([issue("LEXI-JSON-001", "list.name", "Give the list a name.")]);
  return db.run(async (stores) => {
    const list = await stores.lists.find(listId);
    if (!list) return fail([issue("LEXI-REF-001", "list", `No list with id "${listId}".`)]);
    if (await nameTaken(stores, clean.name, listId)) {
      return fail([issue("LEXI-JSON-001", "list.name", `You already have a list called "${clean.name}".`)]);
    }
    const updated = { ...list, name: clean.name, description: clean.description ?? "", updatedAt: nowIso(options.clock) };
    await stores.lists.put(updated);
    return ok(updated);
  });
}

export async function archiveList(db: LexiDatabase, listId: EntityId, options: { clock?: Clock } = {}) {
  await db.run((stores) => stores.lists.archive(listId, nowIso(options.clock)));
}

export async function restoreList(db: LexiDatabase, listId: EntityId) {
  await db.run((stores) => stores.lists.restore(listId));
}

/** Appends words to the end of a list. Words already in it stay where they are. */
export async function addToList(db: LexiDatabase, listId: EntityId, conceptIds: readonly EntityId[]): Promise<number> {
  return (await appendToList(db, listId, conceptIds)).length;
}

/** Like addToList, but returns the words it added, so the caller can undo exactly those. */
export async function appendToList(
  db: LexiDatabase,
  listId: EntityId,
  conceptIds: readonly EntityId[],
): Promise<EntityId[]> {
  return db.run((stores) => appendInStores(stores, listId, conceptIds));
}

async function appendInStores(stores: LexiStores, listId: EntityId, conceptIds: readonly EntityId[]): Promise<EntityId[]> {
  const existing = await stores.listMemberships.forList(listId);
  const present = new Set(existing.map((membership) => membership.targetId));
  let position = existing.reduce((max, membership) => Math.max(max, membership.position + 1), 0);
  const added: ListMembership[] = [];
  for (const conceptId of conceptIds) {
    if (present.has(conceptId)) continue;
    present.add(conceptId);
    added.push({ listId, targetId: conceptId, targetType: "concept", position: position++ });
  }
  await stores.listMemberships.putMany(added);
  return added.map((membership) => membership.targetId);
}

export type PasteMatch = {
  /** Words found, in paste order. A written form two words share brings in both. */
  conceptIds: EntityId[];
  /** How many of those are already in the list. */
  alreadyInList: number;
  /** Tokens in Chinese, Japanese or Korean script that match no live word. */
  missing: string[];
};

/**
 * Matches pasted text against the written forms of live words, so a whole HSK
 * or JLPT list can be added in one go. Matching is exact: 爱好 does not match 爱.
 */
export async function matchPastedWords(db: LexiDatabase, listId: EntityId, text: string): Promise<PasteMatch> {
  const tokens = splitPastedWords(text);
  return db.read((stores) => matchInStores(stores, listId, tokens));
}

async function matchInStores(stores: LexiStores, listId: EntityId, tokens: readonly string[]): Promise<PasteMatch> {
  {
    const [concepts, entries, memberships] = await Promise.all([
      stores.concepts.all(),
      stores.languageEntries.all(),
      stores.listMemberships.forList(listId),
    ]);
    const live = new Set(concepts.map((concept) => concept.id));
    const byForm = new Map<string, EntityId[]>();
    for (const entry of entries) {
      if (entry.archivedAt !== undefined || !live.has(entry.conceptId)) continue;
      const form = entry.writtenForm.normalize("NFC").trim();
      const ids = byForm.get(form) ?? [];
      if (!ids.includes(entry.conceptId)) ids.push(entry.conceptId);
      byForm.set(form, ids);
    }
    const inList = new Set(await memberConceptIds(stores, memberships));

    const found = new Set<EntityId>();
    const missing: string[] = [];
    for (const token of tokens) {
      const ids = byForm.get(token);
      if (ids) for (const id of ids) found.add(id);
      else if (isCjkWord(token)) missing.push(token);
    }
    const conceptIds = [...found];
    return { conceptIds, alreadyInList: conceptIds.filter((id) => inList.has(id)).length, missing };
  }
}

export type InboxSend = {
  /** New captures, waiting in the Inbox for enrichment. */
  created: number;
  /** Words already waiting in the Inbox, now set to join this list too. */
  linked: number;
  /** Words left out, by why: already in the vocabulary, archived, or repeated in the paste. */
  skipped: Partial<Record<Exclude<CaptureSkipReason, "inbox">, number>>;
  /** Words in Japanese or Korean script. The Inbox captures Chinese only. */
  notChinese: string[];
};

/**
 * Sends words from a pasted list that are not in the vocabulary to the Inbox,
 * so they can be enriched in batches. Each capture remembers the list, and
 * enrichment adds the new word to it (TSD D-035). Words already in the Inbox
 * are linked to the list rather than captured twice, so sending the same
 * paste again changes nothing. All of it is one transaction.
 */
export async function sendMissingToInbox(
  db: LexiDatabase,
  listId: EntityId,
  words: readonly string[],
  options: { clock?: Clock; idSource?: IdSource } = {},
): Promise<DomainResult<InboxSend>> {
  const at = nowIso(options.clock);
  return db.run(async (stores) => {
    const list = await stores.lists.find(listId);
    if (!list || list.archivedAt !== undefined) {
      return fail<InboxSend>([issue("LEXI-DB-001", `lists.${listId}`, `No live list with id "${listId}".`)]);
    }
    return sendInStores(stores, listId, words, at, options.idSource);
  });
}

async function sendInStores(
  stores: LexiStores,
  listId: EntityId,
  words: readonly string[],
  at: string,
  idSource?: IdSource,
): Promise<DomainResult<InboxSend>> {
  const notChinese = words.filter((word) => !isChineseWord(word));
  const chinese = words.filter(isChineseWord);
  {
    const [captures, entries] = await Promise.all([
      stores.captureItems.all({ includeArchived: true }),
      stores.languageEntries.all(),
    ]);
    const { fresh, skipped } = splitDuplicateCaptures(
      chinese.map((sourceText) => ({ sourceText, listIds: [listId] })),
      captures,
      entries,
    );

    const created = [];
    for (const draft of fresh) {
      const built = buildCaptureItem(draft, at, idSource);
      if (!built.ok) return built;
      created.push(built.value);
    }

    const waiting = new Map(
      captures
        .filter((item) => item.archivedAt === undefined && item.status !== "converted")
        .map((item) => [item.sourceText, item]),
    );
    const linked = [];
    const counts: InboxSend["skipped"] = {};
    for (const { sourceText, reason } of skipped) {
      if (reason === "inbox") {
        const item = waiting.get(sourceText);
        if (item && !(item.listIds ?? []).includes(listId)) {
          linked.push({ ...item, listIds: [...(item.listIds ?? []), listId], updatedAt: at });
        }
        continue;
      }
      counts[reason] = (counts[reason] ?? 0) + 1;
    }

    await stores.captureItems.putMany([...created, ...linked]);
    return ok({ created: created.length, linked: linked.length, skipped: counts, notChinese });
  }
}

export type WordListTarget = { listId: EntityId } | { newListName: string };

export type WordListImport = {
  list: List;
  /** Whether the list was made by this import. */
  listCreated: boolean;
  /** Words already in the vocabulary, newly added to the list. */
  added: EntityId[];
  alreadyInList: number;
  /** Words with no match, now waiting in the Inbox (TSD D-035). */
  inbox: InboxSend;
};

/**
 * The whole import in one transaction: make or find the list, add the words
 * you already have, and send the rest to the Inbox to join the list once
 * enriched. It either all lands or none of it does, and repeating it changes
 * nothing, since words already listed or waiting are left alone.
 */
export async function importWordList(
  db: LexiDatabase,
  target: WordListTarget,
  text: string,
  options: { clock?: Clock; idSource?: IdSource } = {},
): Promise<DomainResult<WordListImport>> {
  const at = nowIso(options.clock);
  const tokens = splitPastedWords(text);
  if (!tokens.some(isCjkWord)) {
    return fail([issue("LEXI-JSON-001", "wordList.text", "Paste some Chinese words first.")]);
  }

  let draftList: List | undefined;
  if ("newListName" in target) {
    const name = target.newListName.trim();
    const parsed = validate(
      listSchema,
      { id: createId("list", options.idSource), name, description: "", createdAt: at, updatedAt: at },
      "LEXI-JSON-001",
      "list",
    );
    if (!parsed.ok) return fail([issue("LEXI-JSON-001", "list.name", "Give the list a name.")]);
    draftList = parsed.value;
  }

  try {
    return await importInto(db, draftList, target, tokens, at, options.idSource);
  } catch (cause) {
    // Thrown from inside the transaction, which has rolled everything back.
    return fail([issue("LEXI-DB-001", "wordList", cause instanceof Error ? cause.message : "The import failed.")]);
  }
}

function importInto(
  db: LexiDatabase,
  draftList: List | undefined,
  target: WordListTarget,
  tokens: readonly string[],
  at: string,
  idSource?: IdSource,
): Promise<DomainResult<WordListImport>> {
  return db.run(async (stores) => {
    let list: List | undefined;
    if (draftList) {
      if (await nameTaken(stores, draftList.name)) {
        return fail<WordListImport>([
          issue("LEXI-JSON-001", "list.name", `You already have a list called "${draftList.name}". Pick it instead.`),
        ]);
      }
      await stores.lists.put(draftList);
      list = draftList;
    } else if ("listId" in target) {
      list = await stores.lists.find(target.listId);
      if (!list || list.archivedAt !== undefined) {
        return fail<WordListImport>([issue("LEXI-DB-001", `lists.${target.listId}`, "That list no longer exists.")]);
      }
    }
    if (!list) return fail<WordListImport>([issue("LEXI-DB-001", "lists", "No list chosen.")]);

    const match = await matchInStores(stores, list.id, tokens);
    const added = await appendInStores(stores, list.id, match.conceptIds);
    const inbox = await sendInStores(stores, list.id, match.missing, at, idSource);
    // A failure here aborts the transaction, so the list and additions above are rolled back too.
    if (!inbox.ok) throw new Error(inbox.issues.map((entry) => entry.message).join(" "));

    return ok({ list, listCreated: !!draftList, added, alreadyInList: match.alreadyInList, inbox: inbox.value });
  });
}

/** Takes back an append in one transaction, for the undo after a paste. */
export async function removeManyFromList(db: LexiDatabase, listId: EntityId, targetIds: readonly EntityId[]): Promise<void> {
  await db.run(async (stores) => {
    for (const targetId of targetIds) await stores.listMemberships.remove(listId, targetId);
  });
}

export async function removeFromList(db: LexiDatabase, listId: EntityId, targetId: EntityId): Promise<void> {
  await db.run((stores) => stores.listMemberships.remove(listId, targetId));
}

/** Moves one member up (-1) or down (+1) and renumbers the list from zero. */
export async function moveInList(
  db: LexiDatabase,
  listId: EntityId,
  targetId: EntityId,
  offset: -1 | 1,
): Promise<void> {
  await db.run(async (stores) => {
    const ordered = (await stores.listMemberships.forList(listId)).sort(byPosition);
    const from = ordered.findIndex((membership) => membership.targetId === targetId);
    const to = from + offset;
    if (from < 0 || to < 0 || to >= ordered.length) return;
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved!);
    await stores.listMemberships.putMany(ordered.map((membership, position) => ({ ...membership, position })));
  });
}

/** Which lists hold a word, for the toggles in the word panel. */
export async function listsForConcept(
  db: LexiDatabase,
  conceptId: EntityId,
): Promise<{ list: List; member: boolean }[]> {
  return db.read(async (stores) => {
    const [lists, memberships] = await Promise.all([stores.lists.all(), stores.listMemberships.all()]);
    const holding = new Set(
      memberships.filter((membership) => membership.targetId === conceptId).map((membership) => membership.listId),
    );
    return lists
      .map((list) => ({ list, member: holding.has(list.id) }))
      .sort((a, b) => a.list.name.localeCompare(b.list.name));
  });
}
