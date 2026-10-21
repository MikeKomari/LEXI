import { z } from "zod";
import { fail, issue, ok, type DomainIssue, type DomainResult } from "./errors";
import {
  captureItemSchema,
  conceptSchema,
  exampleSchema,
  languageEntrySchema,
  legacyFieldSetSchema,
  listMembershipSchema,
  listSchema,
  relationshipSchema,
  reviewLogEntrySchema,
  reviewStateSchema,
  validate,
  type CaptureItem,
  type Concept,
  type Example,
  type LanguageEntry,
  type LegacyFieldSet,
  type List,
  type ListMembership,
  type Relationship,
  type ReviewLogEntry,
  type ReviewState,
  type SchemaLike,
} from "./entities";
import { isIsoTimestamp, type IsoTimestamp } from "./ids";
import { validateRelationship, type RelationshipDraft } from "./relationships";

export const BACKUP_FORMAT = "lexi-backup";
export const SCHEMA_VERSION = 1;

export type Backup = {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  exportedAt: IsoTimestamp;
  applicationVersion: string;
  concepts: Concept[];
  languageEntries: LanguageEntry[];
  examples: Example[];
  relationships: Relationship[];
  reviewStates: ReviewState[];
  captureItems: CaptureItem[];
  lists: List[];
  listMemberships: ListMembership[];
  legacyFieldSets: LegacyFieldSet[];
  /**
   * Every rating ever given. Added after version 1 shipped, so a file without
   * it still reads as version 1 and restores with an empty history.
   */
  reviewLog: ReviewLogEntry[];
};

export type BackupInput = Omit<Backup, "format" | "schemaVersion" | "reviewLog"> &
  Partial<Pick<Backup, "format" | "schemaVersion" | "reviewLog">>;

const envelopeSchema = z.object({
  format: z.string(),
  schemaVersion: z.number().int(),
  exportedAt: z.string().refine(isIsoTimestamp, { message: "Expected an ISO 8601 timestamp" }),
  applicationVersion: z.string().min(1, { message: "Required" }),
});

export function createBackup(input: BackupInput): Backup {
  return {
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: input.exportedAt,
    applicationVersion: input.applicationVersion,
    concepts: [...input.concepts],
    languageEntries: [...input.languageEntries],
    examples: [...input.examples],
    relationships: [...input.relationships],
    reviewStates: [...input.reviewStates],
    captureItems: [...input.captureItems],
    lists: [...input.lists],
    listMemberships: [...input.listMemberships],
    legacyFieldSets: [...input.legacyFieldSets],
    reviewLog: [...(input.reviewLog ?? [])],
  };
}

function duplicates(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      repeated.add(id);
    }
    seen.add(id);
  }
  return [...repeated].sort();
}

function missingReferences(
  values: readonly string[],
  known: ReadonlySet<string>,
  collection: string,
  field: string,
): DomainIssue[] {
  const issues: DomainIssue[] = [];
  for (const value of values) {
    if (!known.has(value)) {
      issues.push(
        issue("LEXI-REF-001", `${collection}.${field}`, `Unknown reference "${value}".`),
      );
    }
  }
  return issues;
}

