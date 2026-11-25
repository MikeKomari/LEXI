import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseWordPack, parseWordPackIndex, planPackInstall, type WordPack } from "@/domain/word-pack";
import type { Concept, LanguageEntry } from "@/domain/entities";

const AT = "2026-11-25T09:00:00.000Z";
const PACK_DIR = join(process.cwd(), "public", "packs", "hsk3");

function pack(words: WordPack["words"]): unknown {
  return {
    format: "lexi-word-pack",
    schemaVersion: 1,
    id: "hsk3-1",
    name: "HSK 3.0 Level 1",
    tag: "hsk3-1",
    standard: "HSK 3.0",
    level: "1",
    source: { name: "test", url: "https://example.test", license: "MIT" },
    words,
  };
}

const TEA = { w: "茶", r: "chá", m: "tea", l: "tea" };
const WATER = { w: "水", r: "shuǐ", m: "water", l: "water" };

describe("word pack format", () => {
  it("accepts a well-formed pack", () => {
    expect(parseWordPack(pack([TEA, WATER])).ok).toBe(true);
  });

  it.each([
    ["another format", { ...(pack([TEA]) as object), format: "something-else" }],
    ["a newer version", { ...(pack([TEA]) as object), schemaVersion: 2 }],
    ["no words", pack([])],
    ["a word without a meaning", pack([{ ...TEA, m: " " }])],
    ["a repeated word", pack([TEA, { ...TEA, m: "tea again" }])],
  ])("rejects %s", (_, raw) => {
    expect(parseWordPack(raw).ok).toBe(false);
  });
});

describe("the bundled HSK 3.0 packs", () => {
  const index = parseWordPackIndex(JSON.parse(readFileSync(join(PACK_DIR, "index.json"), "utf8")));

  it("lists seven levels, 1 to 6 and 7–9, named and tagged by the HSK 3.0 convention", () => {
    expect(index.ok).toBe(true);
    if (!index.ok) return;
    expect(index.value.packs.map((entry) => entry.name)).toEqual([
      "HSK 3.0 Level 1",
      "HSK 3.0 Level 2",
      "HSK 3.0 Level 3",
      "HSK 3.0 Level 4",
      "HSK 3.0 Level 5",
      "HSK 3.0 Level 6",
      "HSK 3.0 Level 7–9",
    ]);
    expect(index.value.packs.map((entry) => entry.tag)).toEqual(["hsk3-1", "hsk3-2", "hsk3-3", "hsk3-4", "hsk3-5", "hsk3-6", "hsk3-7-9"]);
  });

  it("parses every pack, with the word count the index states and no word in two levels", () => {
    if (!index.ok) throw new Error("index did not parse");
    const seen = new Set<string>();
    let total = 0;
    for (const entry of index.value.packs) {
      const parsed = parseWordPack(JSON.parse(readFileSync(join(PACK_DIR, entry.file), "utf8")));
      expect(parsed.ok, entry.file).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.value.words).toHaveLength(entry.wordCount);
      expect(parsed.value.tag).toBe(entry.tag);
      for (const word of parsed.value.words) {
        expect(seen.has(word.w), word.w).toBe(false);
        seen.add(word.w);
      }
      total += parsed.value.words.length;
    }
    // Within about 1% of the 11,092 words in GF 0025-2021 (the dataset merges a few entries).
    expect(total).toBeGreaterThan(10_900);
    expect(total).toBeLessThan(11_200);
  });

  it("writes pinyin joined, with tone marks", () => {
    const level4 = parseWordPack(JSON.parse(readFileSync(join(PACK_DIR, "level-4.json"), "utf8")));
    if (!level4.ok) throw new Error("level 4 did not parse");
    expect(level4.value.words.find((word) => word.w === "担心")?.r).toBe("dānxīn");
  });
});

describe("planning an install", () => {
  const parsed = parseWordPack(pack([TEA, WATER]));
  if (!parsed.ok) throw new Error("fixture pack invalid");

  function concept(id: string, archived = false): Concept {
    return { id, label: id, notes: "", tags: [], createdAt: AT, updatedAt: AT, ...(archived ? { archivedAt: AT } : {}) };
  }
  function entry(id: string, conceptId: string, writtenForm: string, extra: Partial<LanguageEntry> = {}): LanguageEntry {
    return { id, conceptId, language: "zh", writtenForm, reading: "", meaning: "", notes: "", createdAt: AT, updatedAt: AT, ...extra };
  }

  it("reuses a live word with the same Chinese form and creates the rest", () => {
    const plan = planPackInstall(parsed.value, [concept("cpt_tea")], [entry("ent_tea", "cpt_tea", "茶")]);
    expect(plan.reuse).toEqual([{ word: TEA, conceptId: "cpt_tea" }]);
    expect(plan.create).toEqual([WATER]);
  });

  it("does not let an archived word, or a Japanese entry with the same characters, block the pack", () => {
    const plan = planPackInstall(
      parsed.value,
      [concept("cpt_old", true), concept("cpt_ja")],
      [entry("ent_old", "cpt_old", "茶"), entry("ent_ja", "cpt_ja", "水", { language: "ja" })],
    );
    expect(plan.reuse).toEqual([]);
    expect(plan.create).toEqual([TEA, WATER]);
  });
});
