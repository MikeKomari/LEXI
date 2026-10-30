import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import { findDuplicatesOf, mergeConcepts, undoMerge } from "@/application/merge";
import { listVocabulary } from "@/application/vocabulary";
import { exportBackup } from "@/application/backup";
import type { Example, LanguageEntry, Relationship, ReviewState } from "@/domain/entities";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

const AT = "2026-10-21T09:00:00.000Z";
const LATER = "2026-10-21T10:00:00.000Z";
const clock = () => new Date(LATER);

let name: string;
let db: LexiDatabase;

function entry(id: string, conceptId: string, language: LanguageEntry["language"], writtenForm: string, extra: Partial<LanguageEntry> = {}): LanguageEntry {
  return { id, conceptId, language, writtenForm, reading: "", meaning: "", notes: "", createdAt: AT, updatedAt: AT, ...extra };
}

function example(id: string, languageEntryId: string, text: string, position: number): Example {
  return { id, languageEntryId, text, translation: "", notes: "", position, createdAt: AT, updatedAt: AT };
}

function state(languageEntryId: string, repetitions: number): ReviewState {
  return {
    languageEntryId,
    status: repetitions > 0 ? "review" : "new",
    mastery: repetitions * 10,
    dueAt: AT,
    interval: repetitions,
    repetitions,
    lapses: 0,
    lastReviewedAt: repetitions > 0 ? AT : null,
  };
}

function link(id: string, source: string, target: string, type: Relationship["type"] = "synonym"): Relationship {
  return { id, sourceConceptId: source, targetConceptId: target, type, direction: "symmetric", note: "", createdAt: AT, updatedAt: AT };
}

/*
 * Two "student" words: cpt_keep has Chinese and Korean, cpt_drop has Chinese
 * (with more review progress and an example) and Japanese. cpt_study links to
 * both, cpt_drop also links to cpt_keep, and each sits in a list.
 */
