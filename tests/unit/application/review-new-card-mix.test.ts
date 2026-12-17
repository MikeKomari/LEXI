import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import { listReviewQueue, rateEntry } from "@/application/review";
import { packNewCardDue } from "@/application/word-packs";
import { newReviewState } from "@/domain/review";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

let name: string;
let db: LexiDatabase;

const NOW = "2026-12-17T10:00:00.000Z";
// Own words captured three weeks before the HSK pack was installed.
const CAPTURED = "2026-11-26T10:00:00.000Z";
const INSTALLED = "2026-12-16T10:00:00.000Z";

beforeEach(async () => {
  name = `lexi-mix-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name });
  await db.run(async (stores) => {
    for (let i = 0; i < 50; i += 1) {
      await stores.concepts.put({ id: `cpt_own_${i}`, label: `tech ${i}`, notes: "", tags: ["tech"], createdAt: CAPTURED, updatedAt: CAPTURED });
      for (const language of ["zh", "ja", "ko"] as const) {
        const id = `ent_own_${i}_${language}`;
        await stores.languageEntries.put({ id, conceptId: `cpt_own_${i}`, language, writtenForm: `t${i}${language}`, reading: "", meaning: "m", notes: "", createdAt: CAPTURED, updatedAt: CAPTURED });
        await stores.reviewStates.put(newReviewState(id, CAPTURED));
      }
    }
    for (let i = 0; i < 300; i += 1) {
      await stores.concepts.put({ id: `cpt_hsk_${i}`, label: `hsk ${i}`, notes: "", tags: ["hsk3-1"], createdAt: INSTALLED, updatedAt: INSTALLED });
      const id = `ent_hsk_${i}`;
      await stores.languageEntries.put({ id, conceptId: `cpt_hsk_${i}`, language: "zh", writtenForm: `h${i}`, reading: "", meaning: "m", notes: "", createdAt: INSTALLED, updatedAt: INSTALLED });
      await stores.reviewStates.put(newReviewState(id, packNewCardDue(INSTALLED, "1", i, 300)));
    }
  });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(name);
});

describe("new-card mix between own words and word packs", () => {
  it("brings in pack words even when own words were captured long before the pack", async () => {
    const queue = await listReviewQueue(db, { newPerDay: 20 }, { clock: () => new Date(NOW) });
    const pack = queue.filter((item) => item.concept.tags.includes("hsk3-1"));
    expect(queue).toHaveLength(20);
    expect(pack).toHaveLength(10);
    // Pack words keep their own order: most frequent first.
    expect(pack.map((item) => item.entry.id)).toEqual(Array.from({ length: 10 }, (_, i) => `ent_hsk_${i}`));
  });

  it("keeps reviews that are owed ahead of every new card", async () => {
    await rateEntry(db, "ent_own_7_zh", "good", { clock: () => new Date("2026-12-10T10:00:00.000Z") });
    const queue = await listReviewQueue(db, { newPerDay: 4 }, { clock: () => new Date(NOW) });
    expect(queue[0]?.entry.id).toBe("ent_own_7_zh");
    expect(queue.slice(1).map((item) => item.concept.tags.includes("hsk3-1"))).toEqual([false, true, false, true]);
  });

  it("falls back to whichever side still has cards when the other runs out", async () => {
    const queue = await listReviewQueue(db, {}, { clock: () => new Date(NOW) });
    expect(queue).toHaveLength(450);
    expect(queue.slice(-10).every((item) => item.concept.tags.includes("hsk3-1"))).toBe(true);
  });
});
