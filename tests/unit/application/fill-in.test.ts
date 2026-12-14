import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import { applyEnrichment, buildFillInPrompt, wordsMissingLanguages } from "@/application/enrichment";
import { rateEntry } from "@/application/review";
import { ENRICHMENT_FORMAT, ENRICHMENT_VERSION, parseEnrichmentResponse, type EnrichmentResponse } from "@/domain/enrichment";
import type { LanguageEntry } from "@/domain/entities";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

const AT = "2026-12-14T09:00:00.000Z";
const clock = () => new Date(AT);
let counter = 0;
const idSource = () => `id-${++counter}`;

let name: string;
let db: LexiDatabase;

function entry(id: string, conceptId: string, language: "zh" | "ja" | "ko", writtenForm: string, extra: Partial<LanguageEntry> = {}): LanguageEntry {
  return { id, conceptId, language, writtenForm, reading: "", meaning: "", notes: "", createdAt: AT, updatedAt: AT, ...extra };
}

beforeEach(async () => {
  counter = 0;
  name = `lexi-fill-in-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name });
  await db.run(async (stores) => {
    for (const [id, label] of [
      ["cpt_study", "to study"],
      ["cpt_worry", "worried"],
      ["cpt_tea", "tea"],
      ["cpt_gone", "gone"],
    ] as const) {
      await stores.concepts.put({ id, label, notes: "", tags: ["hsk3-4"], createdAt: AT, updatedAt: AT });
    }
    await stores.concepts.archive("cpt_gone", AT);
    await stores.languageEntries.putMany([
      // From an HSK pack: Chinese only, with your own meaning.
      entry("ent_study_zh", "cpt_study", "zh", "学习", { reading: "xuéxí", meaning: "my meaning: to study" }),
      // Has Japanese already, needs Korean only.
      entry("ent_worry_zh", "cpt_worry", "zh", "担心", { reading: "dānxīn", meaning: "worried" }),
      entry("ent_worry_ja", "cpt_worry", "ja", "心配", { reading: "しんぱい", meaning: "worry" }),
      // Complete.
      entry("ent_tea_zh", "cpt_tea", "zh", "茶"),
      entry("ent_tea_ja", "cpt_tea", "ja", "お茶"),
      entry("ent_tea_ko", "cpt_tea", "ko", "차"),
      entry("ent_gone_zh", "cpt_gone", "zh", "走"),
    ]);
    await stores.examples.put({
      id: "exm_study_1",
      languageEntryId: "ent_study_zh",
      text: "我在学习中文。",
      translation: "I am studying Chinese.",
      notes: "",
      position: 0,
      createdAt: AT,
      updatedAt: AT,
    });
    await stores.relationships.put({
      id: "rel_1",
      sourceConceptId: "cpt_worry",
      targetConceptId: "cpt_study",
      type: "related",
      direction: "symmetric",
      note: "",
      createdAt: AT,
      updatedAt: AT,
    });
  });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(name);
});

/** A typical AI reply for 学习: it repeats Chinese, adds ja and ko, one old and one new sentence, and a link we already have. */
function reply(): unknown {
  return {
    format: ENRICHMENT_FORMAT,
    schemaVersion: ENRICHMENT_VERSION,
    results: [
      {
        captureId: "cpt_study",
        label: "to study",
        entries: [
          { language: "zh", writtenForm: "学习", reading: "xuéxí", meaning: "AI meaning" },
          { language: "ja", writtenForm: "勉強する", reading: "べんきょうする", meaning: "to study" },
          { language: "ko", writtenForm: "공부하다", reading: "gongbuhada", meaning: "to study" },
        ],
        examples: [
          { language: "zh", text: "我在 学习中文。", translation: "same sentence, different spacing" },
          { language: "zh", text: "他每天学习。", translation: "He studies every day." },
          { language: "ja", text: "毎日勉強する。", translation: "I study every day." },
          { language: "ja", text: "毎日勉強する。", translation: "repeated in the same reply" },
        ],
        relationships: [{ type: "related", targetWrittenForm: "担心" }],
      },
      {
        captureId: "cpt_worry",
        entries: [
          { language: "ja", writtenForm: "心配する", reading: "しんぱいする", meaning: "AI's other Japanese" },
          { language: "ko", writtenForm: "걱정하다", reading: "geokjeonghada", meaning: "to worry" },
        ],
      },
    ],
  };
}

async function applyReply(raw = reply()) {
  const parsed = parseEnrichmentResponse(raw, new Set(["cpt_study", "cpt_worry"]));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  const applied = await applyEnrichment(db, parsed.value as EnrichmentResponse, { clock, idSource });
  if (!applied.ok) throw new Error(JSON.stringify(applied.issues));
  return applied.value;
}

async function entriesOf(conceptId: string) {
  const rows = await db.read((stores) => stores.languageEntries.where("byConcept", conceptId));
  return rows.filter((row) => row.archivedAt === undefined).sort((a, b) => a.language.localeCompare(b.language));
}

describe("finding words to fill in", () => {
  it("lists live words with Chinese that lack Japanese or Korean, in the order asked, with what each lacks", async () => {
    const words = await wordsMissingLanguages(db, ["cpt_worry", "cpt_tea", "cpt_study", "cpt_gone", "cpt_missing"]);
    expect(words.map((word) => [word.conceptId, word.missing])).toEqual([
      ["cpt_worry", ["ko"]],
      ["cpt_study", ["ja", "ko"]],
    ]);
  });

  it("builds a prompt keyed by the words' own ids, saying what each already has and lacks", async () => {
    const prompt = await buildFillInPrompt(db, await wordsMissingLanguages(db, ["cpt_study", "cpt_worry"]));
    expect(prompt.ok).toBe(true);
    if (!prompt.ok) return;
    expect(prompt.value.captureIds).toEqual(["cpt_study", "cpt_worry"]);
    expect(prompt.value.text).toContain("id: cpt_study");
    expect(prompt.value.text).toContain("Already in my vocabulary: xuéxí, my meaning: to study.");
    expect(prompt.value.text).toContain("Missing: Japanese and Korean.");
    expect(prompt.value.text).toContain("Missing: Korean.");
  });

  it("refuses an empty batch", async () => {
    expect((await buildFillInPrompt(db, [])).ok).toBe(false);
  });
});

describe("applying a fill-in reply", () => {
  it("adds only the missing languages and keeps your entries exactly as they were", async () => {
    const applied = await applyReply();
    expect(applied.wordsCompleted).toBe(2);
    expect(applied.concepts).toBe(0);
    expect(applied.capturesConverted).toBe(0);

    const study = await entriesOf("cpt_study");
    expect(study.map((row) => [row.language, row.writtenForm])).toEqual([
      ["ja", "勉強する"],
      ["ko", "공부하다"],
      ["zh", "学习"],
    ]);
    expect(study.find((row) => row.language === "zh")?.meaning).toBe("my meaning: to study");

    // 担心 kept its own Japanese; only Korean was added.
    const worry = await entriesOf("cpt_worry");
    expect(worry.map((row) => [row.language, row.writtenForm])).toEqual([
      ["ja", "心配"],
      ["ko", "걱정하다"],
      ["zh", "担心"],
    ]);
  });

  it("leaves your Chinese progress alone and starts the new languages on their own schedule", async () => {
    await rateEntry(db, "ent_study_zh", "good", { clock, idSource });
    const before = await db.read((stores) => stores.reviewStates.find("ent_study_zh"));
    await applyReply();
    expect(await db.read((stores) => stores.reviewStates.find("ent_study_zh"))).toEqual(before);

    const study = await entriesOf("cpt_study");
    const ja = study.find((row) => row.language === "ja")!;
    const state = await db.read((stores) => stores.reviewStates.find(ja.id));
    expect(state).toMatchObject({ status: "new", repetitions: 0, lastReviewedAt: null });
  });

  it("never repeats a sentence the entry has, or one repeated in the same reply", async () => {
    const applied = await applyReply();
    expect(applied.examples).toBe(2);
    expect(applied.examplesSkipped).toBe(2);
    const zhExamples = await db.read((stores) => stores.examples.where("byEntry", "ent_study_zh"));
    expect(zhExamples.map((example) => example.text).sort()).toEqual(["他每天学习。", "我在学习中文。"]);
  });

  it("never stores a link the two words already have, even the other way round", async () => {
    const applied = await applyReply();
    expect(applied.relationships).toBe(0);
    expect(applied.linksSkipped).toBe(1);
    expect(await db.read((stores) => stores.relationships.all())).toHaveLength(1);
  });

  it("changes nothing when the same reply is applied a second time", async () => {
    await applyReply();
    const snapshot = await db.read(async (stores) => ({
      entries: (await stores.languageEntries.all()).length,
      examples: (await stores.examples.all()).length,
      relationships: (await stores.relationships.all()).length,
      states: (await stores.reviewStates.all()).length,
    }));
    const again = await applyReply();
    expect(again).toMatchObject({ entries: 0, examples: 0, relationships: 0, reviewStates: 0 });
    expect(
      await db.read(async (stores) => ({
        entries: (await stores.languageEntries.all()).length,
        examples: (await stores.examples.all()).length,
        relationships: (await stores.relationships.all()).length,
        states: (await stores.reviewStates.all()).length,
      })),
    ).toEqual(snapshot);
  });

  it("rejects a reply for an archived word and writes nothing", async () => {
    const raw = {
      format: ENRICHMENT_FORMAT,
      schemaVersion: ENRICHMENT_VERSION,
      results: [{ captureId: "cpt_gone", entries: [{ language: "ja", writtenForm: "行く", reading: "いく", meaning: "to go" }] }],
    };
    const parsed = parseEnrichmentResponse(raw, new Set(["cpt_gone"]));
    if (!parsed.ok) throw new Error("parse failed");
    const applied = await applyEnrichment(db, parsed.value, { clock, idSource });
    expect(applied.ok).toBe(false);
    // Only the Chinese entry it had before archiving; no Japanese was added.
    expect((await entriesOf("cpt_gone")).map((row) => row.language)).toEqual(["zh"]);
  });
});
