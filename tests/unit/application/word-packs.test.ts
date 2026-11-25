import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import { installWordPack, packNewCardDue, undoWordPackInstall } from "@/application/word-packs";
import { listConceptIds, listLists } from "@/application/lists";
import { listReviewQueue, rateEntry } from "@/application/review";
import { listVocabulary } from "@/application/vocabulary";
import { exportBackup, restoreBackup } from "@/application/backup";
import { parseWordPack, type WordPack } from "@/domain/word-pack";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

const AT = "2026-11-25T09:00:00.000Z";
const clock = () => new Date(AT);
let counter = 0;
const idSource = () => `id-${++counter}`;

let name: string;
let db: LexiDatabase;

const WORDS = [
  { w: "我", r: "wǒ", m: "I; me", l: "I" },
  { w: "茶", r: "chá", m: "tea", l: "tea", n: "Measure word: 杯" },
  { w: "水", r: "shuǐ", m: "water", l: "water" },
  { w: "饭", r: "fàn", m: "meal; rice", l: "meal" },
];

function makePack(words = WORDS): WordPack {
  const parsed = parseWordPack({
    format: "lexi-word-pack",
    schemaVersion: 1,
    id: "hsk3-1",
    name: "HSK 3.0 Level 1",
    tag: "hsk3-1",
    standard: "HSK 3.0",
    level: "1",
    source: { name: "test", url: "https://example.test", license: "MIT" },
    words,
  });
  if (!parsed.ok) throw new Error("fixture pack invalid");
  return parsed.value;
}

