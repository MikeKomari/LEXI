import { describe, expect, it } from "vitest";
import {
  assertLanguageIsolation,
  changedEntries,
  emptyReviewStore,
  getReviewState,
  isMastered,
  newReviewState,
  putReviewState,
  reviewStatesForConcept,
  reviewStatusRank,
  sameReviewState,
  seedReviewStates,
  updateReviewState,
  type ReviewStore,
} from "@/domain/review";
import { REVIEW_STATUSES, type ReviewState } from "@/domain/entities";
import { CONCEPT, DUE, ENTRIES, ENTRY_JA, ENTRY_KO, ENTRY_ZH, LATER } from "../../fixtures/vocabulary";

function seeded(): ReviewStore {
  const result = seedReviewStates(ENTRIES, DUE);
  if (!result.ok) {
    throw new Error("fixture setup failed");
  }
  return result.value;
}

function requireState(store: ReviewStore, id: string): ReviewState {
  const state = getReviewState(store, id);
  if (!state) {
    throw new Error(`missing review state for ${id}`);
  }
  return state;
}

function reviewed(state: ReviewState): ReviewState {
  return {
    ...state,
    status: "learning",
    mastery: 40,
    interval: 1,
    repetitions: 1,
    lastReviewedAt: LATER,
  };
}

describe("language isolated review state", () => {
  it("gives one concept three independent states", () => {
    const store = seeded();
    const summaries = reviewStatesForConcept(store, ENTRIES, CONCEPT.id);

    expect(summaries).toHaveLength(3);
    expect(summaries.map((summary) => summary.language).sort()).toEqual(["ja", "ko", "zh"]);
    for (const summary of summaries) {
      expect(summary.state).toBeDefined();
      expect(summary.state?.languageEntryId).toBe(summary.languageEntryId);
    }
  });

  it("keys each state by its own language entry", () => {
    const store = seeded();
    expect(requireState(store, ENTRY_ZH.id).languageEntryId).toBe(ENTRY_ZH.id);
    expect(requireState(store, ENTRY_JA.id).languageEntryId).toBe(ENTRY_JA.id);
    expect(requireState(store, ENTRY_KO.id).languageEntryId).toBe(ENTRY_KO.id);
  });

  it("changes only the reviewed language", () => {
    const before = seeded();
    const updated = updateReviewState(before, reviewed(requireState(before, ENTRY_ZH.id)));
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;

    expect(changedEntries(before, updated.value)).toEqual([ENTRY_ZH.id]);
    expect(assertLanguageIsolation(before, updated.value, ENTRY_ZH.id).ok).toBe(true);

    expect(requireState(updated.value, ENTRY_ZH.id).mastery).toBe(40);
    expect(requireState(updated.value, ENTRY_JA.id)).toEqual(requireState(before, ENTRY_JA.id));
    expect(requireState(updated.value, ENTRY_KO.id)).toEqual(requireState(before, ENTRY_KO.id));
  });

  it("does not mark the other languages mastered when one is mastered", () => {
    const before = seeded();
    const mastered: ReviewState = {
      ...requireState(before, ENTRY_ZH.id),
      status: "review",
      mastery: 100,
      repetitions: 6,
      interval: 21,
      lastReviewedAt: LATER,
    };
    const updated = updateReviewState(before, mastered);
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;

    expect(requireState(updated.value, ENTRY_ZH.id).mastery).toBe(100);
    expect(requireState(updated.value, ENTRY_JA.id).mastery).toBe(0);
    expect(requireState(updated.value, ENTRY_KO.id).mastery).toBe(0);
    expect(requireState(updated.value, ENTRY_JA.id).status).toBe("new");
    expect(requireState(updated.value, ENTRY_KO.id).status).toBe("new");
  });

  it("tracks a lapse on one language without touching the others", () => {
    const before = seeded();
    const lapsed: ReviewState = {
      ...requireState(before, ENTRY_JA.id),
      status: "relearning",
      lapses: 1,
      repetitions: 0,
      lastReviewedAt: LATER,
    };
    const updated = updateReviewState(before, lapsed);
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;

    expect(requireState(updated.value, ENTRY_JA.id).lapses).toBe(1);
    expect(requireState(updated.value, ENTRY_JA.id).status).toBe("relearning");
    expect(requireState(updated.value, ENTRY_ZH.id).lapses).toBe(0);
    expect(requireState(updated.value, ENTRY_KO.id).lapses).toBe(0);
  });

  it("flags an isolation failure when two entries move at once", () => {
    const before = seeded();
    const after = putReviewState(
      putReviewState(before, reviewed(requireState(before, ENTRY_ZH.id))),
      reviewed(requireState(before, ENTRY_KO.id)),
    );

    const verdict = assertLanguageIsolation(before, after, ENTRY_ZH.id);
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) {
      expect(verdict.issues[0]?.code).toBe("LEXI-REVIEW-001");
      expect(verdict.issues[0]?.message).toContain(ENTRY_KO.id);
    }
  });

  it("flags an isolation failure when the expected entry did not change", () => {
    const before = seeded();
    const verdict = assertLanguageIsolation(before, before, ENTRY_ZH.id);
    expect(verdict.ok).toBe(false);
  });
});

