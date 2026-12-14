import { z } from "zod";
import { fail, issue, ok, type DomainIssue, type DomainResult } from "./errors";
import { isLanguageCode, type LanguageCode } from "./language";
import {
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

export const ENRICHMENT_RESPONSE_SHAPE = `{
  "format": "lexi-enrichment",
  "schemaVersion": ${ENRICHMENT_VERSION},
  "results": [
    {
      "captureId": "the id I gave you, unchanged",
      "label": "short shared meaning label, in English",
      "tags": ["string"],
      "entries": [
        {
          "language": "zh",
          "writtenForm": "the word in Chinese",
          "reading": "kōngtiáo",
          "meaning": "English meaning",
          "notes": "usage or register notes"
        },
        {
          "language": "ja",
          "writtenForm": "the Japanese equivalent",
          "reading": "kana reading, for example たんとうする",
          "meaning": "English meaning",
          "notes": "notes"
        },
        {
          "language": "ko",
          "writtenForm": "the Korean equivalent",
          "reading": "Revised Romanisation, for example haegyeol-hada",
          "meaning": "English meaning",
          "notes": "notes"
        }
      ],
      "examples": [
        {
          "language": "zh",
          "text": "a sentence using the word",
          "reading": "the sentence in pinyin with tone marks, for zh only",
          "translation": "its English translation",
          "notes": "optional"
        }
      ],
      "relationships": [
        {
          "type": "related",
          "targetWrittenForm": "another word",
          "targetReading": "optional",
          "targetMeaning": "optional",
          "note": "optional"
        }
      ],
      "uncertain": ["anything you were not sure about"]
    }
  ]
}`;

/*
 * The prompt is plain prose, not JSON. A model reads a described task and a
 * word list more reliably than a serialised payload, and pasting JSON into a
 * chat box is awkward. Only the response is JSON, because that has to parse.
 */
export function buildPromptText(
  items: readonly EnrichmentPromptItem[],
  knownWords: readonly string[] = [],
): string {
  const types = RELATIONSHIP_TYPE_NAMES.join(", ");
  const batchWords = items.map((item) => item.sourceText);
  const knownSection =
    knownWords.length > 0
      ? `\nWORDS I ALREADY HAVE\nLink to these whenever a relationship genuinely applies. Write targetWrittenForm exactly as it appears here.\n${knownWords.join("、")}\n`
      : "";

  const wordList = items
    .map((item, index) => {
      const lines = [`${index + 1}. id: ${item.captureId}`, `   word: ${item.sourceText}`];
      if (item.tags.length > 0) {
        lines.push(`   tags: ${item.tags.join(", ")}`);
      }
      if (item.notes.trim()) {
        lines.push(`   my note: ${item.notes.trim()}`);
      }
      return lines.join("\n");
    })
    .join("\n\n");

  return `You are helping me build a personal vocabulary list for Chinese, Japanese and Korean.

WHAT I NEED
For every word listed at the bottom, give me one entry that covers all three languages. I am learning these languages together, so a Chinese-only answer is not useful to me.

REQUIRED FOR EVERY WORD

1. label
   A short shared meaning label for the concept, in English.

2. entries
   One entry per language. Include zh, ja and ko whenever you can. Each entry needs all five fields:
     language      one of: zh, ja, ko
     writtenForm   the word as it is written in that language
     reading       the pronunciation, written the way that language does it:
                     zh  Hanyu Pinyin with tone marks. Write bèi, never bei4 or bei.
                     ja  kana, for example たんとうする
                     ko  Revised Romanisation, for example haegyeol-hada
     meaning       the meaning in English
     notes         usage, register or nuance worth remembering

3. examples
   At least one sentence for each language you gave an entry for, and no more than five in total. Each example needs:
     language      zh, ja or ko
     text          the sentence, in that language
     reading       zh only: the whole sentence in Hanyu Pinyin with tone marks, words
                   written together, for example Zhège ruǎnjiàn yǒu hěn duō gōngnéng.
                   Leave it out for ja and ko.
     translation   an English translation
     notes         optional

4. relationships
   Typed links from this word to other Chinese words. These build my word map automatically, so give two to five for every word where real ones exist. Use only these types:
     ${types}
   Each relationship needs a type and a targetWrittenForm, written in simplified Chinese. Also give targetReading (pinyin with tone marks) and targetMeaning (English).
   Best targets, in this order:
     a. other words in this batch (${batchWords.join("、")})
     b. words I already have, listed below
     c. common words that a learner would meet alongside this one
   Prefer synonym, antonym, contrast (easily confused words) and compound over the loose "related" type.

5. uncertain
   A list of anything you were not sure about.

RULES
- Only give a Japanese or Korean equivalent when you are confident it is correct. Leaving one out is better than inventing one.
- Do not translate the Chinese word into Japanese by swapping characters. Give the word a Japanese speaker would actually use, with its own kana reading.
- Never invent a meaning. If you do not know, put it in uncertain.
- Leave out any optional field you have nothing to say about. Do not write null for it.
- Keep every id exactly as I wrote it. Do not renumber, shorten or reorder them.
- Do not add words I did not ask for.

${knownSection}
WORDS TO ENRICH (${items.length})

${wordList}

HOW TO REPLY
Reply with one JSON object and nothing else. No commentary before or after it, and no explanation of what you did.

Use exactly this shape:

${ENRICHMENT_RESPONSE_SHAPE}`;
}

// A model writes an explicit null for "nothing to say" far more often than it omits
// the field, and the two mean the same thing to us. Null is therefore read as absent,
// or as empty text where the field is expected to be present. Rejecting it would fail
// a whole batch over a field that carries no information either way.
const modelText = z.preprocess((value) => (value === null ? "" : value), z.string());

const modelOptionalText = z.preprocess(
  (value) => (value === null ? undefined : value),
  z.string().optional(),
);

const modelRequiredText = z.preprocess(
  (value) => (value === null ? "" : value),
  z.string().min(1, { message: "Required" }),
);

const modelOptionalArray = <T extends z.ZodTypeAny>(inner: T) =>
  z.preprocess((value) => (value === null ? undefined : value), z.array(inner).optional());

const entrySchema = z.object({
  language: z.custom<LanguageCode>(isLanguageCode, { message: "Unsupported language code" }),
  writtenForm: modelRequiredText,
  reading: modelText,
  meaning: modelText,
  notes: modelOptionalText,
});

const exampleSchema = z.object({
  language: z.custom<LanguageCode>(isLanguageCode, { message: "Unsupported language code" }),
  text: modelRequiredText,
  reading: modelOptionalText,
  translation: modelOptionalText,
  notes: modelOptionalText,
});

const relationshipSchema = z.object({
  type: z.custom<RelationshipType>(isRelationshipType, { message: "Unknown relationship type" }),
  targetWrittenForm: modelRequiredText,
  targetReading: modelOptionalText,
  targetMeaning: modelOptionalText,
  note: modelOptionalText,
});

const resultSchema = z.object({
  captureId: modelRequiredText,
  label: modelOptionalText,
  tags: modelOptionalArray(z.string()),
  entries: z.array(entrySchema).min(1, { message: "At least one language entry is required" }),
  examples: modelOptionalArray(exampleSchema),
  relationships: modelOptionalArray(relationshipSchema),
  uncertain: modelOptionalArray(z.string()),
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

/** The JSON inside an AI reply, which often wraps it in a ```json fence. */
export function extractJsonText(value: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(value);
  return (fenced?.[1] ?? value).trim();
}

export function formatEnrichmentIssues(issues: readonly DomainIssue[]): string[] {
  return issues.map((entry) => `${entry.code} at ${entry.path}: ${entry.message}`);
}