beforeEach(async () => {
  counter = 0;
  name = `lexi-packs-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name });
  // You already know 茶, with your own meaning, a Japanese entry and a tag.
  await db.run(async (stores) => {
    await stores.concepts.put({ id: "cpt_tea", label: "tea", notes: "", tags: ["drinks"], createdAt: AT, updatedAt: AT });
    await stores.languageEntries.putMany([
      { id: "ent_tea_zh", conceptId: "cpt_tea", language: "zh", writtenForm: "茶", reading: "chá", meaning: "my tea", notes: "", createdAt: AT, updatedAt: AT },
      { id: "ent_tea_ja", conceptId: "cpt_tea", language: "ja", writtenForm: "お茶", reading: "おちゃ", meaning: "tea", notes: "", createdAt: AT, updatedAt: AT },
    ]);
  });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(name);
});

async function install() {
  const result = await installWordPack(db, makePack(), { clock, idSource });
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  return result.value;
}

describe("installing a word pack", () => {
  it("creates the new words with pinyin, meaning and note, tagged, listed and ready to review", async () => {
    const receipt = await install();
    expect(receipt).toMatchObject({ listName: "HSK 3.0 Level 1", listCreated: true, reused: 1 });
    expect(receipt.createdConceptIds).toHaveLength(3);

    const rows = await listVocabulary(db);
    const water = rows.find((row) => row.concept.label === "water");
    expect(water?.concept.tags).toEqual(["hsk3-1"]);
    expect(water?.entries).toEqual([expect.objectContaining({ language: "zh", writtenForm: "水", reading: "shuǐ", meaning: "water" })]);

    const states = await db.read((stores) => stores.reviewStates.forEntries(receipt.createdEntryIds));
    expect(states).toHaveLength(3);
    expect(states.every((state) => state.status === "new" && state.lastReviewedAt === null && state.dueAt <= AT)).toBe(true);
  });

  it("keeps a word you already have as it is, adding only the tag and the list", async () => {
    const receipt = await install();
    expect(receipt.retagged).toEqual(["cpt_tea"]);
    const tea = await db.read((stores) => stores.concepts.find("cpt_tea"));
    expect(tea?.tags).toEqual(["drinks", "hsk3-1"]);
    const teaZh = await db.read((stores) => stores.languageEntries.find("ent_tea_zh"));
    expect(teaZh?.meaning).toBe("my tea");
    expect(await listConceptIds(db, receipt.listId)).toContain("cpt_tea");
  });

  it("lists the words in pack order", async () => {
    const receipt = await install();
    const ids = await listConceptIds(db, receipt.listId);
    const forms = await db.read(async (stores) =>
      Promise.all(ids.map(async (id) => (await stores.languageEntries.where("byConcept", id)).find((entry) => entry.language === "zh")?.writtenForm)),
    );
    expect(forms).toEqual(["我", "茶", "水", "饭"]);
  });

  it("introduces new cards in pack order, most frequent first", async () => {
    await install();
    // 茶 was yours already and keeps its own place; the pack's new words come in pack order.
    const queue = await listReviewQueue(db, { language: "zh", newPerDay: 3 }, { clock });
    expect(queue.map((item) => item.entry.writtenForm)).toEqual(["我", "水", "饭"]);
  });

  it("puts lower levels first whatever order packs are added in", async () => {
    const level4 = { ...makePack([{ w: "担心", r: "dānxīn", m: "worried", l: "worried" }]), id: "hsk3-4", name: "HSK 3.0 Level 4", tag: "hsk3-4", level: "4" };
    const level79 = { ...makePack([{ w: "之", r: "zhī", m: "of", l: "of" }]), id: "hsk3-7-9", name: "HSK 3.0 Level 7–9", tag: "hsk3-7-9", level: "7–9" };
    // Added top level first, and later in the day.
    await installWordPack(db, level79, { clock, idSource });
    await installWordPack(db, level4, { clock: () => new Date("2026-11-25T18:00:00.000Z"), idSource });
    await install();
    const queue = await listReviewQueue(db, { language: "zh", newPerDay: 10 }, { clock: () => new Date("2026-11-25T19:00:00.000Z") });
    expect(queue.map((item) => item.entry.writtenForm)).toEqual(["我", "水", "饭", "担心", "之", "茶"]);
  });

  it("dates new cards back by level, then by position", () => {
    expect(packNewCardDue(AT, "1", 0, 2)).toBe("2026-11-18T08:59:59.998Z");
    expect(packNewCardDue(AT, "1", 1, 2)).toBe("2026-11-18T08:59:59.999Z");
    expect(packNewCardDue(AT, "7–9", 0, 1)).toBe("2026-11-24T08:59:59.999Z");
  });

  it("changes nothing when the same pack is installed again", async () => {
    await install();
    const again = await install();
    expect(again).toMatchObject({ listCreated: false, createdConceptIds: [], addedToList: [], retagged: [], reused: 4 });
    expect(await listLists(db)).toHaveLength(1);
  });

  it("fills in only the missing words after one was removed from the vocabulary", async () => {
    const first = await install();
    await db.run(async (stores) => {
      await stores.concepts.archive(first.createdConceptIds[0]!, AT);
    });
    const again = await install();
    expect(again.createdConceptIds).toHaveLength(1);
  });

  it("survives a backup and restore", async () => {
    const receipt = await install();
    const backup = await exportBackup(db, { clock });
    await restoreBackup(db, backup, "replace");
    expect(await listConceptIds(db, receipt.listId)).toHaveLength(4);
  });
});

describe("undoing a pack install", () => {
  it("archives the new words, untags reused ones and archives a list it made", async () => {
    const receipt = await install();
    const undone = await undoWordPackInstall(db, receipt, { clock });
    expect(undone.ok).toBe(true);

    const rows = await listVocabulary(db);
    expect(rows.map((row) => row.concept.id)).toEqual(["cpt_tea"]);
    expect(rows[0]?.concept.tags).toEqual(["drinks"]);
    expect(await listLists(db)).toHaveLength(0);
    expect(await db.read((stores) => stores.reviewStates.forEntries(receipt.createdEntryIds))).toEqual([]);
    expect(await listReviewQueue(db, { language: "zh" }, { clock })).toHaveLength(1);
  });

  it("refuses once a new word has been reviewed, and changes nothing", async () => {
    const receipt = await install();
    await rateEntry(db, receipt.createdEntryIds[0]!, "good", { clock, idSource });
    const undone = await undoWordPackInstall(db, receipt, { clock });
    expect(undone.ok).toBe(false);
    expect(await listVocabulary(db)).toHaveLength(4);
  });
});
