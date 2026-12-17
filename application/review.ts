import type { LexiDatabase } from "./repositories";
import type { Concept, Example, LanguageEntry, Relationship, ReviewLogEntry, ReviewState } from "@/domain/entities";
import { relationshipLabel } from "@/domain/relationships";
import type { EntityId } from "@/domain/ids";
import { SUPPORTED_LANGUAGES, type LanguageCode } from "@/domain/language";
import { createId, nowIso } from "@/domain/ids";
import {
  isDueReview,
  isNewCard,
  recallRate,
  type RecallRate,
  newReviewState,
  scheduleReview,
  type ReviewRating,
} from "@/domain/review";
import { isPackWord } from "@/domain/word-pack";
import type { IdSource } from "./capture";

export type Clock = () => Date;

export type ReviewQueueItem = {
  entry: LanguageEntry;
  concept: Concept;
  reviewState: ReviewState;
  examples: readonly Example[];
  /** The concept's other live entries, so the back of a card can show all three languages. */
  siblings: readonly LanguageEntry[];
  /** Typed links to other words, in the card's language where that word has it. */
  links: readonly ReviewLink[];
};

export type ReviewLink = {
  type: string;
  typeLabel: string;
  form: string;
  /** The language `form` is written in. A link placeholder has no entry yet; its label is the Chinese form. */
  formLanguage: LanguageCode;
  /** The stored reading of `form`, or "" when there is none. */
  reading: string;
  label: string;
};

const MAX_LINKS = 4;

export type LanguageReviewStats = {
  language: LanguageCode;
  total: number;
  /** Studied cards due again now. New cards are counted separately. */
  due: number;
  /** Cards never rated yet. */
  new: number;
  learning: number;
  mastered: number;
};

export type ReviewQueueFilter = {
  language?: LanguageCode | "all";
  /** Include cards that are not due yet. Off by default: a session is what is due now. */
  includeNotDue?: boolean;
  /** Only these words, as when studying one list. Leave it out for every word. */
  conceptIds?: readonly EntityId[];
  /**
   * How many brand-new cards a day may bring in. Cards first rated since local
   * midnight count against it, so a second session the same day gets only what
   * is left. Leave it out for no cap.
   */
  newPerDay?: number;
};

/** Local midnight of the day `at` falls on. */
export function startOfLocalDay(at: Date): Date {
  const day = new Date(at);
  day.setHours(0, 0, 0, 0);
  return day;
}

/** Entries whose first ever rating was given at or after `since`. */
function introducedSince(log: readonly ReviewLogEntry[], since: string): number {
  const before = new Set<EntityId>();
  const after = new Set<EntityId>();
  for (const row of log) {
    (row.reviewedAt < since ? before : after).add(row.languageEntryId);
  }
  let count = 0;
  for (const id of after) if (!before.has(id)) count += 1;
  return count;
}

// Chinese is the main language, so when two cards are equally due it comes first.
const LANGUAGE_PRIORITY: Record<LanguageCode, number> = { zh: 0, ja: 1, ko: 2 };