export function parseBackup(raw: unknown): DomainResult<Backup> {
  const envelope = validate(envelopeSchema, raw, "LEXI-JSON-001", "backup");
  if (!envelope.ok) {
    return envelope;
  }

  if (envelope.value.format !== BACKUP_FORMAT) {
    return fail([
      issue(
        "LEXI-JSON-001",
        "backup.format",
        `Expected format "${BACKUP_FORMAT}", received "${envelope.value.format}".`,
      ),
    ]);
  }

  if (envelope.value.schemaVersion !== SCHEMA_VERSION) {
    return fail([
      issue(
        "LEXI-JSON-002",
        "backup.schemaVersion",
        `Unsupported schema version ${envelope.value.schemaVersion}. This build reads version ${SCHEMA_VERSION}.`,
      ),
    ]);
  }

  const source = raw as Record<string, unknown>;
  const collections: readonly (readonly [string, SchemaLike<unknown>])[] = [
    ["concepts", conceptSchema],
    ["languageEntries", languageEntrySchema],
    ["examples", exampleSchema],
    ["relationships", relationshipSchema],
    ["reviewStates", reviewStateSchema],
    ["captureItems", captureItemSchema],
    ["lists", listSchema],
    ["listMemberships", listMembershipSchema],
    ["legacyFieldSets", legacyFieldSetSchema],
    ["reviewLog", reviewLogEntrySchema],
  ];

  const parsed: Record<string, unknown[]> = {};
  const issues: DomainIssue[] = [];

  for (const [name, schema] of collections) {
    const value = source[name] ?? [];
    if (!Array.isArray(value)) {
      issues.push(issue("LEXI-JSON-001", `backup.${name}`, "Expected an array."));
      continue;
    }
    const results = value.map((item, index) =>
      validate(schema, item, "LEXI-JSON-001", `backup.${name}.${index}`),
    );
    for (const result of results) {
      if (!result.ok) {
        issues.push(...result.issues);
      }
    }
    parsed[name] = results.flatMap((result) => (result.ok ? [result.value] : []));
  }

  if (issues.length > 0) {
    return fail(issues);
  }

  const concepts = parsed.concepts as Concept[];
  const languageEntries = parsed.languageEntries as LanguageEntry[];
  const examples = parsed.examples as Example[];
  const relationships = parsed.relationships as Relationship[];
  const reviewStates = parsed.reviewStates as ReviewState[];
  const captureItems = parsed.captureItems as CaptureItem[];
  const lists = parsed.lists as List[];
  const listMemberships = parsed.listMemberships as ListMembership[];
  const legacyFieldSets = parsed.legacyFieldSets as LegacyFieldSet[];
  const reviewLog = parsed.reviewLog as ReviewLogEntry[];

  const conceptIds = new Set(concepts.map((entry) => entry.id));
  const entryIds = new Set(languageEntries.map((entry) => entry.id));
  const listIds = new Set(lists.map((entry) => entry.id));
  const integrity: DomainIssue[] = [];

  for (const [name, items] of Object.entries({
    concepts,
    languageEntries,
    examples,
    relationships,
    lists,
    captureItems,
    reviewLog,
  })) {
    const repeated = duplicates((items as readonly { id: string }[]).map((item) => item.id));
    for (const id of repeated) {
      integrity.push(issue("LEXI-JSON-001", `backup.${name}`, `Duplicate identifier "${id}".`));
    }
  }

  const repeatedEntries = duplicates(reviewStates.map((state) => state.languageEntryId));
  for (const id of repeatedEntries) {
    integrity.push(
      issue("LEXI-JSON-001", "backup.reviewStates", `Duplicate review state for "${id}".`),
    );
  }

  integrity.push(
    ...missingReferences(
      languageEntries.map((entry) => entry.conceptId),
      conceptIds,
      "backup.languageEntries",
      "conceptId",
    ),
    ...missingReferences(
      examples.map((example) => example.languageEntryId),
      entryIds,
      "backup.examples",
      "languageEntryId",
    ),
    ...missingReferences(
      reviewStates.map((state) => state.languageEntryId),
      entryIds,
      "backup.reviewStates",
      "languageEntryId",
    ),
    ...missingReferences(
      listMemberships.map((membership) => membership.listId),
      listIds,
      "backup.listMemberships",
      "listId",
    ),
  );

  for (const membership of listMemberships) {
    const known = membership.targetType === "concept" ? conceptIds : entryIds;
    if (!known.has(membership.targetId)) {
      integrity.push(
        issue(
          "LEXI-REF-001",
          "backup.listMemberships.targetId",
          `Unknown ${membership.targetType} "${membership.targetId}".`,
        ),
      );
    }
  }

  for (const relationship of relationships) {
    const draft: RelationshipDraft = {
      id: relationship.id,
      sourceConceptId: relationship.sourceConceptId,
      targetConceptId: relationship.targetConceptId,
      type: relationship.type,
      direction: relationship.direction,
      note: relationship.note,
      createdAt: relationship.createdAt,
      updatedAt: relationship.updatedAt,
      ...(relationship.archivedAt ? { archivedAt: relationship.archivedAt } : {}),
    };
    const result = validateRelationship(draft, conceptIds);
    if (!result.ok) {
      integrity.push(...result.issues);
    }
  }

  if (integrity.length > 0) {
    return fail(integrity);
  }

  return ok(
    createBackup({
      exportedAt: envelope.value.exportedAt,
      applicationVersion: envelope.value.applicationVersion,
      concepts,
      languageEntries,
      examples,
      relationships,
      reviewStates,
      captureItems,
      lists,
      listMemberships,
      legacyFieldSets,
      reviewLog,
    }),
  );
}

export function emptyBackup(exportedAt: IsoTimestamp, applicationVersion: string): Backup {
  return createBackup({
    exportedAt,
    applicationVersion,
    concepts: [],
    languageEntries: [],
    examples: [],
    relationships: [],
    reviewStates: [],
    captureItems: [],
    lists: [],
    listMemberships: [],
    legacyFieldSets: [],
  });
}
