import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import {
  archiveCaptureItem,
  countCaptureItems,
  createCaptureItem,
  createCaptureItems,
  createNewCaptureItems,
  listCaptureItems,
  normalizeTags,
  restoreCaptureItem,
  splitDuplicateCaptures,
  updateCaptureItem,
} from "@/application/capture";
import type { CaptureItem, LanguageEntry } from "@/domain/entities";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

let name: string;
let db: LexiDatabase;

const EARLY = () => new Date("2026-10-11T09:00:00.000Z");
const LATE = () => new Date("2026-10-12T09:00:00.000Z");

let counter = 0;
const ids = () => `uuid-${++counter}`;

beforeEach(async () => {
  counter = 0;
  name = `lexi-capture-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(name);
});

async function add(sourceText: string, extra: { notes?: string; tags?: string[] } = {}) {
  const result = await createCaptureItem(db, { sourceText, ...extra }, { clock: EARLY, idSource: ids });
  if (!result.ok) throw new Error("fixture capture failed");
  return result.value;
}

describe("normalizeTags", () => {
  it("trims, drops empties and removes duplicates", () => {
    expect(normalizeTags([" home ", "", "home", "hsk4", "   "])).toEqual(["home", "hsk4"]);
  });

  it("returns an empty list for no tags", () => {
    expect(normalizeTags()).toEqual([]);
  });
});

describe("createCaptureItem", () => {
  it("persists a capture item with a stable id and timestamps", async () => {
    const item = await add("空调");

    expect(item.sourceText).toBe("空调");
    expect(item.language).toBe("zh");
    expect(item.status).toBe("captured");
    expect(item.batchId).toBeNull();
    expect(item.createdAt).toBe("2026-10-11T09:00:00.000Z");
    expect(item.updatedAt).toBe(item.createdAt);
    expect(item.id).toBe("cap_uuid-1");

    const stored = await listCaptureItems(db);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.id).toBe(item.id);
  });

  it("trims the text and normalises the tags", async () => {
    const item = await createCaptureItem(
      db,
      { sourceText: "  排队  ", notes: "  queue  ", tags: [" daily ", "daily", ""] },
      { clock: EARLY, idSource: ids },
    );
    expect(item.ok).toBe(true);
    if (!item.ok) return;
    expect(item.value.sourceText).toBe("排队");
    expect(item.value.notes).toBe("queue");
    expect(item.value.tags).toEqual(["daily"]);
  });

  it("rejects empty text", async () => {
    const result = await createCaptureItem(db, { sourceText: "   " }, { clock: EARLY, idSource: ids });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-JSON-001");
    }
    expect(await countCaptureItems(db)).toBe(0);
  });

  it("does not need a multilingual card", async () => {
    const item = await add("顺便", { tags: ["connector"] });
    expect(item.notes).toBe("");
    expect(await countCaptureItems(db)).toBe(1);
  });
});

describe("listCaptureItems", () => {
  it("returns the newest capture first", async () => {
    await createCaptureItem(db, { sourceText: "first" }, { clock: EARLY, idSource: ids });
    await createCaptureItem(db, { sourceText: "second" }, { clock: LATE, idSource: ids });

    const items = await listCaptureItems(db);
    expect(items.map((item) => item.sourceText)).toEqual(["second", "first"]);
  });

  it("matches the text, the notes and the tags", async () => {
    await add("空调", { tags: ["home"] });
    await add("排队", { notes: "in a queue at the bank" });

    expect((await listCaptureItems(db, { query: "空调" })).length).toBe(1);
    expect((await listCaptureItems(db, { query: "queue" })).length).toBe(1);
    expect((await listCaptureItems(db, { query: "home" })).length).toBe(1);
    expect((await listCaptureItems(db, { query: "nothing" })).length).toBe(0);
  });

  it("filters by status", async () => {
    const first = await add("空调");
    await add("排队");

    await archiveCaptureItem(db, first.id, { clock: LATE });

    expect((await listCaptureItems(db, { status: "captured" })).length).toBe(1);
    expect((await listCaptureItems(db, { status: "archived" })).length).toBe(1);
    expect((await listCaptureItems(db, { status: "all" })).length).toBe(1);
    expect((await listCaptureItems(db, { status: "all", includeArchived: true })).length).toBe(2);
  });
});

describe("updateCaptureItem", () => {
  it("edits the text, notes and tags and bumps the update time", async () => {
    const item = await add("空调");

    const updated = await updateCaptureItem(
      db,
      item.id,
      { sourceText: "空调机", notes: "air conditioner unit", tags: ["home", "hsk4"] },
      { clock: LATE },
    );

    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.value.sourceText).toBe("空调机");
    expect(updated.value.notes).toBe("air conditioner unit");
    expect(updated.value.tags).toEqual(["home", "hsk4"]);
    expect(updated.value.createdAt).toBe(item.createdAt);
    expect(updated.value.updatedAt).toBe("2026-10-12T09:00:00.000Z");
  });

  it("leaves untouched fields alone", async () => {
    const item = await add("排队", { notes: "keep me", tags: ["daily"] });

    const updated = await updateCaptureItem(db, item.id, { sourceText: "排队等候" }, { clock: LATE });

    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.value.notes).toBe("keep me");
    expect(updated.value.tags).toEqual(["daily"]);
  });

  it("rejects an unknown id", async () => {
    const result = await updateCaptureItem(db, "cap_missing", { sourceText: "x" }, { clock: LATE });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-DB-001");
    }
  });

  it("rejects emptying the text and keeps the stored value", async () => {
    const item = await add("空调");
    const result = await updateCaptureItem(db, item.id, { sourceText: "  " }, { clock: LATE });

    expect(result.ok).toBe(false);
    const stored = await listCaptureItems(db);
    expect(stored[0]?.sourceText).toBe("空调");
  });
});

describe("archive and restore", () => {
  it("archives without deleting", async () => {
    const item = await add("收拾");

    const archived = await archiveCaptureItem(db, item.id, { clock: LATE });
    expect(archived.ok).toBe(true);
    if (!archived.ok) return;
    expect(archived.value.status).toBe("archived");
    expect(archived.value.archivedAt).toBe("2026-10-12T09:00:00.000Z");

    expect((await listCaptureItems(db, { includeArchived: true })).length).toBe(1);
    expect((await listCaptureItems(db)).length).toBe(0);
  });

  it("restores an archived item with its fields intact", async () => {
    const item = await add("收拾", { notes: "tidy up", tags: ["daily"] });
    await archiveCaptureItem(db, item.id, { clock: LATE });

    const restored = await restoreCaptureItem(db, item.id, { clock: LATE });
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.archivedAt).toBeUndefined();
    expect(restored.value.status).toBe("captured");
    expect(restored.value.notes).toBe("tidy up");
    expect(restored.value.tags).toEqual(["daily"]);
    expect((await listCaptureItems(db)).length).toBe(1);
  });

  it("rejects archiving an unknown id", async () => {
    const result = await archiveCaptureItem(db, "cap_missing", { clock: LATE });
    expect(result.ok).toBe(false);
  });

  it("creates multiple capture items at once", async () => {
    const drafts = [
      { sourceText: "苹果", notes: "fruit", tags: ["food"] },
      { sourceText: "香蕉", notes: "fruit", tags: ["food"] },
      { sourceText: "橘子", notes: "fruit", tags: ["food"] },
    ];
    const result = await createCaptureItems(db, drafts, { clock: EARLY, idSource: ids });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value).toHaveLength(3);
    expect(result.value.map((item) => item.sourceText)).toEqual(["苹果", "香蕉", "橘子"]);
    expect(result.value.every((item) => item.status === "captured")).toBe(true);

    const listed = await listCaptureItems(db);
    expect(listed).toHaveLength(3);
  });
});

const AT = "2026-10-11T09:00:00.000Z";

function captureOf(sourceText: string, extra: Partial<CaptureItem> = {}): CaptureItem {
  return {
    id: `cap-${sourceText}`,
    sourceText,
    language: "zh",
    notes: "",
    tags: [],
    status: "captured",
    batchId: null,
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
}

function entryOf(writtenForm: string, extra: Partial<LanguageEntry> = {}): LanguageEntry {
  return {
    id: `ent-${writtenForm}`,
    conceptId: `con-${writtenForm}`,
    language: "zh",
    writtenForm,
    reading: "",
    meaning: "",
    notes: "",
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
}

describe("splitDuplicateCaptures", () => {
  const drafts = (...texts: string[]) => texts.map((sourceText) => ({ sourceText }));

  it("keeps words that are new everywhere", () => {
    const { fresh, skipped } = splitDuplicateCaptures(drafts("空调", "冰箱"), [], []);
    expect(fresh.map((draft) => draft.sourceText)).toEqual(["空调", "冰箱"]);
    expect(skipped).toEqual([]);
  });

  it("names why each double was skipped", () => {
    const captures = [
      captureOf("空调"),
      captureOf("冰箱", { status: "converted" }),
      captureOf("洗衣机", { status: "archived", archivedAt: AT }),
    ];
    const entries = [entryOf("电视")];

    const { fresh, skipped } = splitDuplicateCaptures(
      drafts("空调", "冰箱", "洗衣机", "电视", "沙发", "沙发"),
      captures,
      entries,
    );

    expect(fresh.map((draft) => draft.sourceText)).toEqual(["沙发"]);
    expect(skipped).toEqual([
      { sourceText: "空调", reason: "inbox" },
      { sourceText: "冰箱", reason: "added" },
      { sourceText: "洗衣机", reason: "archived" },
      { sourceText: "电视", reason: "vocabulary" },
      { sourceText: "沙发", reason: "repeated" },
    ]);
  });

  it("compares trimmed text", () => {
    const { fresh, skipped } = splitDuplicateCaptures(drafts("  空调 "), [captureOf("空调")], []);
    expect(fresh).toEqual([]);
    expect(skipped).toEqual([{ sourceText: "空调", reason: "inbox" }]);
  });

  it("prefers a live capture over an archived one with the same text", () => {
    const captures = [
      captureOf("空调", { id: "old", status: "archived", archivedAt: AT }),
      captureOf("空调", { id: "new" }),
    ];
    expect(splitDuplicateCaptures(drafts("空调"), captures, []).skipped).toEqual([
      { sourceText: "空调", reason: "inbox" },
    ]);
  });

  it("ignores archived entries and other languages", () => {
    const entries = [entryOf("学习", { archivedAt: AT }), entryOf("学習", { language: "ja" })];
    const { fresh } = splitDuplicateCaptures(drafts("学习", "学習"), [], entries);
    expect(fresh).toHaveLength(2);
  });
});

describe("createNewCaptureItems", () => {
  it("saves only new words and reports the doubles", async () => {
    await add("空调");
    await db.run((stores) => stores.languageEntries.put(entryOf("电视")));

    const result = await createNewCaptureItems(
      db,
      [{ sourceText: "空调" }, { sourceText: "电视" }, { sourceText: "冰箱" }],
      { clock: LATE, idSource: ids },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.created.map((item) => item.sourceText)).toEqual(["冰箱"]);
    expect(result.value.skipped).toEqual([
      { sourceText: "空调", reason: "inbox" },
      { sourceText: "电视", reason: "vocabulary" },
    ]);
    expect((await listCaptureItems(db)).map((item) => item.sourceText).sort()).toEqual(["冰箱", "空调"]);
  });

  it("writes nothing when every word is a double", async () => {
    await add("空调");
    const result = await createNewCaptureItems(db, [{ sourceText: "空调" }], { clock: LATE, idSource: ids });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.created).toEqual([]);
    expect(await countCaptureItems(db)).toBe(1);
  });
});