export async function listReviewQueue(
  db: LexiDatabase,
  filter: ReviewQueueFilter = {},
  options: { clock?: Clock } = {},
): Promise<ReviewQueueItem[]> {
  const at = nowIso(options.clock);

  return db.read(async (stores) => {
    const [concepts, entries, examples, reviewStates, log, relationships] = await Promise.all([
      stores.concepts.all(),
      stores.languageEntries.all(),
      stores.examples.all(),
      stores.reviewStates.all(),
      filter.newPerDay === undefined ? Promise.resolve([]) : stores.reviewLog.all(),
      stores.relationships.all(),
    ]);

    const conceptById = new Map<EntityId, Concept>(concepts.map((concept) => [concept.id, concept]));
    const stateByEntry = new Map<EntityId, ReviewState>(
      reviewStates.map((state) => [state.languageEntryId, state]),
    );

    const examplesByEntry = new Map<EntityId, Example[]>();
    for (const example of examples) {
      const list = examplesByEntry.get(example.languageEntryId) ?? [];
      list.push(example);
      examplesByEntry.set(example.languageEntryId, list);
    }
    for (const list of examplesByEntry.values()) list.sort((a, b) => a.position - b.position);

    const entriesByConcept = new Map<EntityId, LanguageEntry[]>();
    for (const entry of entries) {
      const list = entriesByConcept.get(entry.conceptId) ?? [];
      list.push(entry);
      entriesByConcept.set(entry.conceptId, list);
    }

    const linksByConcept = new Map<EntityId, Relationship[]>();
    for (const relationship of relationships) {
      for (const end of [relationship.sourceConceptId, relationship.targetConceptId]) {
        linksByConcept.set(end, [...(linksByConcept.get(end) ?? []), relationship]);
      }
    }

    function linksFor(entry: LanguageEntry): ReviewLink[] {
      const seen = new Set<EntityId>();
      const result: ReviewLink[] = [];
      for (const relationship of linksByConcept.get(entry.conceptId) ?? []) {
        const otherId =
          relationship.sourceConceptId === entry.conceptId ? relationship.targetConceptId : relationship.sourceConceptId;
        const other = conceptById.get(otherId);
        if (!other || otherId === entry.conceptId || seen.has(otherId)) continue;
        const otherEntries = entriesByConcept.get(otherId) ?? [];
        const form =
          otherEntries.find((candidate) => candidate.language === entry.language) ??
          otherEntries.find((candidate) => candidate.language === "zh") ??
          otherEntries[0];
        seen.add(otherId);
        result.push({
          type: relationship.type,
          typeLabel: relationshipLabel(relationship.type),
          form: form?.writtenForm ?? other.label,
          formLanguage: form?.language ?? "zh",
          reading: form?.reading ?? "",
          label: other.label,
        });
        if (result.length === MAX_LINKS) break;
      }
      return result;
    }

    const activeLanguage = filter.language ?? "all";
    const onlyConcepts = filter.conceptIds ? new Set(filter.conceptIds) : null;
    const items: ReviewQueueItem[] = [];

    for (const entry of entries) {
      if (activeLanguage !== "all" && entry.language !== activeLanguage) continue;
      if (onlyConcepts && !onlyConcepts.has(entry.conceptId)) continue;

      const concept = conceptById.get(entry.conceptId);
      if (!concept) continue;

      const state = stateByEntry.get(entry.id) ?? newReviewState(entry.id, at);
      if (!filter.includeNotDue && state.dueAt > at) continue;

      items.push({
        entry,
        concept,
        reviewState: state,
        examples: examplesByEntry.get(entry.id) ?? [],
        siblings: (entriesByConcept.get(entry.conceptId) ?? [])
          .filter((sibling) => sibling.id !== entry.id)
          .sort((a, b) => LANGUAGE_PRIORITY[a.language] - LANGUAGE_PRIORITY[b.language]),
        links: linksFor(entry),
      });
    }

    /*
     * Cards already in rotation come before brand-new ones, so a backlog of new
     * words never pushes reviews you owe past their date. Within each group the
     * most overdue card goes first, then Chinese before Japanese before Korean.
     */
    const sorted = items.sort((a, b) => {
      const aNew = a.reviewState.lastReviewedAt === null ? 1 : 0;
      const bNew = b.reviewState.lastReviewedAt === null ? 1 : 0;
      if (aNew !== bNew) return aNew - bNew;

      const byDue = a.reviewState.dueAt.localeCompare(b.reviewState.dueAt);
      if (byDue !== 0) return byDue;

      return LANGUAGE_PRIORITY[a.entry.language] - LANGUAGE_PRIORITY[b.entry.language];
    });

    const ordered = interleaveNewCards(sorted);
    if (filter.newPerDay === undefined) return ordered;

    // New cards come last, so capping them never drops a review that is owed.
    const today = startOfLocalDay(new Date(at)).toISOString();
    let allowance = Math.max(0, filter.newPerDay - introducedSince(log, today));
    return ordered.filter((item) => {
      if (item.reviewState.lastReviewedAt !== null) return true;
      if (allowance === 0) return false;
      allowance -= 1;
      return true;
    });
  });
}

/**
 * New cards take turns: one of your own words, then one from a word pack, and
 * so on, each side in its own order. Ordering by date alone let words you
 * captured before installing a pack fill every day's new-card allowance, so
 * the pack's words never came up. Cards in rotation keep their place in front.
 */
