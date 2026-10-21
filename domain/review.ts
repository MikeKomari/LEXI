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

export function scheduleReview(
  previous: ReviewState,
  rating: ReviewRating,
  reviewedAt: IsoTimestamp,
): ReviewState {
  const atDate = new Date(reviewedAt);
  let status: ReviewStatus = previous.status;
  let interval = previous.interval;
  let repetitions = previous.repetitions;
  let lapses = previous.lapses;
  let mastery = previous.mastery;

  switch (rating) {
    case "again": {
      status = "relearning";
      lapses += 1;
      repetitions = 0;
      interval = 1;
      mastery = Math.max(0, mastery - 20);
      break;
    }
    case "hard": {
      status = previous.status === "new" ? "learning" : previous.status;
      repetitions += 1;
      interval = Math.max(1, Math.round((interval || 1) * 1.2));
      mastery = Math.min(100, mastery + 10);
      break;
    }
    case "good": {
      repetitions += 1;
      status = repetitions >= 3 ? "review" : "learning";
      interval = interval === 0 ? 1 : interval === 1 ? 3 : Math.round(interval * 2);
      mastery = Math.min(100, mastery + 20);
      break;
    }
    case "easy": {
      repetitions += 1;
      status = repetitions >= 2 ? "review" : "familiar";
      interval = interval === 0 ? 3 : Math.round(interval * 2.5);
      mastery = Math.min(100, mastery + 30);
      break;
    }
  }

  if (mastery >= 95 && repetitions >= 5) {
    status = "mastered";
  }

  const nextDue = new Date(atDate.getTime() + Math.max(1, interval) * 24 * 60 * 60 * 1000).toISOString();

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
