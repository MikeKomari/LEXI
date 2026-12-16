import { describe, expect, it } from "vitest";
import { CATCH_UP_DUE, isCatchingUp, newCardsAllowed, recallRate, RECALL_MIN_REVIEWS } from "@/domain/review";

describe("catch-up mode", () => {
  it("pauses new cards once the due reviews reach the threshold", () => {
    expect(isCatchingUp(CATCH_UP_DUE - 1)).toBe(false);
    expect(isCatchingUp(CATCH_UP_DUE)).toBe(true);
    expect(newCardsAllowed(CATCH_UP_DUE - 1, 20)).toBe(20);
    expect(newCardsAllowed(CATCH_UP_DUE, 20)).toBe(0);
  });

  it("lets a session add new cards anyway", () => {
    expect(newCardsAllowed(250, 20, true)).toBe(20);
  });

  it("never allows a negative number", () => {
    expect(newCardsAllowed(0, -3)).toBe(0);
  });
});

describe("recall rate on known cards", () => {
  const day = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString();
  const SINCE = day(30);
  const UNTIL = day(60);

  /** One entry first reviewed on day 0, then reviewed `ratings` times inside the window. */
  function known(id: string, ratings: readonly string[]) {
    return [
      { languageEntryId: id, rating: "good", reviewedAt: day(0) },
      ...ratings.map((rating, index) => ({ languageEntryId: id, rating, reviewedAt: day(31 + (index % 20)) })),
    ];
  }

  it("counts only reviews in the window of cards first reviewed 21 days or more earlier", () => {
    const log = [
      ...known("ent_old", ["good", "again", "good"]),
      // First seen on day 25: its day-40 review is only 15 days later, so it does not count.
      { languageEntryId: "ent_new", rating: "good", reviewedAt: day(25) },
      { languageEntryId: "ent_new", rating: "again", reviewedAt: day(40) },
      // Before the window.
      { languageEntryId: "ent_old", rating: "again", reviewedAt: day(29) },
    ];
    const result = recallRate(log, SINCE, UNTIL);
    expect(result).toMatchObject({ reviews: 3, recalled: 2 });
    // Too few reviews to show a rate.
    expect(result.rate).toBeNull();
  });

  it("gives the share not rated again once there are enough reviews", () => {
    const ratings = Array.from({ length: RECALL_MIN_REVIEWS }, (_, index) => (index % 10 === 0 ? "again" : "good"));
    const result = recallRate(known("ent_a", ratings), SINCE, UNTIL);
    expect(result.reviews).toBe(RECALL_MIN_REVIEWS);
    expect(result.rate).toBeCloseTo(0.9);
  });

  it("is empty for an empty log", () => {
    expect(recallRate([], SINCE, UNTIL)).toEqual({ reviews: 0, recalled: 0, rate: null });
  });
});
