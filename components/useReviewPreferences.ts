"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_REVIEW_PREFERENCES,
  loadReviewPreferences,
  subscribeReviewPreferences,
  type ReviewPreferences,
} from "@/lib/review-preferences";

/** Review settings for this device. The server render sees the defaults. */
export function useReviewPreferences(): ReviewPreferences {
  return useSyncExternalStore(subscribeReviewPreferences, loadReviewPreferences, () => DEFAULT_REVIEW_PREFERENCES);
}
