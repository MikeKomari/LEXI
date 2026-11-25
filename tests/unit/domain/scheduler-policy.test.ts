import { describe, expect, it } from "vitest";
import { growthFor, newReviewState, scheduleReview, SCHEDULER_POLICY, type ReviewRating } from "@/domain/review";
import type { ReviewState } from "@/domain/entities";

const NOW = "2026-11-25T09:00:00.000Z";
const DAY = 24 * 60 * 60 * 1000;

function card(patch: Partial<ReviewState> = {}): ReviewState {
  return { ...newReviewState("ent_1", NOW), status: "review", repetitions: 4, lastReviewedAt: NOW, ...patch };
}

function gapAfter(state: ReviewState, rating: ReviewRating): number {
  return scheduleReview(state, rating, NOW).interval;
}

describe("scheduler policy", () => {
  it.each([
    // [previous gap, lapses, rating, next gap]
    [0, 0, "good", 1],
    [1, 0, "good", 3],
    [3, 0, "good", 6],
    [10, 0, "good", 20],
    [10, 2, "good", 17], // growth 2 − 0.3 = 1.7
    [10, 10, "good", 13], // growth floors at 1.3
    [0, 0, "easy", 3],
    [10, 0, "easy", 25], // 10 × 2 × 1.25
    [0, 0, "hard", 1],
    [10, 0, "hard", 12],
    [1, 0, "hard", 2], // never stuck: at least one day more
    [2, 0, "hard", 3],
    [180, 0, "again", 45], // keeps a quarter of the old gap
    [10, 0, "again", 3],
    [1, 0, "again", 1], // never below one day
  ] as const)("gap %i with %i lapses, rated %s, becomes %i days", (interval, lapses, rating, expected) => {
    expect(gapAfter(card({ interval, lapses }), rating)).toBe(expected);
  });

  it("never schedules past the maximum gap", () => {
    const max = SCHEDULER_POLICY.maxIntervalDays;
    expect(gapAfter(card({ interval: 300 }), "good")).toBe(max);
    expect(gapAfter(card({ interval: 300 }), "easy")).toBe(max);
    expect(gapAfter(card({ interval: max }), "hard")).toBe(max);
    // A legacy gap above the cap comes back inside it on the next rating.
    expect(gapAfter(card({ interval: 900 }), "good")).toBe(max);
  });

  it("sets the due date exactly one gap after the review", () => {
    const next = scheduleReview(card({ interval: 10 }), "good", NOW);
    expect(new Date(next.dueAt).getTime() - new Date(NOW).getTime()).toBe(20 * DAY);
  });

  it("slows growth by lapses before this review, not the one it adds", () => {
    expect(growthFor(0)).toBe(2);
    expect(growthFor(1)).toBeCloseTo(1.85);
    expect(growthFor(100)).toBe(1.3);
    const missed = scheduleReview(card({ interval: 40 }), "again", NOW);
    expect(missed.lapses).toBe(1);
    expect(missed.interval).toBe(10);
    // Relearning climbs back at the slower 1.85 rate.
    expect(gapAfter(missed, "good")).toBe(19);
  });

  it("returns the same result for the same input", () => {
    const state = card({ interval: 37, lapses: 2 });
    for (const rating of ["again", "hard", "good", "easy"] as const) {
      expect(scheduleReview(state, rating, NOW)).toEqual(scheduleReview(state, rating, NOW));
    }
  });

  it("orders the ratings: again < hard < good < easy", () => {
    for (const interval of [0, 1, 2, 5, 30, 200]) {
      const state = card({ interval });
      const [again, hard, good, easy] = (["again", "hard", "good", "easy"] as const).map((rating) => gapAfter(state, rating));
      expect(again).toBeLessThanOrEqual(hard!);
      expect(hard).toBeLessThanOrEqual(good!);
      expect(good).toBeLessThanOrEqual(easy!);
    }
  });
});
