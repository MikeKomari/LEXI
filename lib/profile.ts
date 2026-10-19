/*
 * The local profile: a name and what the person does, used only to make the
 * app friendlier. It lives in localStorage, never in IndexedDB, so it is not
 * part of a vocabulary backup. When storage is blocked (some private modes)
 * the profile is kept in memory and lasts for the visit.
 */

export type Profile = {
  name: string;
  role: string;
};

export const PROFILE_STORAGE_KEY = "lexi-profile";
export const NAME_MAX_LENGTH = 40;
export const ROLE_MAX_LENGTH = 60;

export type LanguageCode = "zh" | "ja" | "ko";

export const LANGUAGES: readonly { code: LanguageCode; label: string; nativeLabel: string }[] = [
  { code: "zh", label: "Chinese", nativeLabel: "中文" },
  { code: "ja", label: "Japanese", nativeLabel: "日本語" },
  { code: "ko", label: "Korean", nativeLabel: "한국어" },
];

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

export function normalizeProfile(profile: Profile): Profile {
  return { name: clean(profile.name, NAME_MAX_LENGTH), role: clean(profile.role, ROLE_MAX_LENGTH) };
}

/** Reads a stored profile. Anything that is not an object with a string name is ignored. */
export function parseProfile(raw: string | null): Profile | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null || typeof (value as Profile).name !== "string") return null;
    return normalizeProfile(value as Profile);
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
let memoryProfile: Profile | null = null;
// useSyncExternalStore needs the same object back while nothing has changed.
let cachedRaw: string | null = null;
let cachedProfile: Profile | null = null;

/** The stored text, or undefined when storage cannot be used at all. */
function readRaw(): string | null | undefined {
  try {
    return window.localStorage.getItem(PROFILE_STORAGE_KEY);
  } catch {
    return undefined;
  }
}

/** The saved profile, or null before the welcome has been answered. */
export function loadProfile(): Profile | null {
  const raw = readRaw();
  if (raw === undefined) return memoryProfile;
  if (raw === null) return null;
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedProfile = parseProfile(raw);
  }
  return cachedProfile;
}

export function saveProfile(profile: Profile): Profile {
  const next = normalizeProfile(profile);
  memoryProfile = next;
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Blocked storage: the in-memory copy keeps the name for this visit.
  }
  listeners.forEach((listener) => listener());
  return next;
}

/** Calls `listener` when the profile changes here or in another tab. */
export function subscribeProfile(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === PROFILE_STORAGE_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function initialsOf(displayName: string): string {
  return displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
