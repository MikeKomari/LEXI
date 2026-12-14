import { z } from "zod";
import { fail, issuesFrom, ok, type DomainResult, type ErrorCode } from "./errors";
import { isIsoTimestamp } from "./ids";
import { isLanguageCode, type LanguageCode } from "./language";
import { isRelationshipType, type RelationshipType } from "./relationships";

const isoTimestamp = z.string().refine(isIsoTimestamp, { message: "Expected an ISO 8601 timestamp" });
const requiredText = z.string().min(1, { message: "Required" });
const optionalText = z.string();
const tagList = z.array(z.string().min(1, { message: "Tags cannot be empty" }));

const archiveFields = {
  createdAt: isoTimestamp,
  updatedAt: isoTimestamp,
  archivedAt: isoTimestamp.optional(),
};

export const conceptSchema = z.object({
  id: requiredText,
  label: requiredText,
  notes: optionalText,
  tags: tagList,
  ...archiveFields,
});
export type Concept = z.infer<typeof conceptSchema>;

export const languageEntrySchema = z.object({
  id: requiredText,
  conceptId: requiredText,
  language: z.custom<LanguageCode>(isLanguageCode, { message: "Unsupported language code" }),
  writtenForm: requiredText,
  reading: optionalText,
  meaning: optionalText,
  notes: optionalText,
  ...archiveFields,
});
export type LanguageEntry = z.infer<typeof languageEntrySchema>;

export const exampleSchema = z.object({
  id: requiredText,
  languageEntryId: requiredText,
  text: requiredText,
  /** Chinese examples only: the sentence in pinyin, when enrichment supplied it. Screens generate it otherwise. */
  reading: optionalText.optional(),
  translation: optionalText,
  notes: optionalText,
  position: z.number().int().min(0),
  ...archiveFields,
});
export type Example = z.infer<typeof exampleSchema>;

export const relationshipSchema = z.object({
  id: requiredText,
  sourceConceptId: requiredText,
  targetConceptId: requiredText,
  type: z.custom<RelationshipType>(isRelationshipType, { message: "Unknown relationship type" }),
  direction: z.enum(["symmetric", "forward", "reverse"]),
  note: optionalText,
  ...archiveFields,
});
export type Relationship = z.infer<typeof relationshipSchema>;

export const REVIEW_STATUSES = [
  "new",
  "learning",
  "familiar",
  "review",
  "relearning",
  "mastered",
] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const reviewStateSchema = z.object({
  languageEntryId: requiredText,
  status: z.enum(REVIEW_STATUSES),
  mastery: z.number().min(0).max(100),
  dueAt: isoTimestamp,
  interval: z.number().int().min(0),
  repetitions: z.number().int().min(0),
  lapses: z.number().int().min(0),
  lastReviewedAt: isoTimestamp.nullable(),
});
export type ReviewState = z.infer<typeof reviewStateSchema>;

export const REVIEW_RATINGS = ["again", "hard", "good", "easy"] as const;

/*
 * One row per rating. Review state only holds the latest schedule, so without
 * this log there is no history to chart or to count "reviews today" from.
 */
export const reviewLogEntrySchema = z.object({
  id: requiredText,
  languageEntryId: requiredText,
  language: z.custom<LanguageCode>(isLanguageCode, { message: "Unsupported language code" }),
  rating: z.enum(REVIEW_RATINGS),
  reviewedAt: isoTimestamp,
});
export type ReviewLogEntry = z.infer<typeof reviewLogEntrySchema>;

export const captureStatusSchema = z.enum([
  "captured",
  "selected",
  "enriched",
  "converted",
  "needs_review",
  "archived",
]);
export type CaptureStatus = z.infer<typeof captureStatusSchema>;

export const captureItemSchema = z.object({
  id: requiredText,
  sourceText: requiredText,
  language: z.custom<LanguageCode>(isLanguageCode, { message: "Unsupported language code" }),
  notes: optionalText,
  tags: tagList,
  status: captureStatusSchema,
  batchId: z.string().nullable(),
  /** Lists the word joins once enrichment adds it to the vocabulary (TSD D-035). Absent means none. */
  listIds: z.array(requiredText).optional(),
  ...archiveFields,
});
export type CaptureItem = z.infer<typeof captureItemSchema>;

export const listSchema = z.object({
  id: requiredText,
  name: requiredText,
  description: optionalText,
  ...archiveFields,
});
export type List = z.infer<typeof listSchema>;

export const listMembershipSchema = z.object({
  listId: requiredText,
  targetId: requiredText,
  targetType: z.enum(["concept", "languageEntry"]),
  position: z.number().int().min(0),
});
export type ListMembership = z.infer<typeof listMembershipSchema>;

export const legacyFieldSetSchema = z.object({
  recordId: requiredText,
  source: requiredText,
  fields: z.record(z.string(), z.string()),
});
export type LegacyFieldSet = z.infer<typeof legacyFieldSetSchema>;

type ParseIssue = { path: readonly PropertyKey[]; message: string };

type ParseOutcome<T> =
  | { success: true; data: T }
  | { success: false; error: { issues: readonly ParseIssue[] } };

export type SchemaLike<T> = { safeParse: (value: unknown) => ParseOutcome<T> };

export function validate<T>(
  schema: SchemaLike<T>,
  value: unknown,
  code: ErrorCode,
  path: string,
): DomainResult<T> {
  const parsed = schema.safeParse(value);
  if (parsed.success) {
    return ok(parsed.data);
  }
  return fail(
    issuesFrom(
      code,
      parsed.error.issues.map((entry) => ({
        path: [path, ...entry.path.map(String)].filter(Boolean).join("."),
        message: entry.message,
      })),
    ),
  );
}
