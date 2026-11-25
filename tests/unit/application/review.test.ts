import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import {
  listReviewQueue,
  recordReviewRating,
  reviewOverviewStats,
} from "@/application/review";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";
import { scheduleReview } from "@/domain/review";
import { newReviewState } from "@/domain/review";

let name: string;
let db: LexiDatabase;

const NOW = "2026-10-14T10:00:00.000Z";

beforeEach(async () => {
  name = `lexi-review-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(name);
});

describe("deterministic review scheduler policy", () => {
  it("advances interval and mastery on good rating", () => {
    const state = newReviewState("ent_1", NOW);
    const updated = scheduleReview(state, "good", NOW);

    expect(updated.repetitions).toBe(1);
    expect(updated.status).toBe("learning");
    expect(updated.mastery).toBe(20);
    expect(updated.interval).toBe(1);
    expect(new Date(updated.dueAt).getTime()).toBeGreaterThan(new Date(NOW).getTime());
  });

  it("handles lapses and relearning on again rating", () => {
    const state = {
      ...newReviewState("ent_1", NOW),
      mastery: 60,
      repetitions: 3,
      interval: 10,
    };
    const updated = scheduleReview(state, "again", NOW);

    expect(updated.status).toBe("relearning");
    expect(updated.repetitions).toBe(0);
    expect(updated.lapses).toBe(1);
    expect(updated.mastery).toBe(40);
    // A miss keeps a quarter of the old gap: round(10 × 0.25) = 3 days.
    expect(updated.interval).toBe(3);
  });

  it("advances faster on easy rating", () => {
    const state = newReviewState("ent_1", NOW);
    const updated = scheduleReview(state, "easy", NOW);

    expect(updated.repetitions).toBe(1);
    expect(updated.mastery).toBe(30);
    expect(updated.interval).toBe(3);
  });
});

describe("review application workflow", () => {
  it("queues entries and records ratings independently", async () => {
    await db.run(async (stores) => {
      await stores.concepts.put({
        id: "cpt_1",
        label: "tea",
        notes: "",
        tags: ["drinks"],
        createdAt: NOW,
        updatedAt: NOW,
      });
      await stores.languageEntries.put({
        id: "ent_zh_tea",
        conceptId: "cpt_1",
        language: "zh",
        writtenForm: "茶",
        reading: "chá",
        meaning: "tea",
        notes: "",
        createdAt: NOW,
        updatedAt: NOW,
      });
      await stores.languageEntries.put({
        id: "ent_ja_tea",
        conceptId: "cpt_1",
        language: "ja",
        writtenForm: "お茶",
        reading: "おちゃ",
        meaning: "tea",
        notes: "",
        createdAt: NOW,
        updatedAt: NOW,
      });
    });

    const queue = await listReviewQueue(db, { language: "zh" });
    expect(queue).toHaveLength(1);
    expect(queue[0]?.entry.writtenForm).toBe("茶");

    // Rate Chinese card
    await recordReviewRating(db, "ent_zh_tea", "good");

    const stats = await reviewOverviewStats(db);
    expect(stats.zh.total).toBe(1);
    expect(stats.zh.learning).toBe(1);
    // Japanese remains untouched
    expect(stats.ja.total).toBe(1);
    expect(stats.ja.learning).toBe(0);
  });
});
