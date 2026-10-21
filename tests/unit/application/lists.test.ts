import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import {
  addToList,
  archiveList,
  createList,
  getListDetail,
  listConceptIds,
  listLists,
  listsForConcept,
  moveInList,
  removeFromList,
  restoreList,
  updateList,
} from "@/application/lists";
import { exportBackup, restoreBackup } from "@/application/backup";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

const AT = "2026-10-21T09:00:00.000Z";
const clock = () => new Date(AT);
let counter = 0;
const idSource = () => `id-${++counter}`;

let name: string;
let db: LexiDatabase;

beforeEach(async () => {
  counter = 0;
  name = `lexi-lists-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name });
  await db.run(async (stores) => {
    for (const [id, form] of [
      ["cpt_a", "茶"],
      ["cpt_b", "水"],
      ["cpt_c", "饭"],
    ] as const) {
      await stores.concepts.put({ id, label: form, notes: "", tags: [], createdAt: AT, updatedAt: AT });
      await stores.languageEntries.put({
        id: `ent_${id}`,
        conceptId: id,
        language: "zh",
        writtenForm: form,
        reading: "",
        meaning: "",
        notes: "",
        createdAt: AT,
        updatedAt: AT,
      });
    }
  });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(name);
});

async function newList(listName = "Food") {
  const result = await createList(db, { name: listName }, { clock, idSource });
  if (!result.ok) throw new Error("could not create list");
  return result.value;
}

describe("lists", () => {
  it("creates a list and refuses an empty or repeated name", async () => {
    const list = await newList();
    expect(list.name).toBe("Food");
    expect((await createList(db, { name: "  " })).ok).toBe(false);
    const repeated = await createList(db, { name: "food" });
    expect(repeated.ok).toBe(false);
    if (!repeated.ok) expect(repeated.issues[0]!.message).toMatch(/already have/);
  });

  it("adds words once, in order, and counts them with what is due", async () => {
    const list = await newList();
    expect(await addToList(db, list.id, ["cpt_b", "cpt_a"])).toBe(2);
    expect(await addToList(db, list.id, ["cpt_a", "cpt_c"])).toBe(1);

    const detail = await getListDetail(db, list.id);
    expect(detail?.members.map((member) => member.concept.id)).toEqual(["cpt_b", "cpt_a", "cpt_c"]);

    const [summary] = await listLists(db, { clock });
    expect(summary).toMatchObject({ size: 3, due: 3 });
  });

  it("reorders and removes members", async () => {
    const list = await newList();
    await addToList(db, list.id, ["cpt_a", "cpt_b", "cpt_c"]);
    await moveInList(db, list.id, "cpt_c", -1);
    expect(await listConceptIds(db, list.id)).toEqual(["cpt_a", "cpt_c", "cpt_b"]);
    await moveInList(db, list.id, "cpt_a", -1);
    expect(await listConceptIds(db, list.id)).toEqual(["cpt_a", "cpt_c", "cpt_b"]);
    await removeFromList(db, list.id, "cpt_c");
    expect(await listConceptIds(db, list.id)).toEqual(["cpt_a", "cpt_b"]);
  });

  it("leaves archived words out of the list", async () => {
    const list = await newList();
    await addToList(db, list.id, ["cpt_a", "cpt_b"]);
    await db.run((stores) => stores.concepts.archive("cpt_a", AT));
    const detail = await getListDetail(db, list.id);
    expect(detail?.members.map((member) => member.concept.id)).toEqual(["cpt_b"]);
    const [summary] = await listLists(db, { clock });
    expect(summary?.size).toBe(1);
  });

  it("renames, archives and restores a list", async () => {
    const list = await newList();
    expect((await updateList(db, list.id, { name: "Meals", description: "lunch" })).ok).toBe(true);
    await archiveList(db, list.id, { clock });
    expect(await listLists(db)).toHaveLength(0);
    await restoreList(db, list.id);
    const [summary] = await listLists(db);
    expect(summary?.list).toMatchObject({ name: "Meals", description: "lunch" });
  });

  it("reports which lists hold a word", async () => {
    const food = await newList("Food");
    await newList("Drinks");
    await addToList(db, food.id, ["cpt_a"]);
    const memberships = await listsForConcept(db, "cpt_a");
    expect(memberships.map((entry) => [entry.list.name, entry.member])).toEqual([
      ["Drinks", false],
      ["Food", true],
    ]);
  });

  it("keeps membership and order through backup and restore", async () => {
    const list = await newList();
    await addToList(db, list.id, ["cpt_c", "cpt_a"]);
    const backup = await exportBackup(db);
    await restoreBackup(db, backup, "replace");
    expect(await listConceptIds(db, list.id)).toEqual(["cpt_c", "cpt_a"]);
  });
});
