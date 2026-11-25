import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import { createCaptureItem } from "@/application/capture";
import { applyEnrichment } from "@/application/enrichment";
import {
  addExample,
  archiveConcept,
  collectTags,
  getConceptDetail,
  groupVocabulary,
  listTrickyWords,
  listVocabulary,
  moveExample,
  removeExample,
  restoreConcept,
  updateConcept,
  updateEntry,
  vocabularyCounts,
  type ConceptWithEntries,
} from "@/application/vocabulary";
import { parseEnrichmentResponse, ENRICHMENT_FORMAT, ENRICHMENT_VERSION } from "@/domain/enrichment";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

let databaseName: string;
let db: LexiDatabase;

let counter = 0;
const ids = () => `uuid-${++counter}`;

beforeEach(async () => {
  counter = 0;
  databaseName = `lexi-vocab-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name: databaseName });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(databaseName);
});

/** Runs the capture then enrichment path, so the browsing tests use real records. */
async function seedConcept(): Promise<void> {
  const capture = await createCaptureItem(
    db,
    { sourceText: "空调", tags: ["home"] },
    { idSource: ids },
  );
  if (!capture.ok) throw new Error("fixture capture failed");

  const parsed = parseEnrichmentResponse(
    {
      format: ENRICHMENT_FORMAT,
      schemaVersion: ENRICHMENT_VERSION,
      results: [
        {
          captureId: capture.value.id,
          label: "air conditioner",
          tags: ["home"],
          entries: [
            { language: "zh", writtenForm: "空调", reading: "kōngtiáo", meaning: "air conditioner" },
            { language: "ja", writtenForm: "エアコン", reading: "えあこん", meaning: "air conditioner" },
          ],
          examples: [
            { language: "zh", text: "空调坏了。", translation: "The air conditioner is broken." },
          ],
          relationships: [{ type: "related", targetWrittenForm: "空气" }],
        },
      ],
    },
    new Set([capture.value.id]),
  );
  if (!parsed.ok) throw new Error("fixture response failed");

  const applied = await applyEnrichment(db, parsed.value, { idSource: ids });
  if (!applied.ok) throw new Error("fixture apply failed");
}

describe("listing vocabulary", () => {
  it("returns an empty list on a fresh database", async () => {
    expect(await listVocabulary(db)).toEqual([]);
  });

  it("groups entries under their concept", async () => {
    await seedConcept();

    const rows = await listVocabulary(db);
    const aircon = rows.find((row) => row.concept.label === "air conditioner");
    expect(aircon).toBeDefined();
    expect(aircon?.entries.map((entry) => entry.language).sort()).toEqual(["ja", "zh"]);
  });

  it("sorts by label", async () => {
    await seedConcept();
    const rows = await listVocabulary(db);
    const labels = rows.map((row) => row.concept.label);
    expect([...labels].sort()).toEqual(labels);
  });

  it("filters by language", async () => {
    await seedConcept();

    const chinese = await listVocabulary(db, { language: "zh" });
    const korean = await listVocabulary(db, { language: "ko" });

    expect(chinese.some((row) => row.concept.label === "air conditioner")).toBe(true);
    expect(korean.some((row) => row.concept.label === "air conditioner")).toBe(false);
  });

  it("filters by tag", async () => {
    await seedConcept();

    expect((await listVocabulary(db, { tag: "home" })).length).toBeGreaterThan(0);
    expect((await listVocabulary(db, { tag: "work" })).length).toBe(0);
  });

  it("searches every language, including readings", async () => {
    await seedConcept();

    expect((await listVocabulary(db, { query: "空调" })).length).toBe(1);
    expect((await listVocabulary(db, { query: "えあこん" })).length).toBe(1);
    expect((await listVocabulary(db, { query: "kōngtiáo" })).length).toBe(1);
    expect((await listVocabulary(db, { query: "nothing" })).length).toBe(0);
  });

  it("archives a word out of the list and shows it under Archived until restored", async () => {
    await seedConcept();
    const [row] = await listVocabulary(db, { query: "空调" });
    await archiveConcept(db, row!.concept.id);

    expect(await listVocabulary(db, { query: "空调" })).toEqual([]);
    const archived = await listVocabulary(db, { show: "archived" });
    expect(archived.map((item) => item.concept.id)).toEqual([row!.concept.id]);

    await restoreConcept(db, row!.concept.id);
    expect(await listVocabulary(db, { show: "archived" })).toEqual([]);
    expect(await listVocabulary(db, { query: "空调" })).toHaveLength(1);
  });

  it("shows only words with a card due now", async () => {
    await seedConcept();
    const all = await listVocabulary(db);
    expect((await listVocabulary(db, { show: "due" })).length).toBe(all.length);

    await db.run(async (stores) => {
      const states = await stores.reviewStates.all();
      await stores.reviewStates.putMany(states.map((state) => ({ ...state, dueAt: "2999-01-01T00:00:00.000Z" })));
    });
    expect(await listVocabulary(db, { show: "due" })).toEqual([]);
  });

  it("collects the tags in use", async () => {
    await seedConcept();
    expect(await collectTags(db)).toContain("home");
  });

  it("counts what is stored", async () => {
    await seedConcept();

    const counts = await vocabularyCounts(db);
    // 空气 exists only as the target of a relationship, with no entry of its own,
    // so it is a placeholder and not part of the vocabulary count.
    expect(counts.concepts).toBe(1);
    expect(counts.byLanguage.zh).toBe(1);
    expect(counts.byLanguage.ja).toBe(1);
    expect(counts.byLanguage.ko).toBe(0);
    expect(counts.examples).toBe(1);
    expect(counts.relationships).toBe(1);
  });
});

describe("concept detail", () => {
  it("returns entries, examples and relationships", async () => {
    await seedConcept();
    const rows = await listVocabulary(db);
    const aircon = rows.find((row) => row.concept.label === "air conditioner");
    expect(aircon).toBeDefined();

    const detail = await getConceptDetail(db, aircon!.concept.id);
    expect(detail).toBeDefined();
    expect(detail?.entries).toHaveLength(2);
    expect(detail?.examples).toHaveLength(1);
    expect(detail?.relationships).toHaveLength(1);
    expect(detail?.relationships[0]?.typeLabel).toBe("Related");
    expect(detail?.relationships[0]?.outgoing).toBe(true);
    expect(detail?.relationships[0]?.other?.label).toBe("空气");
  });

  it("returns undefined for an unknown concept", async () => {
    expect(await getConceptDetail(db, "cpt_missing")).toBeUndefined();
  });
});

describe("editing a concept", () => {
  it("changes the label and tags", async () => {
    await seedConcept();
    const rows = await listVocabulary(db);
    const concept = rows.find((row) => row.concept.label === "air conditioner")!.concept;

    // A fixed clock a minute after the seed, so the timestamp check never races the real clock.
    const later = new Date(new Date(concept.updatedAt).getTime() + 60_000);
    const result = await updateConcept(
      db,
      concept.id,
      { label: "aircon", tags: ["home", "home", " appliances "] },
      { clock: () => later },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.label).toBe("aircon");
    expect(result.value.tags).toEqual(["home", "appliances"]);
    expect(result.value.updatedAt).toBe(later.toISOString());
  });

  it("rejects an empty label and leaves the record alone", async () => {
    await seedConcept();
    const rows = await listVocabulary(db);
    const concept = rows.find((row) => row.concept.label === "air conditioner")!.concept;

    const result = await updateConcept(db, concept.id, { label: "  " });
    expect(result.ok).toBe(false);

    const after = await listVocabulary(db);
    expect(after.some((row) => row.concept.label === "air conditioner")).toBe(true);
  });

  it("rejects an unknown concept", async () => {
    const result = await updateConcept(db, "cpt_missing", { label: "x" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-DB-001");
    }
  });
});

describe("editing a language entry", () => {
  it("changes the written form, reading and meaning", async () => {
    await seedConcept();
    const rows = await listVocabulary(db);
    const aircon = rows.find((row) => row.concept.label === "air conditioner")!;
    const zh = aircon.entries.find((entry) => entry.language === "zh")!;

    const result = await updateEntry(db, zh.id, {
      reading: "kōng tiáo",
      meaning: "air conditioning unit",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.reading).toBe("kōng tiáo");
    expect(result.value.meaning).toBe("air conditioning unit");
    expect(result.value.writtenForm).toBe("空调");
  });

  it("rejects emptying the written form", async () => {
    await seedConcept();
    const rows = await listVocabulary(db);
    const zh = rows
      .find((row) => row.concept.label === "air conditioner")!
      .entries.find((entry) => entry.language === "zh")!;

    const result = await updateEntry(db, zh.id, { writtenForm: "   " });
    expect(result.ok).toBe(false);
  });

  it("rejects an unknown entry", async () => {
    const result = await updateEntry(db, "ent_missing", { meaning: "x" });
    expect(result.ok).toBe(false);
  });
});

describe("examples per language", () => {
  it("appends with an increasing position on the same entry", async () => {
    await seedConcept();
    const rows = await listVocabulary(db);
    const zh = rows
      .find((row) => row.concept.label === "air conditioner")!
      .entries.find((entry) => entry.language === "zh")!;

    const first = await addExample(db, zh.id, { text: "开空调吧。", translation: "Turn it on." }, { idSource: ids });
    const second = await addExample(db, zh.id, { text: "空调很吵。", translation: "It is loud." }, { idSource: ids });

    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.value.position).toBe(1);
    expect(second.value.position).toBe(2);
    expect(first.value.languageEntryId).toBe(zh.id);
  });

  it("keeps examples attached to their own language entry", async () => {
    await seedConcept();
    const rows = await listVocabulary(db);
    const aircon = rows.find((row) => row.concept.label === "air conditioner")!;
    const zh = aircon.entries.find((entry) => entry.language === "zh")!;
    const ja = aircon.entries.find((entry) => entry.language === "ja")!;

    await addExample(db, ja.id, { text: "エアコンをつけて。", translation: "Turn on the aircon." }, { idSource: ids });

    const detail = await getConceptDetail(db, aircon.concept.id);
    const forJa = detail?.examples.filter((example) => example.languageEntryId === ja.id) ?? [];
    const forZh = detail?.examples.filter((example) => example.languageEntryId === zh.id) ?? [];

    expect(forJa).toHaveLength(1);
    expect(forZh).toHaveLength(1);
  });

  it("rejects an empty example and an unknown entry", async () => {
    await seedConcept();
    const rows = await listVocabulary(db);
    const zh = rows
      .find((row) => row.concept.label === "air conditioner")!
      .entries.find((entry) => entry.language === "zh")!;

    expect((await addExample(db, zh.id, { text: "   " })).ok).toBe(false);
    expect((await addExample(db, "ent_missing", { text: "hi" })).ok).toBe(false);
  });

  it("archives an example without deleting it", async () => {
    await seedConcept();
    const rows = await listVocabulary(db);
    const aircon = rows.find((row) => row.concept.label === "air conditioner")!;

    const detail = await getConceptDetail(db, aircon.concept.id);
    const example = detail!.examples[0]!;

    await removeExample(db, example.id);

    const after = await getConceptDetail(db, aircon.concept.id);
    expect(after?.examples.filter((item) => item.id === example.id && item.archivedAt === undefined)).toHaveLength(0);

    const stored = await db.run((stores) => stores.examples.find(example.id));
    expect(stored?.archivedAt).toBeDefined();
  });
});

describe("grouping vocabulary", () => {
  const AT = "2026-10-12T09:00:00.000Z";
  function row(id: string, label: string, zh: string, tags: string[], status: ConceptWithEntries["status"] = "new"): ConceptWithEntries {
    return {
      concept: { id, label, notes: "", tags, createdAt: AT, updatedAt: AT },
      entries: [
        { id: `${id}-zh`, conceptId: id, language: "zh", writtenForm: zh, reading: "", meaning: label, notes: "", createdAt: AT, updatedAt: AT },
      ],
      status,
      due: true,
    };
  }
  const rows = [
    row("a", "school", "学校", ["school"], "review"),
    row("b", "student", "学生", ["school", "people"], "learning"),
    row("c", "life", "生活", [], "relearning"),
    row("d", "tea", "茶", ["drink"]),
  ];

  it("puts a word under each of its tags, untagged last", () => {
    const groups = groupVocabulary(rows, "tag");
    expect(groups.map((group) => group.title)).toEqual(["drink", "people", "school", "No tag"]);
    expect(groups.find((group) => group.title === "school")?.rows.map((r) => r.concept.id)).toEqual(["a", "b"]);
  });

  it("groups by review status in learning order, relearning with learning", () => {
    const groups = groupVocabulary(rows, "status");
    expect(groups.map((group) => [group.title, group.rows.length])).toEqual([
      ["New", 1],
      ["Learning", 2],
      ["Review", 1],
    ]);
  });

  it("groups words that share a character, largest first, loners last", () => {
    const groups = groupVocabulary(rows, "character");
    expect(groups.map((group) => group.title)).toEqual(["学", "生", "No shared character"]);
    expect(groups[1]?.rows.map((r) => r.concept.id).sort()).toEqual(["b", "c"]);
    expect(groups[2]?.rows.map((r) => r.concept.id)).toEqual(["d"]);
  });

  it("returns one group when not grouping", () => {
    expect(groupVocabulary(rows, "none")).toHaveLength(1);
  });
});

describe("ordering examples", () => {
  it("moves an example among its entry's live examples and keeps the order", async () => {
    await db.run(async (stores) => {
      await stores.concepts.put({ id: "cpt_x", label: "x", notes: "", tags: [], createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
      await stores.languageEntries.put({
        id: "ent_x",
        conceptId: "cpt_x",
        language: "zh",
        writtenForm: "茶",
        reading: "",
        meaning: "",
        notes: "",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      });
    });
    const a = await addExample(db, "ent_x", { text: "一" });
    const b = await addExample(db, "ent_x", { text: "二" });
    const c = await addExample(db, "ent_x", { text: "三" });
    if (!a.ok || !b.ok || !c.ok) throw new Error("seed failed");
    await removeExample(db, a.value.id);

    await moveExample(db, c.value.id, -1);
    let detail = await getConceptDetail(db, "cpt_x");
    expect(detail?.examples.map((example) => example.text)).toEqual(["三", "二"]);

    await moveExample(db, c.value.id, -1);
    detail = await getConceptDetail(db, "cpt_x");
    expect(detail?.examples.map((example) => example.text)).toEqual(["三", "二"]);
  });
});

describe("tricky words", () => {
  it("lists entries forgotten three times or more, most lapses first", async () => {
    await seedConcept();
    const states = await db.read((stores) => stores.reviewStates.all());
    expect(states.length).toBeGreaterThanOrEqual(2);
    await db.run((stores) =>
      stores.reviewStates.putMany([
        { ...states[0]!, lapses: 3 },
        { ...states[1]!, lapses: 2 },
      ]),
    );

    const tricky = await listTrickyWords(db);
    expect(tricky.map((row) => row.entry.id)).toEqual([states[0]!.languageEntryId]);
    expect((await listVocabulary(db, { show: "tricky" })).length).toBe(1);
  });
});

