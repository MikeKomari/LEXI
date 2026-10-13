/*
 * Placeholder data for the Dashboard only.
 * The Inbox reads real records through the IndexedDB repositories; the figures
 * below are still invented and are replaced once the scheduler (LEXI-021) and
 * the vocabulary screens (LEXI-016 onward) produce real ones.
 */

import type { LanguageCode } from "./profile";

export type ReviewPoint = {
  day: string;
  counts: Record<LanguageCode, number>;
};

export type LanguageCoverage = {
  language: LanguageCode;
  enriched: number;
  inReview: number;
};

export type ReviewDebt = {
  language: LanguageCode;
  duePercent: number;
};

export type VocabularyList = {
  id: string;
  name: string;
  description: string;
  entryCount: number;
  date: string;
  tint: "tint-warm-a" | "tint-cool" | "tint-warm-b" | "tint-violet";
};

function counts(zh: number, ja: number, ko: number): Record<LanguageCode, number> {
  return { zh, ja, ko };
}

export const REVIEW_ACTIVITY: readonly ReviewPoint[] = [
  { day: "Mon", counts: counts(18, 9, 4) },
  { day: "Tue", counts: counts(26, 14, 7) },
  { day: "Wed", counts: counts(21, 19, 11) },
  { day: "Thu", counts: counts(34, 22, 13) },
  { day: "Fri", counts: counts(29, 27, 18) },
  { day: "Sat", counts: counts(41, 31, 24) },
  { day: "Sun", counts: counts(37, 36, 29) },
];

export const REVIEW_DELTA_PERCENT = 24;
export const DUE_TODAY = 23;

export const COVERAGE: readonly LanguageCoverage[] = [
  { language: "zh", enriched: 82, inReview: 61 },
  { language: "ja", enriched: 54, inReview: 33 },
  { language: "ko", enriched: 27, inReview: 12 },
];

export const REVIEW_DEBT: readonly ReviewDebt[] = [
  { language: "zh", duePercent: 57 },
  { language: "ja", duePercent: 42 },
  { language: "ko", duePercent: 84 },
];

export const LISTS: readonly VocabularyList[] = [
  {
    id: "list-hsk4",
    name: "HSK 4 nouns",
    description: "Nouns from the current textbook unit",
    entryCount: 64,
    date: "22 Nov",
    tint: "tint-warm-a",
  },
  {
    id: "list-family",
    name: "Family and kinship",
    description: "Shared concepts with Japanese and Korean entries",
    entryCount: 38,
    date: "12 Nov",
    tint: "tint-cool",
  },
  {
    id: "list-verbs",
    name: "Everyday verbs",
    description: "Verbs that already have example sentences",
    entryCount: 51,
    date: "30 Nov",
    tint: "tint-warm-b",
  },
];
