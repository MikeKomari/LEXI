import { fail, issue, ok, type DomainIssue, type DomainResult } from "./errors";
import {
  reviewStateSchema,
  validate,
  type LanguageEntry,
  type ReviewState,
  type ReviewStatus,
} from "./entities";
import type { EntityId, IsoTimestamp } from "./ids";
import type { LanguageCode } from "./language";

export type ReviewStore = Readonly<Record<EntityId, ReviewState>>;

const STATUS_LADDER: readonly ReviewStatus[] = [
  "new",
  "learning",
  "familiar",
  "review",
  "mastered",
];

export function reviewStatusRank(status: ReviewStatus): number {
  if (status === "relearning") {
    return STATUS_LADDER.indexOf("learning");
  }
  return STATUS_LADDER.indexOf(status);
}

/** Lapses after which a card counts as tricky: one you keep forgetting and may need to study differently. */
export const TRICKY_LAPSES = 3;

export function isTricky(state: ReviewState | undefined): boolean {
  return (state?.lapses ?? 0) >= TRICKY_LAPSES;
}

/**
 * A card you have studied whose next review has come round. Brand-new cards
 * are not "due": they come in at the daily new-card pace, so counting a
 * whole imported word pack as due would only alarm (TSD D-037).
 */
export function isDueReview(state: ReviewState | undefined, at: string): boolean {
  return state !== undefined && state.lastReviewedAt !== null && state.dueAt <= at;
}

/** A card never rated yet, with or without a stored state. */
export function isNewCard(state: ReviewState | undefined): boolean {
  return state === undefined || state.lastReviewedAt === null;
}

export function isMastered(status: ReviewStatus): boolean {
  return status === "mastered";
}

export function emptyReviewStore(): ReviewStore {
  return {};
}

export function newReviewState(languageEntryId: EntityId, dueAt: IsoTimestamp): ReviewState {
  return {
    languageEntryId,
    status: "new",
    mastery: 0,
    dueAt,
    interval: 0,
    repetitions: 0,
    lapses: 0,
    lastReviewedAt: null,
  };
}

export function getReviewState(store: ReviewStore, languageEntryId: EntityId): ReviewState | undefined {
  return store[languageEntryId];
}

export function putReviewState(store: ReviewStore, state: ReviewState): ReviewStore {
  return { ...store, [state.languageEntryId]: state };
}

export function changedEntries(before: ReviewStore, after: ReviewStore): EntityId[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const changed: EntityId[] = [];
  for (const key of keys) {
    const previous = before[key];
    const next = after[key];
    if (!previous || !next || !sameReviewState(previous, next)) {
      changed.push(key);
    }
  }
  return changed.sort();
}

export function sameReviewState(a: ReviewState, b: ReviewState): boolean {
  return (
    a.languageEntryId === b.languageEntryId &&
    a.status === b.status &&
    a.mastery === b.mastery &&
    a.dueAt === b.dueAt &&
    a.interval === b.interval &&
    a.repetitions === b.repetitions &&
    a.lapses === b.lapses &&
    a.lastReviewedAt === b.lastReviewedAt
  );
}

export type ConceptReviewSummary = {
  language: LanguageCode;
  languageEntryId: EntityId;
  state: ReviewState | undefined;
};

export function reviewStatesForConcept(
  store: ReviewStore,
  entries: readonly LanguageEntry[],
  conceptId: EntityId,
): ConceptReviewSummary[] {
  return entries
    .filter((entry) => entry.conceptId === conceptId && entry.archivedAt === undefined)
    .map((entry) => ({
      language: entry.language,
      languageEntryId: entry.id,
      state: store[entry.id],
    }));
}

export function seedReviewStates(
  entries: readonly LanguageEntry[],
  dueAt: IsoTimestamp,
): DomainResult<ReviewStore> {
  const issues: DomainIssue[] = [];
  let store: ReviewStore = emptyReviewStore();

  for (const entry of entries) {
    const result = validate(reviewStateSchema, newReviewState(entry.id, dueAt), "LEXI-REVIEW-001", `reviewStates.${entry.id}`);
    if (!result.ok) {
      issues.push(...result.issues);
      continue;
    }
    store = putReviewState(store, result.value);
  }

  if (issues.length > 0) {
    return fail(issues);
  }
  return ok(store);
}

