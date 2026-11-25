import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import {
  archiveList,
  createList,
  importWordList,
  listConceptIds,
  listLists,
  matchPastedWords,
  sendMissingToInbox,
} from "@/application/lists";
import { applyEnrichment } from "@/application/enrichment";
import { createCaptureItem } from "@/application/capture";
import { exportBackup, restoreBackup } from "@/application/backup";
import { parseBackup } from "@/domain/backup";
import { ENRICHMENT_FORMAT, ENRICHMENT_VERSION, parseEnrichmentResponse } from "@/domain/enrichment";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";
import type { CaptureItem } from "@/domain/entities";

const AT = "2026-11-25T09:00:00.000Z";
const clock = () => new Date(AT);
let counter = 0;
const idSource = () => `id-${++counter}`;

let name: string;
let db: LexiDatabase;

beforeEach(async () => {
  counter = 0;
  name = `lexi-list-inbox-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name });
  await db.run(async (stores) => {
    await stores.concepts.put({ id: "cpt_tea", label: "tea", notes: "", tags: [], createdAt: AT, updatedAt: AT });
    await stores.languageEntries.put({
      id: "ent_tea",
      conceptId: "cpt_tea",
      language: "zh",
      writtenForm: "茶",
      reading: "chá",
      meaning: "tea",
      notes: "",
      createdAt: AT,
      updatedAt: AT,
    });
  });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(name);
});

async function newList(listName = "HSK 3.0 Level 4") {
  const result = await createList(db, { name: listName }, { clock, idSource });
  if (!result.ok) throw new Error("could not create list");
  return result.value;
}

async function captures(): Promise<CaptureItem[]> {
  return db.read((stores) => stores.captureItems.all({ includeArchived: true }));
}

/** Enriches the given captures with a minimal Chinese-only result each. */
async function enrich(items: readonly CaptureItem[]) {
  const parsed = parseEnrichmentResponse(
    {
      format: ENRICHMENT_FORMAT,
      schemaVersion: ENRICHMENT_VERSION,
      results: items.map((item) => ({
        captureId: item.id,
        label: item.sourceText,
        entries: [{ language: "zh", writtenForm: item.sourceText, reading: "x", meaning: item.sourceText }],
      })),
    },
    new Set(items.map((item) => item.id)),
  );
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  const applied = await applyEnrichment(db, parsed.value, { clock, idSource });
  if (!applied.ok) throw new Error(JSON.stringify(applied.issues));
  return applied.value;
}

describe("sending missing words to the Inbox", () => {
  it("captures the Chinese words it is given, each remembering the list", async () => {
    const list = await newList();
    const match = await matchPastedWords(db, list.id, "茶 chá\n爱情 àiqíng\n安排 ānpái\nたべる 사랑");
    expect(match.missing).toEqual(["爱情", "安排", "たべる", "사랑"]);

    const sent = await sendMissingToInbox(db, list.id, match.missing, { clock, idSource });
    expect(sent.ok && sent.value).toEqual({ created: 2, linked: 0, skipped: {}, notChinese: ["たべる", "사랑"] });

    const stored = await captures();
    expect(stored.map((item) => [item.sourceText, item.status, item.listIds])).toEqual([
      ["爱情", "captured", [list.id]],
      ["安排", "captured", [list.id]],
    ]);
  });

  it("links a word already waiting in the Inbox instead of capturing it twice", async () => {
    const list = await newList();
    await createCaptureItem(db, { sourceText: "爱情" }, { clock, idSource });

    const first = await sendMissingToInbox(db, list.id, ["爱情", "安排"], { clock, idSource });
    expect(first.ok && first.value).toMatchObject({ created: 1, linked: 1 });

    // Sending the same words again changes nothing.
    const again = await sendMissingToInbox(db, list.id, ["爱情", "安排"], { clock, idSource });
    expect(again.ok && again.value).toMatchObject({ created: 0, linked: 0 });
    const stored = await captures();
    expect(stored).toHaveLength(2);
    expect(stored.every((item) => item.listIds?.length === 1)).toBe(true);
  });

  it("counts words that are already in the vocabulary", async () => {
    const list = await newList();
    const sent = await sendMissingToInbox(db, list.id, ["茶"], { clock, idSource });
    expect(sent.ok && sent.value).toMatchObject({ created: 0, skipped: { vocabulary: 1 } });
  });

  it("refuses an archived list and writes nothing", async () => {
    const list = await newList();
    await archiveList(db, list.id, { clock });
    const sent = await sendMissingToInbox(db, list.id, ["爱情"], { clock, idSource });
    expect(sent.ok).toBe(false);
    expect(await captures()).toHaveLength(0);
  });
});

describe("enriching words sent from a list", () => {
  it("adds each new word to its list, after the words already there", async () => {
    const list = await newList();
    const tea = await matchPastedWords(db, list.id, "茶");
    await db.run((stores) =>
      stores.listMemberships.putMany([{ listId: list.id, targetId: tea.conceptIds[0]!, targetType: "concept", position: 0 }]),
    );
    await sendMissingToInbox(db, list.id, ["爱情", "安排"], { clock, idSource });

    const applied = await enrich(await captures());
    expect(applied.listMemberships).toBe(2);

    const members = await listConceptIds(db, list.id);
    expect(members).toHaveLength(3);
    expect(members[0]).toBe("cpt_tea");
    const forms = await db.read(async (stores) =>
      Promise.all(members.slice(1).map(async (id) => (await stores.languageEntries.where("byConcept", id))[0]?.writtenForm)),
    );
    expect(forms).toEqual(["爱情", "安排"]);
  });

  it("skips a list archived since the words were sent", async () => {
    const list = await newList();
    await sendMissingToInbox(db, list.id, ["爱情"], { clock, idSource });
    await archiveList(db, list.id, { clock });

    const applied = await enrich(await captures());
    expect(applied.capturesConverted).toBe(1);
    expect(applied.listMemberships).toBe(0);
  });

  it("leaves words captured without a list out of every list", async () => {
    const list = await newList();
    await createCaptureItem(db, { sourceText: "爱情" }, { clock, idSource });
    const applied = await enrich(await captures());
    expect(applied.listMemberships).toBe(0);
    expect(await listConceptIds(db, list.id)).toEqual([]);
  });
});

describe("backup", () => {
  it("keeps the list a waiting capture will join", async () => {
    const list = await newList();
    await sendMissingToInbox(db, list.id, ["爱情"], { clock, idSource });

    const backup = await exportBackup(db, { clock });
    const reparsed = parseBackup(JSON.parse(JSON.stringify(backup)));
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    await restoreBackup(db, reparsed.value, "replace");

    expect((await captures())[0]?.listIds).toEqual([list.id]);
  });
});

describe("importing a word list in one step", () => {
  const PASTE = "1. 茶 chá tea\n2. 爱情 àiqíng love\n3. 安排 ānpái arrange\n4. たべる";

  it("creates the list, adds known words, and sends the rest to the Inbox", async () => {
    const result = await importWordList(db, { newListName: " HSK 3.0 Level 4 " }, PASTE, { clock, idSource });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.list.name).toBe("HSK 3.0 Level 4");
    expect(result.value.listCreated).toBe(true);
    expect(result.value.added).toEqual(["cpt_tea"]);
    expect(result.value.inbox).toMatchObject({ created: 2, linked: 0, notChinese: ["たべる"] });

    expect(await listConceptIds(db, result.value.list.id)).toEqual(["cpt_tea"]);
    expect((await captures()).map((item) => [item.sourceText, item.listIds])).toEqual([
      ["爱情", [result.value.list.id]],
      ["安排", [result.value.list.id]],
    ]);
  });

  it("changes nothing when the same paste is imported into the same list again", async () => {
    const first = await importWordList(db, { newListName: "HSK 3.0 Level 4" }, PASTE, { clock, idSource });
    if (!first.ok) throw new Error("first import failed");
    const again = await importWordList(db, { listId: first.value.list.id }, PASTE, { clock, idSource });
    expect(again.ok && again.value).toMatchObject({ added: [], alreadyInList: 1, inbox: { created: 0, linked: 0 } });
    expect(await captures()).toHaveLength(2);
  });

  it("refuses a new list whose name is taken, and writes nothing", async () => {
    await newList("HSK 3.0 Level 4");
    const result = await importWordList(db, { newListName: "hsk 3.0 level 4" }, PASTE, { clock, idSource });
    expect(result.ok).toBe(false);
    expect(await captures()).toHaveLength(0);
    expect(await listLists(db)).toHaveLength(1);
  });

  it("refuses a paste with no Chinese, Japanese or Korean words", async () => {
    const result = await importWordList(db, { newListName: "Empty" }, "1. love 2. arrange", { clock, idSource });
    expect(result.ok).toBe(false);
    expect(await listLists(db)).toHaveLength(0);
  });

  it("refuses an archived list", async () => {
    const list = await newList();
    await archiveList(db, list.id, { clock });
    const result = await importWordList(db, { listId: list.id }, PASTE, { clock, idSource });
    expect(result.ok).toBe(false);
    expect(await captures()).toHaveLength(0);
  });

  it("enriching the imported words completes the list", async () => {
    const result = await importWordList(db, { newListName: "HSK 3.0 Level 4" }, PASTE, { clock, idSource });
    if (!result.ok) throw new Error("import failed");
    await enrich(await captures());
    expect(await listConceptIds(db, result.value.list.id)).toHaveLength(3);
  });
});
