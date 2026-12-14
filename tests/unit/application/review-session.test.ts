import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import { dashboardSummary } from "@/application/dashboard";
import {
  bucketReviewLog,
  listReviewQueue,
  rateEntry,
  recordReviewRating,
  reviewActivity,
  undoRating,
} from "@/application/review";
import type { LanguageEntry, ReviewLogEntry } from "@/domain/entities";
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

  it("studies only the words it is given, as for one list", async () => {
    await seedTea();
    await db.run(async (stores) => {
      await stores.concepts.put({
        id: "cpt_water",
        label: "water",
        notes: "",
        tags: [],
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
      });
      await stores.languageEntries.put(entry("ent_water", "cpt_water", "zh", "水"));
    });

    const queue = await listReviewQueue(db, { conceptIds: ["cpt_water"] }, { clock });
    expect(queue.map((item) => item.entry.id)).toEqual(["ent_water"]);
    expect(await listReviewQueue(db, { conceptIds: [] }, { clock })).toEqual([]);
  });

  it("caps brand-new cards per day, counting the ones already started today", async () => {
    await seedTea();
    const capped = await listReviewQueue(db, { newPerDay: 2 }, { clock });
    expect(capped.map((item) => item.entry.id)).toEqual(["ent_zh", "ent_ja"]);

    await recordReviewRating(db, "ent_zh", "again", { clock, idSource: ids });
    // ent_zh is in rotation now and due again later; one new card is left for today.
    const later = await listReviewQueue(db, { newPerDay: 2 }, { clock });
    expect(later.map((item) => item.entry.id)).toEqual(["ent_ja"]);

    expect(await listReviewQueue(db, { newPerDay: 0 }, { clock })).toEqual([]);
  });

  it("never caps reviews that are owed", async () => {
    await seedTea();
    await recordReviewRating(db, "ent_ko", "again", { clock, idSource: ids });
    const queue = await listReviewQueue(db, { newPerDay: 0 }, { clock: () => LATER });
    expect(queue.map((item) => item.entry.id)).toEqual(["ent_ko"]);
  });

  it("carries typed links, in the card's language where the other word has it", async () => {
    await seedTea();
    await db.run(async (stores) => {
      await stores.concepts.put({
        id: "cpt_coffee",
        label: "coffee",
        notes: "",
        tags: [],
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
      });
      await stores.languageEntries.putMany([
        entry("ent_coffee_zh", "cpt_coffee", "zh", "咖啡"),
        entry("ent_coffee_ja", "cpt_coffee", "ja", "コーヒー"),
      ]);
      await stores.relationships.put({
        id: "rel_1",
        sourceConceptId: "cpt_tea",
        targetConceptId: "cpt_coffee",
        type: "contrast",
        direction: "symmetric",
        note: "",
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
      });
    });

    const queue = await listReviewQueue(db, {}, { clock });
    const byEntry = new Map(queue.map((item) => [item.entry.id, item.links]));
    expect(byEntry.get("ent_ja")).toEqual([
      { type: "contrast", typeLabel: "Contrast", form: "コーヒー", formLanguage: "ja", reading: "", label: "coffee" },
    ]);
    expect(byEntry.get("ent_ko")?.[0]?.form).toBe("咖啡");
    expect(byEntry.get("ent_coffee_zh")?.[0]?.form).toBe("茶");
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

  it("buckets ratings by local day, with empty days as zero and today last", () => {
    const today = new Date(2026, 9, 14, 18, 0);
    const log: ReviewLogEntry[] = [
      { id: "1", languageEntryId: "a", language: "zh", rating: "good", reviewedAt: new Date(2026, 9, 14, 9).toISOString() },
      { id: "2", languageEntryId: "b", language: "ja", rating: "good", reviewedAt: new Date(2026, 9, 14, 10).toISOString() },
      { id: "3", languageEntryId: "a", language: "zh", rating: "hard", reviewedAt: new Date(2026, 9, 12, 9).toISOString() },
      { id: "4", languageEntryId: "a", language: "zh", rating: "hard", reviewedAt: new Date(2026, 8, 1, 9).toISOString() },
    ];

    const days = bucketReviewLog(log, 3, today);
    expect(days.map((day) => day.date)).toEqual(["2026-10-12", "2026-10-13", "2026-10-14"]);
    expect(days.map((day) => day.counts.zh)).toEqual([1, 0, 1]);
    expect(days[2]?.counts.ja).toBe(1);
  });

  it("reads activity for a range from the database", async () => {
    await seedTea();
    await recordReviewRating(db, "ent_zh", "good", { clock, idSource: ids });
    const days = await reviewActivity(db, 7, { clock });
    expect(days).toHaveLength(7);
    expect(days.reduce((sum, day) => sum + day.counts.zh, 0)).toBe(1);
  });
});