describe("review status ladder", () => {
  it("orders the statuses from new to mastered", () => {
    expect(reviewStatusRank("new")).toBe(0);
    expect(reviewStatusRank("learning")).toBe(1);
    expect(reviewStatusRank("familiar")).toBe(2);
    expect(reviewStatusRank("review")).toBe(3);
    expect(reviewStatusRank("mastered")).toBe(4);
  });

  it("places relearning at the learning step", () => {
    expect(reviewStatusRank("relearning")).toBe(reviewStatusRank("learning"));
  });

  it("treats only mastered as mastered", () => {
    expect(isMastered("mastered")).toBe(true);
    expect(isMastered("review")).toBe(false);
    expect(isMastered("familiar")).toBe(false);
  });

  it("accepts a state at every status", () => {
    const store = seeded();
    for (const status of REVIEW_STATUSES) {
      const result = updateReviewState(store, { ...requireState(store, ENTRY_ZH.id), status });
      expect(result.ok).toBe(true);
    }
  });
});

describe("review state validation", () => {
  it("rejects a state for an unknown language entry", () => {
    const result = updateReviewState(emptyReviewStore(), newReviewState("ent_missing", DUE));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-REVIEW-001");
    }
  });

  it("rejects mastery outside the allowed range", () => {
    const store = seeded();
    const result = updateReviewState(store, {
      ...requireState(store, ENTRY_ZH.id),
      mastery: 150,
    });
    expect(result.ok).toBe(false);
  });

  it("leaves the store untouched when a write is rejected", () => {
    const store = seeded();
    const result = updateReviewState(store, { ...requireState(store, ENTRY_ZH.id), mastery: -1 });
    expect(result.ok).toBe(false);
    expect(requireState(store, ENTRY_ZH.id).mastery).toBe(0);
  });
});

describe("determinism", () => {
  it("produces the same state from the same inputs", () => {
    const first = seedReviewStates(ENTRIES, DUE);
    const second = seedReviewStates(ENTRIES, DUE);
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.value).toEqual(second.value);
  });

  it("does not mutate the input store", () => {
    const before = seeded();
    const snapshot = structuredClone(before);
    updateReviewState(before, reviewed(requireState(before, ENTRY_ZH.id)));
    expect(before).toEqual(snapshot);
  });
});

describe("changedEntries", () => {
  it("reports added and removed keys", () => {
    const before: ReviewStore = { ent_a: newReviewState("ent_a", DUE) };
    const after: ReviewStore = { ent_b: newReviewState("ent_b", DUE) };
    expect(changedEntries(before, after)).toEqual(["ent_a", "ent_b"]);
  });

  it("returns nothing when stores are equivalent", () => {
    const before = seeded();
    const after = seeded();
    expect(changedEntries(before, after)).toEqual([]);
  });
});

describe("sameReviewState", () => {
  it("detects a single differing field", () => {
    const base = newReviewState("ent_a", DUE);
    expect(sameReviewState(base, { ...base })).toBe(true);
    expect(sameReviewState(base, { ...base, mastery: 1 })).toBe(false);
    expect(sameReviewState(base, { ...base, status: "review" })).toBe(false);
    expect(sameReviewState(base, { ...base, dueAt: LATER })).toBe(false);
    expect(sameReviewState(base, { ...base, lastReviewedAt: LATER })).toBe(false);
    expect(sameReviewState(base, { ...base, lapses: 1 })).toBe(false);
  });
});