export function updateReviewState(
  store: ReviewStore,
  state: ReviewState,
): DomainResult<ReviewStore> {
  const result = validate(
    reviewStateSchema,
    state,
    "LEXI-REVIEW-001",
    `reviewStates.${state.languageEntryId}`,
  );

  if (!result.ok) {
    return result;
  }

  const existing = store[state.languageEntryId];
  if (!existing) {
    return fail([
      issue(
        "LEXI-REVIEW-001",
        `reviewStates.${state.languageEntryId}`,
        `No review state exists for language entry "${state.languageEntryId}".`,
      ),
    ]);
  }

  return ok(putReviewState(store, result.value));
}

export function assertLanguageIsolation(
  before: ReviewStore,
  after: ReviewStore,
  changedLanguageEntryId: EntityId,
): DomainResult<true> {
  const changed = changedEntries(before, after);
  const unexpected = changed.filter((id) => id !== changedLanguageEntryId);

  if (unexpected.length > 0) {
    return fail([
      issue(
        "LEXI-REVIEW-001",
        "reviewStates",
        `Updating "${changedLanguageEntryId}" also changed ${unexpected.join(", ")}. Review state must stay per language entry.`,
      ),
    ]);
  }

  if (!changed.includes(changedLanguageEntryId)) {
    return fail([
      issue(
        "LEXI-REVIEW-001",
        `reviewStates.${changedLanguageEntryId}`,
        `Expected "${changedLanguageEntryId}" to change, but it did not.`,
      ),
    ]);
  }

  return ok(true);
}

export type ReviewRating = "again" | "hard" | "good" | "easy";

/**
 * The interval policy, in days. Every constant the scheduler uses lives here
 * so the rules can be read, tested and tuned in one place (TSD section 4.5).
 */
export const SCHEDULER_POLICY = {
  /** No card waits longer than this between reviews. */
  maxIntervalDays: 365,
  /** Share of the old gap a card keeps after "again", so one slip does not erase months. */
  lapseKeep: 0.25,
  /** How much "good" multiplies the gap for a card you have never forgotten. */
  baseGrowth: 2,
  /** Each lapse slows that growth by this much, so words you keep forgetting come back sooner. */
  growthPenaltyPerLapse: 0.15,
  /** Growth never drops below this, however often a card is forgotten. */
  minGrowth: 1.3,
  /** "hard" grows the gap by this factor, and always by at least one day. */
  hardGrowth: 1.2,
  /** "easy" grows the gap by this much more than "good" would. */
  easyBonus: 1.25,
  /** First gaps for a card that has no gap yet. */
  firstGood: 1,
  secondGood: 3,
  firstEasy: 3,
} as const;

/** The "good" multiplier for a card, slower the more often it has been forgotten. */
export function growthFor(lapses: number): number {
  const policy = SCHEDULER_POLICY;
  return Math.max(policy.minGrowth, policy.baseGrowth - policy.growthPenaltyPerLapse * lapses);
}

function capped(days: number): number {
  return Math.min(SCHEDULER_POLICY.maxIntervalDays, Math.max(1, days));
}