describe("the dashboard summary", () => {
  it("is computed from stored entries and review state, per language", async () => {
    await seedTea();
    await db.run(async (stores) => {
      await stores.concepts.put({
        id: "cpt_water",
        label: "water",
        notes: "",
        tags: [],
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
      });
      await stores.languageEntries.put(entry("ent_water_zh", "cpt_water", "zh", "水"));
      // A placeholder: a relationship target with no entry of its own.
      await stores.concepts.put({
        id: "cpt_placeholder",
        label: "空气",
        notes: "",
        tags: [],
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
      });
    });
    await recordReviewRating(db, "ent_zh", "good", { clock, idSource: ids });

    const summary = await dashboardSummary(db, { clock });
    expect(summary.concepts).toBe(2);
    expect(summary.byLanguage.zh.entries).toBe(2);
    expect(summary.byLanguage.zh.reviewed).toBe(1);
    // Only studied cards count as due; the rest are new (TSD D-037).
    expect(summary.byLanguage.zh.due).toBe(0);
    expect(summary.byLanguage.zh.new).toBe(1);
    expect(summary.byLanguage.zh.coveragePercent).toBe(100);
    expect(summary.byLanguage.ja.coveragePercent).toBe(50);
    expect(summary.byLanguage.zh.duePercent).toBe(0);
    expect(summary.dueNow).toBe(0);
    expect(summary.newCards).toBe(3);
  });
});

describe("undoing a rating", () => {
  it("puts the schedule back and removes the log row", async () => {
    await seedTea();
    await recordReviewRating(db, "ent_zh", "good", { clock, idSource: ids });
    const before = await db.read((stores) => stores.reviewStates.find("ent_zh"));

    const receipt = await rateEntry(db, "ent_zh", "again", { clock: () => LATER, idSource: ids });
    expect(await undoRating(db, receipt)).toBe(true);

    expect(await db.read((stores) => stores.reviewStates.find("ent_zh"))).toEqual(before);
    expect(await db.read((stores) => stores.reviewLog.all())).toHaveLength(1);
  });

  it("removes the state a first rating created", async () => {
    await seedTea();
    const receipt = await rateEntry(db, "ent_ja", "good", { clock, idSource: ids });
    expect(await undoRating(db, receipt)).toBe(true);
    expect(await db.read((stores) => stores.reviewStates.find("ent_ja"))).toBeUndefined();
  });

  it("refuses once the card has been rated again", async () => {
    await seedTea();
    const receipt = await rateEntry(db, "ent_ko", "good", { clock, idSource: ids });
    await recordReviewRating(db, "ent_ko", "easy", { clock: () => LATER, idSource: ids });
    expect(await undoRating(db, receipt)).toBe(false);
    expect(await db.read((stores) => stores.reviewLog.all())).toHaveLength(2);
  });
});


describe("the review forecast", () => {
  it("counts reviews per coming day, overdue ones today, new cards nowhere", async () => {
    const { bucketForecast } = await import("@/application/review");
    const today = new Date(2026, 9, 14, 10, 0, 0);
    const at = (day: number, hour = 12) => new Date(2026, 9, day, hour).toISOString();
    const state = (id: string, dueAt: string, reviewed: boolean) => ({
      languageEntryId: id,
      status: "learning" as const,
      mastery: 20,
      dueAt,
      interval: 1,
      repetitions: 1,
      lapses: 0,
      lastReviewedAt: reviewed ? at(10) : null,
    });
    const forecast = bucketForecast(
      [
        state("a", at(12), true),
        state("b", at(14, 23), true),
        state("c", at(15), true),
        state("d", at(15, 1), true),
        state("e", at(30), true),
        state("f", at(14), false),
      ],
      3,
      today,
    );
    expect(forecast.map((day) => day.due)).toEqual([2, 2, 0]);
    expect(forecast[0]!.date).toBe("2026-10-14");
  });
});
