import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import {
  addConceptsToList,
  addTagToConcepts,
  archiveConcepts,
  bulkChangeSize,
  removeTagFromConcepts,
  restoreConcepts,
  undoBulkChange,
} from "@/application/bulk";
import { addToList, createList, listConceptIds } from "@/application/lists";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

const AT = "2026-10-21T09:00:00.000Z";
const LATER = "2026-10-21T10:00:00.000Z";
const clock = () => new Date(LATER);

let name: string;
let db: LexiDatabase;

beforeEach(async () => {
  name = `lexi-bulk-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name });
  await db.run(async (stores) => {
    for (const [id, tags] of [
      ["cpt_a", ["food"]],
      ["cpt_b", []],
      ["cpt_c", ["food", "hsk1"]],
    ] as const) {
      await stores.concepts.put({ id, label: id, notes: "", tags: [...tags], createdAt: AT, updatedAt: AT });
    }
  });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(name);
});

async function concept(id: string) {
  return db.read((stores) => stores.concepts.find(id));
}

describe("archiving many words", () => {
  it("archives the live ones in one go and undoes them together", async () => {
    await db.run((stores) => stores.concepts.archive("cpt_c", AT));

    const change = await archiveConcepts(db, ["cpt_a", "cpt_b", "cpt_c", "cpt_a"], { clock });
    expect(change).toEqual({ kind: "archive", conceptIds: ["cpt_a", "cpt_b"] });
    expect((await concept("cpt_a"))?.archivedAt).toBe(LATER);
    // Already archived before the batch, so it keeps its own date and stays archived after the undo.
    expect((await concept("cpt_c"))?.archivedAt).toBe(AT);

    await undoBulkChange(db, change, { clock });
    expect((await concept("cpt_a"))?.archivedAt).toBeUndefined();
    expect((await concept("cpt_b"))?.archivedAt).toBeUndefined();
    expect((await concept("cpt_c"))?.archivedAt).toBe(AT);
  });

  it("restores archived words and can archive them again", async () => {
    await archiveConcepts(db, ["cpt_a", "cpt_b"], { clock });
    const change = await restoreConcepts(db, ["cpt_a", "cpt_b", "cpt_c"]);
    expect(change).toEqual({ kind: "restore", conceptIds: ["cpt_a", "cpt_b"] });
    expect((await concept("cpt_a"))?.archivedAt).toBeUndefined();

    await undoBulkChange(db, change, { clock });
    expect((await concept("cpt_a"))?.archivedAt).toBe(LATER);
    expect((await concept("cpt_c"))?.archivedAt).toBeUndefined();
  });
});

describe("tagging many words", () => {
  it("adds a tag only where it is missing, and the undo puts the old tags back", async () => {
    const result = await addTagToConcepts(db, ["cpt_a", "cpt_b", "cpt_c"], "  food ", { clock });
    if (!result.ok) throw new Error("tagging failed");
    expect(bulkChangeSize(result.value)).toBe(1);
    expect((await concept("cpt_b"))?.tags).toEqual(["food"]);
    expect((await concept("cpt_b"))?.updatedAt).toBe(LATER);
    expect((await concept("cpt_a"))?.updatedAt).toBe(AT);

    await undoBulkChange(db, result.value, { clock });
    expect((await concept("cpt_b"))?.tags).toEqual([]);
  });

  it("removes a tag and keeps the others", async () => {
    const result = await removeTagFromConcepts(db, ["cpt_a", "cpt_b", "cpt_c"], "food", { clock });
    if (!result.ok) throw new Error("untagging failed");
    expect(bulkChangeSize(result.value)).toBe(2);
    expect((await concept("cpt_c"))?.tags).toEqual(["hsk1"]);

    await undoBulkChange(db, result.value, { clock });
    expect((await concept("cpt_a"))?.tags).toEqual(["food"]);
    expect((await concept("cpt_c"))?.tags).toEqual(["food", "hsk1"]);
  });

  it("refuses a blank tag and changes nothing", async () => {
    const result = await addTagToConcepts(db, ["cpt_a"], "   ", { clock });
    expect(result.ok).toBe(false);
    expect((await concept("cpt_a"))?.tags).toEqual(["food"]);
  });
});

describe("adding many words to a list", () => {
  it("appends the new ones and the undo takes out only those", async () => {
    const created = await createList(db, { name: "Kitchen" });
    if (!created.ok) throw new Error("could not create list");
    const listId = created.value.id;
    await addToList(db, listId, ["cpt_b"]);

    const change = await addConceptsToList(db, listId, ["cpt_a", "cpt_b", "cpt_c"]);
    expect(change).toEqual({ kind: "list", listId, conceptIds: ["cpt_a", "cpt_c"] });
    expect(await listConceptIds(db, listId)).toEqual(["cpt_b", "cpt_a", "cpt_c"]);

    await undoBulkChange(db, change);
    expect(await listConceptIds(db, listId)).toEqual(["cpt_b"]);
  });
});