beforeEach(async () => {
  name = `lexi-merge-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name });
  await db.run(async (stores) => {
    await stores.concepts.putMany([
      { id: "cpt_keep", label: "student", notes: "", tags: ["school"], createdAt: AT, updatedAt: AT },
      { id: "cpt_drop", label: "pupil", notes: "from the CSV", tags: ["hsk1"], createdAt: AT, updatedAt: AT },
      { id: "cpt_study", label: "study", notes: "", tags: [], createdAt: AT, updatedAt: AT },
    ]);
    await stores.languageEntries.putMany([
      entry("ent_keep_zh", "cpt_keep", "zh", "学生"),
      entry("ent_keep_ko", "cpt_keep", "ko", "학생"),
      entry("ent_drop_zh", "cpt_drop", "zh", "学生", { reading: "xuésheng", meaning: "student" }),
      entry("ent_drop_ja", "cpt_drop", "ja", "学生"),
      entry("ent_study_zh", "cpt_study", "zh", "学习"),
    ]);
    await stores.examples.putMany([
      example("ex_keep", "ent_keep_zh", "我是学生。", 0),
      example("ex_drop_same", "ent_drop_zh", "我是学生。", 0),
      example("ex_drop_new", "ent_drop_zh", "他是好学生。", 1),
      example("ex_drop_ja", "ent_drop_ja", "学生です。", 0),
    ]);
    await stores.reviewStates.putMany([state("ent_keep_zh", 1), state("ent_drop_zh", 5), state("ent_drop_ja", 2)]);
    await stores.relationships.putMany([
      link("rel_keep_study", "cpt_keep", "cpt_study"),
      link("rel_drop_study", "cpt_study", "cpt_drop"),
      link("rel_drop_keep", "cpt_drop", "cpt_keep"),
      link("rel_drop_study_contrast", "cpt_drop", "cpt_study", "contrast"),
    ]);
    await stores.lists.putMany([
      { id: "lst_both", name: "Both", description: "", createdAt: AT, updatedAt: AT },
      { id: "lst_drop", name: "Dropped only", description: "", createdAt: AT, updatedAt: AT },
    ]);
    await stores.listMemberships.putMany([
      { listId: "lst_both", targetId: "cpt_keep", targetType: "concept", position: 0 },
      { listId: "lst_both", targetId: "cpt_drop", targetType: "concept", position: 1 },
      { listId: "lst_drop", targetId: "cpt_drop", targetType: "concept", position: 0 },
    ]);
  });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(name);
});

async function snapshot() {
  const { exportedAt: _at, ...rest } = await exportBackup(db);
  return rest;
}

describe("finding duplicates", () => {
  it("lists live words with the same written form in the same language", async () => {
    const matches = await findDuplicatesOf(db, "cpt_keep");
    expect(matches.map((match) => match.concept.id)).toEqual(["cpt_drop"]);
    expect(matches[0]!.forms).toEqual([{ language: "zh", writtenForm: "学生" }]);
    expect(await findDuplicatesOf(db, "cpt_study")).toEqual([]);
  });

  it("shows them side by side under Possible duplicates", async () => {
    const rows = await listVocabulary(db, { show: "duplicates" });
    expect(rows.map((row) => row.concept.id)).toEqual(["cpt_drop", "cpt_keep"]);
  });

  it("stops listing a word once it is archived", async () => {
    await db.run((stores) => stores.concepts.archive("cpt_drop", AT));
    expect(await findDuplicatesOf(db, "cpt_keep")).toEqual([]);
    expect(await listVocabulary(db, { show: "duplicates" })).toEqual([]);
  });
});

describe("merging two words", () => {
  it("moves a language only the dropped word has, with its examples and schedule", async () => {
    const result = await mergeConcepts(db, "cpt_keep", "cpt_drop", { clock });
    expect(result.ok).toBe(true);
    const ja = await db.read((stores) => stores.languageEntries.find("ent_drop_ja"));
    expect(ja?.conceptId).toBe("cpt_keep");
    expect(ja?.archivedAt).toBeUndefined();
    expect((await db.read((stores) => stores.reviewStates.find("ent_drop_ja")))?.repetitions).toBe(2);
  });

  it("keeps the kept entry for a shared language, filling its blanks and keeping the better schedule", async () => {
    await mergeConcepts(db, "cpt_keep", "cpt_drop", { clock });
    const [zh, dropped, schedule, examples] = await db.read((stores) =>
      Promise.all([
        stores.languageEntries.find("ent_keep_zh"),
        stores.languageEntries.find("ent_drop_zh"),
        stores.reviewStates.find("ent_keep_zh"),
        stores.examples.where("byEntry", "ent_keep_zh"),
      ]),
    );
    expect(zh).toMatchObject({ reading: "xuésheng", meaning: "student" });
    expect(dropped?.archivedAt).toBe(LATER);
    expect(schedule?.repetitions).toBe(5);
    // The repeated sentence is not copied twice; the new one goes to the end.
    expect(examples.sort((a, b) => a.position - b.position).map((item) => [item.text, item.position])).toEqual([
      ["我是学生。", 0],
      ["他是好学生。", 1],
    ]);
  });

  it("moves links, drops ones that would repeat or point at itself, and moves list places", async () => {
    await mergeConcepts(db, "cpt_keep", "cpt_drop", { clock });
    const [relationships, memberships] = await db.read((stores) =>
      Promise.all([stores.relationships.all({ includeArchived: true }), stores.listMemberships.all()]),
    );
    const byId = new Map(relationships.map((item) => [item.id, item]));
    expect(byId.get("rel_drop_study")?.archivedAt).toBe(LATER); // repeats rel_keep_study
    expect(byId.get("rel_drop_keep")?.archivedAt).toBe(LATER); // would link the word to itself
    expect(byId.get("rel_drop_study_contrast")).toMatchObject({ sourceConceptId: "cpt_keep", targetConceptId: "cpt_study" });
    expect(byId.get("rel_drop_study_contrast")?.archivedAt).toBeUndefined();

    expect(memberships.filter((m) => m.targetId === "cpt_drop")).toEqual([]);
    expect(memberships.filter((m) => m.targetId === "cpt_keep").map((m) => m.listId).sort()).toEqual(["lst_both", "lst_drop"]);
  });

  it("joins tags and notes and archives the dropped word", async () => {
    await mergeConcepts(db, "cpt_keep", "cpt_drop", { clock });
    const [kept, dropped] = await db.read((stores) => Promise.all([stores.concepts.find("cpt_keep"), stores.concepts.find("cpt_drop")]));
    expect(kept).toMatchObject({ label: "student", tags: ["school", "hsk1"], notes: "from the CSV" });
    expect(dropped?.archivedAt).toBe(LATER);
  });

  it("undoes the whole merge, record for record", async () => {
    const before = await snapshot();
    const result = await mergeConcepts(db, "cpt_keep", "cpt_drop", { clock });
    if (!result.ok) throw new Error("merge failed");
    await undoMerge(db, result.value);
    expect(await snapshot()).toEqual(before);
  });

  it("refuses to merge a word into itself or into an archived word, and changes nothing", async () => {
    const before = await snapshot();
    expect((await mergeConcepts(db, "cpt_keep", "cpt_keep")).ok).toBe(false);
    await db.run((stores) => stores.concepts.archive("cpt_study", AT));
    const archived = await snapshot();
    expect((await mergeConcepts(db, "cpt_keep", "cpt_study")).ok).toBe(false);
    expect((await mergeConcepts(db, "cpt_nope", "cpt_drop")).ok).toBe(false);
    expect(await snapshot()).toEqual(archived);
    expect(before.concepts).toHaveLength(3);
  });
});