export function interleaveNewCards(sorted: readonly ReviewQueueItem[]): ReviewQueueItem[] {
  const studied: ReviewQueueItem[] = [];
  const own: ReviewQueueItem[] = [];
  const pack: ReviewQueueItem[] = [];
  for (const item of sorted) {
    if (item.reviewState.lastReviewedAt !== null) studied.push(item);
    else (isPackWord(item.concept.tags) ? pack : own).push(item);
  }
  const fresh: ReviewQueueItem[] = [];
  for (let index = 0; index < Math.max(own.length, pack.length); index += 1) {
    const mine = own[index];
    const packed = pack[index];
    if (mine) fresh.push(mine);
    if (packed) fresh.push(packed);
  }
  return [...studied, ...fresh];
}

/** What a rating changed, so it can be taken back. */
export type RatingReceipt = {
  languageEntryId: EntityId;
  /** The state before the rating, or null when the entry had none stored. */
  previous: ReviewState | null;
  updated: ReviewState;
  /** The review log row the rating wrote, or null when the entry was missing. */
  logId: EntityId | null;
};

export async function rateEntry(
  db: LexiDatabase,
  languageEntryId: EntityId,
  rating: ReviewRating,
  options: { clock?: Clock; idSource?: IdSource } = {},
): Promise<RatingReceipt> {
  const at = nowIso(options.clock);

  return db.run(async (stores) => {
    const [existing, entry] = await Promise.all([
      stores.reviewStates.find(languageEntryId),
      stores.languageEntries.find(languageEntryId),
    ]);
    const current = existing ?? newReviewState(languageEntryId, at);

    const updated = scheduleReview(current, rating, at);
    await stores.reviewStates.put(updated);

    let logId: EntityId | null = null;
    if (entry) {
      logId = createId("reviewLog", options.idSource);
      await stores.reviewLog.add({
        id: logId,
        languageEntryId,
        language: entry.language,
        rating,
        reviewedAt: at,
      });
    }

    return { languageEntryId, previous: existing ?? null, updated, logId };
  });
}

export async function recordReviewRating(
  db: LexiDatabase,
  languageEntryId: EntityId,
  rating: ReviewRating,
  options: { clock?: Clock; idSource?: IdSource } = {},
): Promise<ReviewState> {
  return (await rateEntry(db, languageEntryId, rating, options)).updated;
}

/**
 * Takes a rating back: the schedule returns to what it was and the log row
 * goes, in one transaction. It refuses when the entry has been rated again
 * since, so an undo never overwrites a newer review.
 */
export async function undoRating(db: LexiDatabase, receipt: RatingReceipt): Promise<boolean> {
  return db.run(async (stores) => {
    const now = await stores.reviewStates.find(receipt.languageEntryId);
    if (!now || now.lastReviewedAt !== receipt.updated.lastReviewedAt || now.dueAt !== receipt.updated.dueAt) {
      return false;
    }
    if (receipt.previous) await stores.reviewStates.put(receipt.previous);
    else await stores.reviewStates.remove(receipt.languageEntryId);
    if (receipt.logId) await stores.reviewLog.remove(receipt.logId);
    return true;
  });
}

export async function reviewOverviewStats(
  db: LexiDatabase,
  options: { clock?: Clock } = {},
): Promise<Record<LanguageCode, LanguageReviewStats>> {
  const at = nowIso(options.clock);

  return db.read(async (stores) => {
    const [concepts, entries, reviewStates] = await Promise.all([
      stores.concepts.all(),
      stores.languageEntries.all(),
      stores.reviewStates.all(),
    ]);

    const liveConcepts = new Set(concepts.map((concept) => concept.id));
    const stateByEntry = new Map<EntityId, ReviewState>(
      reviewStates.map((state) => [state.languageEntryId, state]),
    );

    const result: Record<LanguageCode, LanguageReviewStats> = {
      zh: { language: "zh", total: 0, due: 0, new: 0, learning: 0, mastered: 0 },
      ja: { language: "ja", total: 0, due: 0, new: 0, learning: 0, mastered: 0 },
      ko: { language: "ko", total: 0, due: 0, new: 0, learning: 0, mastered: 0 },
    };

    for (const entry of entries) {
      if (!liveConcepts.has(entry.conceptId)) continue;
      const stats = result[entry.language];

      stats.total += 1;
      const state = stateByEntry.get(entry.id);
      if (isNewCard(state)) stats.new += 1;
      if (isDueReview(state, at)) stats.due += 1;
      if (state) {
        if (state.status === "learning" || state.status === "relearning") stats.learning += 1;
        if (state.status === "mastered") stats.mastered += 1;
      }
    }

    return result;
  });
}

