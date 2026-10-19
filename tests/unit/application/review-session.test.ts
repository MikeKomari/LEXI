import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import { listReviewQueue, recordReviewRating } from "@/application/review";
import type { LanguageEntry } from "@/domain/entities";
import type { LanguageCode } from "@/domain/language";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

let name: string;
let db: LexiDatabase;
let counter = 0;
const ids = () => `uuid-${++counter}`;

const NOW = new Date("2026-10-14T10:00:00.000Z");
const clock = () => NOW;
const LATER = new Date("2026-10-20T10:00:00.000Z");

beforeEach(async () => {
  name = `lexi-session-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(name);
});

function entry(id: string, conceptId: string, language: LanguageCode, writtenForm: string): LanguageEntry {
  return {
    id,
    conceptId,
    language,
    writtenForm,
    reading: "",
    meaning: "",
    notes: "",
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
  };
}

async function seedTea() {
  await db.run(async (stores) => {
    await stores.concepts.put({
      id: "cpt_tea",
      label: "tea",
      notes: "",
      tags: [],
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    await stores.languageEntries.putMany([
      entry("ent_ko", "cpt_tea", "ko", "차"),
      entry("ent_ja", "cpt_tea", "ja", "お茶"),
      entry("ent_zh", "cpt_tea", "zh", "茶"),
    ]);
  });
}

describe("a review session", () => {
  it("holds only cards that are due, so a card just rated does not come straight back", async () => {
    await seedTea();
    expect(await listReviewQueue(db, {}, { clock })).toHaveLength(3);

    await recordReviewRating(db, "ent_zh", "good", { clock, idSource: ids });

    const queue = await listReviewQueue(db, {}, { clock });
    expect(queue.map((item) => item.entry.id)).toEqual(["ent_ja", "ent_ko"]);

    const everything = await listReviewQueue(db, { includeNotDue: true }, { clock });
    expect(everything).toHaveLength(3);
  });

  it("puts Chinese first among cards that are equally due", async () => {
    await seedTea();
    const queue = await listReviewQueue(db, {}, { clock });
    expect(queue.map((item) => item.entry.language)).toEqual(["zh", "ja", "ko"]);
  });

  it("puts cards already in rotation before brand-new ones", async () => {
    await seedTea();
    await recordReviewRating(db, "ent_ko", "again", { clock, idSource: ids });

    const queue = await listReviewQueue(db, {}, { clock: () => LATER });
    expect(queue[0]?.entry.id).toBe("ent_ko");
  });

  it("carries the concept's other languages for the back of the card", async () => {
    await seedTea();
    const [first] = await listReviewQueue(db, { language: "zh" }, { clock });
    expect(first?.siblings.map((sibling) => sibling.writtenForm)).toEqual(["お茶", "차"]);
  });
});

describe("the review log", () => {
  it("records one row per rating with the entry's language", async () => {
    await seedTea();
    await recordReviewRating(db, "ent_zh", "good", { clock, idSource: ids });
    await recordReviewRating(db, "ent_ja", "again", { clock, idSource: ids });

    const log = await db.read((stores) => stores.reviewLog.since("2026-01-01T00:00:00.000Z"));
    expect(log.map((row) => [row.language, row.rating])).toEqual(
      expect.arrayContaining([
        ["zh", "good"],
        ["ja", "again"],
      ]),
    );
  });

});
