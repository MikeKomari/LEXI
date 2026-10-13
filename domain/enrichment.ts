import { z } from "zod";
import { fail, issue, ok, type DomainIssue, type DomainResult } from "./errors";
import type { IsoTimestamp } from "./ids";
import { isLanguageCode, type LanguageCode } from "./language";
import {
  RELATIONSHIP_TYPES,
  RELATIONSHIP_TYPE_NAMES,
  isRelationshipType,
  type RelationshipType,
} from "./relationships";
import { validate } from "./entities";

export const ENRICHMENT_FORMAT = "lexi-enrichment";
export const ENRICHMENT_VERSION = 1;

export type EnrichmentPromptItem = {
  captureId: string;
  sourceText: string;
  language: LanguageCode;
  notes: string;
  tags: string[];
};

export type EnrichmentPromptPayload = {
  format: typeof ENRICHMENT_FORMAT;
  schemaVersion: number;
  applicationVersion: string;
  generatedAt: IsoTimestamp;
  instructions: string[];
  requestedFields: Record<string, string>;
  relationshipTypes: readonly string[];
  responseShape: string;
  items: EnrichmentPromptItem[];
};

export const ENRICHMENT_INSTRUCTIONS: readonly string[] = [
  "Return one result per captureId. Do not invent results for ids that were not supplied.",
  "Every writtenForm must be the word as it is used in that language, with no romanisation mixed in.",
  "reading must use tone marks with diacritics, never tone numbers. Write bei4 as bèi, not bei4.",
  "Give each language entry at least one example sentence, and at most five.",
  "Only claim a Japanese or Korean equivalent when you are confident. Omit the entry when you are not.",
  "List anything you are unsure about in the uncertain array rather than guessing.",
  "Use only the relationship types listed in relationshipTypes. A relationship target is written as its written form, and it does not have to be one of the supplied items.",
];

export const ENRICHMENT_RESPONSE_SHAPE = `{
  "format": "lexi-enrichment",
  "schemaVersion": ${ENRICHMENT_VERSION},
  "results": [
    {
      "captureId": "string, must match a supplied captureId",
      "label": "string, the shared meaning label for the concept",
      "tags": ["string"],
      "entries": [
        { "language": "zh|ja|ko", "writtenForm": "string", "reading": "string", "meaning": "string", "notes": "string" }
      ],
      "examples": [
        { "language": "zh|ja|ko", "text": "string", "translation": "string", "notes": "string" }
      ],
      "relationships": [
        { "type": "one of relationshipTypes", "targetWrittenForm": "string", "targetReading": "string", "targetMeaning": "string", "note": "string" }
      ],
      "uncertain": ["anything you could not verify"]
    }
  ]
}`;

const entrySchema = z.object({
  language: z.custom<LanguageCode>(isLanguageCode, { message: "Unsupported language code" }),
  writtenForm: z.string().min(1, { message: "Required" }),
  reading: z.string(),
  meaning: z.string(),
  notes: z.string().optional(),
});

const exampleSchema = z.object({
  language: z.custom<LanguageCode>(isLanguageCode, { message: "Unsupported language code" }),
  text: z.string().min(1, { message: "Required" }),
  translation: z.string().optional(),
  notes: z.string().optional(),
});

const relationshipSchema = z.object({
  type: z.custom<RelationshipType>(isRelationshipType, { message: "Unknown relationship type" }),
  targetWrittenForm: z.string().min(1, { message: "Required" }),
  targetReading: z.string().optional(),
  targetMeaning: z.string().optional(),
  note: z.string().optional(),
});

const resultSchema = z.object({
  captureId: z.string().min(1, { message: "Required" }),
  label: z.string().optional(),
  tags: z.array(z.string()).optional(),
  entries: z.array(entrySchema).min(1, { message: "At least one language entry is required" }),
  examples: z.array(exampleSchema).optional(),
  relationships: z.array(relationshipSchema).optional(),
  uncertain: z.array(z.string()).optional(),
});

const envelopeSchema = z.object({
  format: z.string(),
  schemaVersion: z.number().int(),
  results: z.array(z.unknown()),
});

export type EnrichmentEntry = z.infer<typeof entrySchema>;
export type EnrichmentExample = z.infer<typeof exampleSchema>;
export type EnrichmentRelationship = z.infer<typeof relationshipSchema>;
export type EnrichmentResult = z.infer<typeof resultSchema>;

export type EnrichmentResponse = {
  format: typeof ENRICHMENT_FORMAT;
  schemaVersion: number;
  results: EnrichmentResult[];
};

