/*
 * Ready-made word packs shipped with LEXI, such as one HSK 3.0 level (TSD
 * D-037). A pack is bundled data, not a lookup service: the app loads a file
 * it ships with, and nothing leaves the device. Packs are still validated
 * before use, like any other import.
 */
import { z } from "zod";
import { issue, ok, fail, type DomainResult } from "./errors";
import type { EntityId } from "./ids";
import type { Concept, LanguageEntry } from "./entities";

export const WORD_PACK_FORMAT = "lexi-word-pack";
export const WORD_PACK_VERSION = 1;

/** Tags the bundled packs give their words: `hsk3-1` … `hsk3-6` and `hsk3-7-9` (TSD D-036). */
const PACK_TAG = /^hsk3-[1-9](-[1-9])?$/;

/** Whether a word came from, or was matched by, a bundled word pack. */
export function isPackWord(tags: readonly string[]): boolean {
  return tags.some((tag) => PACK_TAG.test(tag));
}

const text = z.string().trim().min(1);

export const packWordSchema = z.object({
  /** Written form, simplified Chinese. */
  w: text,
  /** Pinyin with tone marks; two readings are joined with " / ". */
  r: text,
  /** English meaning. */
  m: text,
  /** Short English label for the concept. */
  l: text,
  /** Optional note, such as the measure word. */
  n: z.string().optional(),
});
export type PackWord = z.infer<typeof packWordSchema>;

export const wordPackSchema = z.object({
  format: z.literal(WORD_PACK_FORMAT),
  schemaVersion: z.literal(WORD_PACK_VERSION),
  id: text,
  name: text,
  tag: text,
  standard: text,
  level: text,
  source: z.object({ name: text, url: text, license: text }),
  /** Most frequent first: the order new cards are introduced in. */
  words: z.array(packWordSchema).min(1),
});
export type WordPack = z.infer<typeof wordPackSchema>;

export const wordPackIndexSchema = z.object({
  format: z.literal("lexi-word-pack-index"),
  schemaVersion: z.literal(WORD_PACK_VERSION),
  packs: z.array(
    z.object({ id: text, name: text, tag: text, level: text, file: text, wordCount: z.number().int().positive() }),
  ),
});
export type WordPackIndex = z.infer<typeof wordPackIndexSchema>;
export type WordPackSummary = WordPackIndex["packs"][number];

export function parseWordPack(raw: unknown): DomainResult<WordPack> {
  const parsed = wordPackSchema.safeParse(raw);
  if (!parsed.success) {
    return fail([issue("LEXI-JSON-001", "wordPack", `This word pack is damaged or from a newer LEXI: ${parsed.error.issues[0]?.message ?? "invalid"}.`)]);
  }
  const seen = new Set<string>();
  for (const word of parsed.data.words) {
    if (seen.has(word.w)) return fail([issue("LEXI-JSON-001", `wordPack.words.${word.w}`, `The word ${word.w} appears twice in the pack.`)]);
    seen.add(word.w);
  }
  return ok(parsed.data);
}

export function parseWordPackIndex(raw: unknown): DomainResult<WordPackIndex> {
  const parsed = wordPackIndexSchema.safeParse(raw);
  if (!parsed.success) return fail([issue("LEXI-JSON-001", "wordPackIndex", "The list of word packs is damaged.")]);
  return ok(parsed.data);
}

/** What installing a pack will do, worked out before anything is written. */
export type PackPlan = {
  /** Pack words with no live Chinese entry yet: they become new words. */
  create: PackWord[];
  /** Pack words already in the vocabulary, by the concept that holds them, in pack order. */
  reuse: { word: PackWord; conceptId: EntityId }[];
};

/**
 * Splits a pack into new words and words you already have. A word counts as
 * yours when a live concept has a live Chinese entry with the same written
 * form; an archived word does not block the pack.
 */
export function planPackInstall(
  pack: WordPack,
  concepts: readonly Concept[],
  entries: readonly LanguageEntry[],
): PackPlan {
  const live = new Set(concepts.filter((concept) => concept.archivedAt === undefined).map((concept) => concept.id));
  const byForm = new Map<string, EntityId>();
  for (const entry of entries) {
    if (entry.language !== "zh" || entry.archivedAt !== undefined || !live.has(entry.conceptId)) continue;
    const form = entry.writtenForm.normalize("NFC").trim();
    if (!byForm.has(form)) byForm.set(form, entry.conceptId);
  }

  const plan: PackPlan = { create: [], reuse: [] };
  for (const word of pack.words) {
    const conceptId = byForm.get(word.w.normalize("NFC"));
    if (conceptId) plan.reuse.push({ word, conceptId });
    else plan.create.push(word);
  }
  return plan;
}