/** How many brand-new cards today's limit still lets in, across languages. */
export async function newCardsLeftToday(
  db: LexiDatabase,
  newPerDay: number,
  options: { clock?: Clock } = {},
): Promise<number> {
  const at = nowIso(options.clock);
  const today = startOfLocalDay(new Date(at)).toISOString();
  const log = await db.read((stores) => stores.reviewLog.all());
  return Math.max(0, newPerDay - introducedSince(log, today));
}

/** Your recall rate on known cards over the last `days` days (TSD D-041). */
export async function recentRecallRate(
  db: LexiDatabase,
  options: { clock?: Clock; days?: number } = {},
): Promise<RecallRate> {
  const until = nowIso(options.clock);
  const since = new Date(new Date(until).getTime() - (options.days ?? 30) * 24 * 60 * 60 * 1000).toISOString();
  const log = await db.read((stores) => stores.reviewLog.all());
  return recallRate(log, since, until);
}

export type ActivityDay = {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  counts: Record<LanguageCode, number>;
};

export function localDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Ratings per local day for the last `days` days, today last. Days with no reviews are zero. */
export function bucketReviewLog(
  log: readonly ReviewLogEntry[],
  days: number,
  today: Date,
): ActivityDay[] {
  const buckets: ActivityDay[] = [];
  const index = new Map<string, ActivityDay>();

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    const bucket: ActivityDay = { date: localDateKey(day), counts: { zh: 0, ja: 0, ko: 0 } };
    buckets.push(bucket);
    index.set(bucket.date, bucket);
  }

  for (const row of log) {
    const bucket = index.get(localDateKey(new Date(row.reviewedAt)));
    if (bucket && SUPPORTED_LANGUAGES.includes(row.language)) bucket.counts[row.language] += 1;
  }

  return buckets;
}

export async function reviewActivity(
  db: LexiDatabase,
  days: number,
  options: { clock?: Clock } = {},
): Promise<ActivityDay[]> {
  const today = (options.clock ?? (() => new Date()))();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1));
  const log = await db.read((stores) => stores.reviewLog.since(start.toISOString()));
  return bucketReviewLog(log, days, today);
}

export type ForecastDay = {
  /** Local date, YYYY-MM-DD. */
  date: string;
  /** Cards in rotation that fall due that day. Today also holds everything overdue. */
  due: number;
};

/**
 * How many reviews each of the next `days` local days will bring, today
 * first. Only cards already in rotation count: brand-new cards come in at the
 * daily new-card pace, not on a date.
 */
export function bucketForecast(states: readonly ReviewState[], days: number, today: Date): ForecastDay[] {
  const buckets: ForecastDay[] = [];
  const index = new Map<string, ForecastDay>();
  for (let offset = 0; offset < days; offset += 1) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    const bucket = { date: localDateKey(day), due: 0 };
    buckets.push(bucket);
    index.set(bucket.date, bucket);
  }
  const todayKey = localDateKey(today);
  for (const state of states) {
    if (state.lastReviewedAt === null) continue;
    const key = localDateKey(new Date(state.dueAt));
    const bucket = key < todayKey ? buckets[0] : index.get(key);
    if (bucket) bucket.due += 1;
  }
  return buckets;
}

export async function reviewForecast(
  db: LexiDatabase,
  options: { clock?: Clock; days?: number } = {},
): Promise<ForecastDay[]> {
  const today = options.clock?.() ?? new Date();
  return db.read(async (stores) => {
    const [concepts, entries, states] = await Promise.all([
      stores.concepts.all(),
      stores.languageEntries.all(),
      stores.reviewStates.all(),
    ]);
    const live = new Set(concepts.map((concept) => concept.id));
    const liveEntries = new Set(entries.filter((entry) => live.has(entry.conceptId)).map((entry) => entry.id));
    return bucketForecast(
      states.filter((state) => liveEntries.has(state.languageEntryId)),
      options.days ?? 7,
      today,
    );
  });
}