export function parseEnrichmentResponse(
  raw: unknown,
  knownCaptureIds: ReadonlySet<string>,
): DomainResult<EnrichmentResponse> {
  const envelope = validate(envelopeSchema, raw, "LEXI-JSON-001", "enrichment");
  if (!envelope.ok) {
    return envelope;
  }

  if (envelope.value.format !== ENRICHMENT_FORMAT) {
    return fail([
      issue(
        "LEXI-JSON-001",
        "enrichment.format",
        `Expected format "${ENRICHMENT_FORMAT}", received "${envelope.value.format}".`,
      ),
    ]);
  }

  if (envelope.value.schemaVersion !== ENRICHMENT_VERSION) {
    return fail([
      issue(
        "LEXI-JSON-002",
        "enrichment.schemaVersion",
        `Unsupported schema version ${envelope.value.schemaVersion}. This build reads version ${ENRICHMENT_VERSION}.`,
      ),
    ]);
  }

  if (envelope.value.results.length === 0) {
    return fail([issue("LEXI-JSON-001", "enrichment.results", "The response contains no results.")]);
  }

  const source = raw as Record<string, unknown>;
  const rawResults = Array.isArray(source.results) ? source.results : [];
  const issues: DomainIssue[] = [];
  const results: EnrichmentResult[] = [];

  rawResults.forEach((item, index) => {
    const parsed = validate(resultSchema, item, "LEXI-JSON-001", `enrichment.results.${index}`);
    if (!parsed.ok) {
      issues.push(...parsed.issues);
      return;
    }
    results.push(parsed.value);
  });

  if (issues.length > 0) {
    return fail(issues);
  }

  const seen = new Set<string>();
  for (const result of results) {
    if (seen.has(result.captureId)) {
      issues.push(
        issue(
          "LEXI-JSON-001",
          `enrichment.results.${result.captureId}`,
          `Duplicate captureId "${result.captureId}".`,
        ),
      );
    }
    seen.add(result.captureId);

    if (!knownCaptureIds.has(result.captureId)) {
      issues.push(
        issue(
          "LEXI-REF-001",
          `enrichment.results.${result.captureId}`,
          `Unknown captureId "${result.captureId}". It is not in the supplied batch.`,
        ),
      );
    }

    const languages = result.entries.map((entry) => entry.language);
    if (new Set(languages).size !== languages.length) {
      issues.push(
        issue(
          "LEXI-JSON-001",
          `enrichment.results.${result.captureId}.entries`,
          "Two entries share a language. Use one entry per language.",
        ),
      );
    }

    for (const example of result.examples ?? []) {
      if (!languages.includes(example.language)) {
        issues.push(
          issue(
            "LEXI-REF-001",
            `enrichment.results.${result.captureId}.examples`,
            `An example is written in "${example.language}", but there is no ${example.language} entry to attach it to.`,
          ),
        );
      }
    }
  }

  if (issues.length > 0) {
    return fail(issues);
  }

  return ok({
    format: ENRICHMENT_FORMAT,
    schemaVersion: ENRICHMENT_VERSION,
    results,
  });
}

export function buildEnrichmentPayload(input: {
  applicationVersion: string;
  generatedAt: IsoTimestamp;
  items: readonly EnrichmentPromptItem[];
}): EnrichmentPromptPayload {
  return {
    format: ENRICHMENT_FORMAT,
    schemaVersion: ENRICHMENT_VERSION,
    applicationVersion: input.applicationVersion,
    generatedAt: input.generatedAt,
    instructions: [...ENRICHMENT_INSTRUCTIONS],
    requestedFields: {
      zh: "writtenForm, reading, meaning, notes, examples",
      ja: "writtenForm, reading, meaning, notes, examples",
      ko: "writtenForm, reading, meaning, notes, examples",
    },
    relationshipTypes: [...RELATIONSHIP_TYPE_NAMES],
    responseShape: ENRICHMENT_RESPONSE_SHAPE,
    items: [...input.items],
  };
}

export function relationshipLabel(type: RelationshipType): string {
  return RELATIONSHIP_TYPES[type].label;
}

export function unserialisableCaptureIds(results: readonly EnrichmentResult[]): string[] {
  return results.filter((result) => result.entries.length === 0).map((result) => result.captureId);
}

export function formatEnrichmentIssues(issues: readonly DomainIssue[]): string[] {
  return issues.map((entry) => `${entry.code} at ${entry.path}: ${entry.message}`);
}
