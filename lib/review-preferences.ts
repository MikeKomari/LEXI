/*
 * How review sessions run on this device: how many brand-new cards a day may
 * bring in, and which way round cards are asked. Like the profile it lives in
 * localStorage, not in IndexedDB, so it is a device setting rather than
 * vocabulary and is not part of a backup.
 */

/**
 * - `recognise`: see the word, recall its reading and meaning.
 * - `recall`: see the meaning and the word in your other languages, recall this one.
 * - `context`: see an example sentence with the word blanked out, recall the word.
 */
export const CARD_DIRECTIONS = ["recognise", "recall", "context"] as const;
export type CardDirection = (typeof CARD_DIRECTIONS)[number];

export type ReviewPreferences = {
  /** Brand-new cards a day may bring into rotation. 0 means none; there is always a cap. */
  newPerDay: number;
  direction: CardDirection;
  /** Say the word aloud when the answer is shown. */
  speakOnReveal: boolean;
};

export const REVIEW_PREFERENCES_KEY = "lexi-review-preferences";
export const NEW_PER_DAY_MAX = 500;

export const DEFAULT_REVIEW_PREFERENCES: ReviewPreferences = {
  newPerDay: 20,
  direction: "recognise",
  speakOnReveal: false,
};

export function normalizeReviewPreferences(value: unknown): ReviewPreferences {
  const source = (typeof value === "object" && value !== null ? value : {}) as Partial<ReviewPreferences>;
  const newPerDay =
    typeof source.newPerDay === "number" && Number.isFinite(source.newPerDay)
      ? Math.min(NEW_PER_DAY_MAX, Math.max(0, Math.round(source.newPerDay)))
      : DEFAULT_REVIEW_PREFERENCES.newPerDay;
  const direction = CARD_DIRECTIONS.includes(source.direction as CardDirection)
    ? (source.direction as CardDirection)
    : DEFAULT_REVIEW_PREFERENCES.direction;
  const speakOnReveal =
    typeof source.speakOnReveal === "boolean" ? source.speakOnReveal : DEFAULT_REVIEW_PREFERENCES.speakOnReveal;
  return { newPerDay, direction, speakOnReveal };
}

export function parseReviewPreferences(raw: string | null): ReviewPreferences {
  if (raw === null) return DEFAULT_REVIEW_PREFERENCES;
  try {
    return normalizeReviewPreferences(JSON.parse(raw));
  } catch {
    return DEFAULT_REVIEW_PREFERENCES;
  }
}

const listeners = new Set<() => void>();
let memory: ReviewPreferences = DEFAULT_REVIEW_PREFERENCES;
// useSyncExternalStore needs the same object back while nothing has changed.
let cachedRaw: string | null | undefined;
let cached: ReviewPreferences = DEFAULT_REVIEW_PREFERENCES;

export function loadReviewPreferences(): ReviewPreferences {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(REVIEW_PREFERENCES_KEY);
  } catch {
    return memory;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parseReviewPreferences(raw);
  }
  return cached;
}

export function saveReviewPreferences(patch: Partial<ReviewPreferences>): ReviewPreferences {
  const next = normalizeReviewPreferences({ ...loadReviewPreferences(), ...patch });
  memory = next;
  try {
    window.localStorage.setItem(REVIEW_PREFERENCES_KEY, JSON.stringify(next));
  } catch {
    // Blocked storage: the in-memory copy lasts for this visit.
  }
  listeners.forEach((listener) => listener());
  return next;
}

export function subscribeReviewPreferences(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === REVIEW_PREFERENCES_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
