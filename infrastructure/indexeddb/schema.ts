/*
 * Version 2 adds `reviewLog`. Upgrades only ever create missing stores, so a
 * version 1 database keeps every record it already had.
 */
export const DATABASE_VERSION = 2;

export type StoreName =
  | "concepts"
  | "languageEntries"
  | "examples"
  | "relationships"
  | "captureItems"
  | "lists"
  | "reviewStates"
  | "listMemberships"
  | "legacyFieldSets"
  | "reviewLog";

export type StoreDefinition = {
  name: StoreName;
  keyPath: string | string[];
  indexes?: readonly { name: string; keyPath: string }[];
};

export const STORE_DEFINITIONS: readonly StoreDefinition[] = [
  { name: "concepts", keyPath: "id", indexes: [{ name: "byLabel", keyPath: "label" }] },
  {
    name: "languageEntries",
    keyPath: "id",
    indexes: [
      { name: "byConcept", keyPath: "conceptId" },
      { name: "byLanguage", keyPath: "language" },
    ],
  },
  { name: "examples", keyPath: "id", indexes: [{ name: "byEntry", keyPath: "languageEntryId" }] },
  {
    name: "relationships",
    keyPath: "id",
    indexes: [
      { name: "bySource", keyPath: "sourceConceptId" },
      { name: "byTarget", keyPath: "targetConceptId" },
    ],
  },
  { name: "captureItems", keyPath: "id", indexes: [{ name: "byStatus", keyPath: "status" }] },
  { name: "lists", keyPath: "id" },
  { name: "reviewStates", keyPath: "languageEntryId" },
  {
    name: "listMemberships",
    keyPath: ["listId", "targetId"],
    indexes: [{ name: "byList", keyPath: "listId" }],
  },
  { name: "legacyFieldSets", keyPath: "recordId" },
  { name: "reviewLog", keyPath: "id", indexes: [{ name: "byReviewedAt", keyPath: "reviewedAt" }] },
];

export const STORE_NAMES: readonly StoreName[] = STORE_DEFINITIONS.map(
  (definition) => definition.name,
);