export function scheduleReview(
  previous: ReviewState,
  rating: ReviewRating,
  reviewedAt: IsoTimestamp,
): ReviewState {
  const policy = SCHEDULER_POLICY;
  const atDate = new Date(reviewedAt);
  let status: ReviewStatus = previous.status;
  let interval = previous.interval;
  let repetitions = previous.repetitions;
  let lapses = previous.lapses;
  let mastery = previous.mastery;
  // Growth is set by the lapses before this review, so a miss slows the next climb, not this drop.
  const growth = growthFor(previous.lapses);

  switch (rating) {
    case "again": {
      status = "relearning";
      lapses += 1;
      repetitions = 0;
      interval = capped(Math.round(previous.interval * policy.lapseKeep));
      mastery = Math.max(0, mastery - 20);
      break;
    }
    case "hard": {
      status = previous.status === "new" ? "learning" : previous.status;
      repetitions += 1;
      // At least one day more than before, so a run of "hard" still moves forward.
      interval =
        previous.interval === 0
          ? 1
          : capped(Math.max(previous.interval + 1, Math.round(previous.interval * policy.hardGrowth)));
      mastery = Math.min(100, mastery + 10);
      break;
    }
    case "good": {
      repetitions += 1;
      status = repetitions >= 3 ? "review" : "learning";
      interval =
        previous.interval === 0
          ? policy.firstGood
          : previous.interval === 1
            ? policy.secondGood
            : capped(Math.max(previous.interval + 1, Math.round(previous.interval * growth)));
      mastery = Math.min(100, mastery + 20);
      break;
    }
    case "easy": {
      repetitions += 1;
      status = repetitions >= 2 ? "review" : "familiar";
      interval =
        previous.interval === 0
          ? policy.firstEasy
          : capped(Math.max(previous.interval + 2, Math.round(previous.interval * growth * policy.easyBonus)));
      mastery = Math.min(100, mastery + 30);
      break;
    }
  }

  if (mastery >= 95 && repetitions >= 5) {
    status = "mastered";
  }

  const nextDue = new Date(atDate.getTime() + interval * 24 * 60 * 60 * 1000).toISOString();

  return {
    ...previous,
    status,
    mastery,
    dueAt: nextDue,
    interval,
    repetitions,
    lapses,
    lastReviewedAt: reviewedAt,
  };
}

/**
 * Catch-up mode (TSD D-041): while this many studied cards or more are due,
 * no brand-new cards come in, so a backlog after a few missed days shrinks
 * instead of growing. A session can still choose to add them.
 */
export const CATCH_UP_DUE = 100;

export function isCatchingUp(dueReviews: number): boolean {
  return dueReviews >= CATCH_UP_DUE;
}

/** How many new cards a session may bring in, given what is due and what today's limit has left. */
export function newCardsAllowed(dueReviews: number, newLeftToday: number, override = false): number {
  if (isCatchingUp(dueReviews) && !override) return 0;
  return Math.max(0, newLeftToday);
}

/** A card counts as known once its first review is at least this many days before the review being measured. */
export const KNOWN_AFTER_DAYS = 21;
/** Below this many reviews the rate says too little to show. */
export const RECALL_MIN_REVIEWS = 50;
/** Below this rate, the guide's advice is to slow down on new cards. */
export const RECALL_LOW = 0.8;

export type RecallRate = {
  /** Reviews of known cards in the window. */
  reviews: number;
  /** Of those, how many were not rated "again". */
  recalled: number;
  /** recalled / reviews, or null when there are fewer than RECALL_MIN_REVIEWS reviews. */
  rate: number | null;
};

/**
 * How often you remember cards you have known for a while (TSD D-041):
 * reviews in [since, until) of entries first reviewed at least
 * KNOWN_AFTER_DAYS earlier, and the share not rated "again". It reads only
 * the review log, so it does not depend on how a schedule was set.
 */
export function recallRate(
  log: readonly { languageEntryId: string; rating: string; reviewedAt: string }[],
  since: string,
  until: string,
): RecallRate {
  const firstSeen = new Map<string, string>();
  for (const row of log) {
    const first = firstSeen.get(row.languageEntryId);
    if (first === undefined || row.reviewedAt < first) firstSeen.set(row.languageEntryId, row.reviewedAt);
  }
  const knownGap = KNOWN_AFTER_DAYS * 24 * 60 * 60 * 1000;
  let reviews = 0;
  let recalled = 0;
  for (const row of log) {
    if (row.reviewedAt < since || row.reviewedAt >= until) continue;
    const first = firstSeen.get(row.languageEntryId)!;
    if (new Date(row.reviewedAt).getTime() - new Date(first).getTime() < knownGap) continue;
    reviews += 1;
    if (row.rating !== "again") recalled += 1;
  }
  return { reviews, recalled, rate: reviews >= RECALL_MIN_REVIEWS ? recalled / reviews : null };
}
