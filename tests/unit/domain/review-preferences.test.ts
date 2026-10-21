import { describe, expect, it } from "vitest";
import {
  DEFAULT_REVIEW_PREFERENCES,
  NEW_PER_DAY_MAX,
  normalizeReviewPreferences,
  parseReviewPreferences,
} from "@/lib/review-preferences";

describe("review preferences", () => {
  it("falls back to the defaults for missing or broken values", () => {
    expect(parseReviewPreferences(null)).toEqual(DEFAULT_REVIEW_PREFERENCES);
    expect(parseReviewPreferences("{oops")).toEqual(DEFAULT_REVIEW_PREFERENCES);
    expect(normalizeReviewPreferences({ direction: "sideways", newPerDay: "ten" })).toEqual(DEFAULT_REVIEW_PREFERENCES);
  });

  it("keeps the daily cap a whole number within range", () => {
    expect(normalizeReviewPreferences({ newPerDay: -3 }).newPerDay).toBe(0);
    expect(normalizeReviewPreferences({ newPerDay: 12.6 }).newPerDay).toBe(13);
    expect(normalizeReviewPreferences({ newPerDay: 99999 }).newPerDay).toBe(NEW_PER_DAY_MAX);
  });

  it("keeps valid choices", () => {
    expect(normalizeReviewPreferences({ direction: "context", speakOnReveal: true, newPerDay: 5 })).toEqual({
      direction: "context",
      speakOnReveal: true,
      newPerDay: 5,
    });
  });
});
