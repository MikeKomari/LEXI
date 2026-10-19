export type EntityId = string;

export type IsoTimestamp = string;

export const ID_PREFIX = {
  concept: "cpt",
  languageEntry: "ent",
  example: "exm",
  relationship: "rel",
  captureItem: "cap",
  list: "lst",
  reviewLog: "rvl",
} as const;

export type IdKind = keyof typeof ID_PREFIX;

type RandomSource = () => string;

const defaultRandom: RandomSource = () => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  throw new Error("No UUID source available. Pass one explicitly when calling createId.");
};

export function createId(kind: IdKind, random: RandomSource = defaultRandom): EntityId {
  return `${ID_PREFIX[kind]}_${random()}`;
}

const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

export function isIsoTimestamp(value: unknown): value is IsoTimestamp {
  return typeof value === "string" && ISO_8601.test(value) && !Number.isNaN(Date.parse(value));
}

export function nowIso(clock: () => Date = () => new Date()): IsoTimestamp {
  return clock().toISOString();
}

export function isEntityId(value: unknown): value is EntityId {
  return typeof value === "string" && /^[a-z]{3}_/.test(value);
}
