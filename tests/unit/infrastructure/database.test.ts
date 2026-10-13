import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";
import { newReviewState } from "@/domain/review";
import {
  AT,
  CONCEPT,
  DUE,
  ENTRIES,
  ENTRY_JA,
  ENTRY_ZH,
  EXAMPLE_ZH,
  LATER,
  LIST,
  MEMBERSHIP,
} from "../../fixtures/vocabulary";

let name: string;
let db: LexiDatabase;

beforeEach(async () => {
  name = `lexi-test-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(name);
});

describe("records", () => {
  it("writes a concept and reads it back", async () => {
    await db.run((stores) => stores.concepts.put(CONCEPT));
    const found = await db.run((stores) => stores.concepts.find(CONCEPT.id));
    expect(found).toEqual(CONCEPT);
  });

  it("returns undefined for a missing record", async () => {
    const found = await db.run((stores) => stores.concepts.find("cpt_missing"));
    expect(found).toBeUndefined();
  });

  it("updates in place when the same id is written twice", async () => {
    await db.run((stores) => stores.concepts.put(CONCEPT));
    await db.run((stores) => stores.concepts.put({ ...CONCEPT, label: "green tea", updatedAt: LATER }));

    const all = await db.run((stores) => stores.concepts.all());
    expect(all).toHaveLength(1);
    expect(all[0]?.label).toBe("green tea");
  });

  it("writes a batch", async () => {
    await db.run((stores) => stores.languageEntries.putMany(ENTRIES));
    const all = await db.run((stores) => stores.languageEntries.all());
    expect(all).toHaveLength(3);
  });

  it("preserves timestamps exactly", async () => {
    await db.run((stores) => stores.concepts.put(CONCEPT));
    const found = await db.run((stores) => stores.concepts.find(CONCEPT.id));
    expect(found?.createdAt).toBe(AT);
    expect(found?.updatedAt).toBe(AT);
  });
});

describe("archive flags", () => {
  it("hides archived records by default", async () => {
    await db.run((stores) => stores.concepts.put(CONCEPT));
    await db.run((stores) => stores.concepts.archive(CONCEPT.id, LATER));

    expect(await db.run((stores) => stores.concepts.all())).toHaveLength(0);
    expect(await db.run((stores) => stores.concepts.all({ includeArchived: true }))).toHaveLength(1);
  });

  it("stamps the archive time and bumps the update time", async () => {
    await db.run((stores) => stores.concepts.put(CONCEPT));
    await db.run((stores) => stores.concepts.archive(CONCEPT.id, LATER));

    const archived = await db.run((stores) => stores.concepts.find(CONCEPT.id));
    expect(archived?.archivedAt).toBe(LATER);
    expect(archived?.updatedAt).toBe(LATER);
  });

  it("restores an archived record without losing its fields", async () => {
    await db.run((stores) => stores.concepts.put(CONCEPT));
    await db.run((stores) => stores.concepts.archive(CONCEPT.id, LATER));
    await db.run((stores) => stores.concepts.restore(CONCEPT.id));

    const restored = await db.run((stores) => stores.concepts.find(CONCEPT.id));
    expect(restored?.archivedAt).toBeUndefined();
    expect(restored?.label).toBe(CONCEPT.label);
    expect(restored?.tags).toEqual(CONCEPT.tags);
  });

  it("refuses to archive a record that does not exist", async () => {
    await expect(
      db.run((stores) => stores.concepts.archive("cpt_missing", LATER)),
    ).rejects.toThrow(/No record/);
  });

  it("counts only active records by default", async () => {
    await db.run((stores) => stores.concepts.putMany([
      CONCEPT,
      { ...CONCEPT, id: "cpt_other", label: "other" },
    ]));
    await db.run((stores) => stores.concepts.archive("cpt_other", LATER));

    expect(await db.run((stores) => stores.concepts.count())).toBe(1);
    expect(await db.run((stores) => stores.concepts.count({ includeArchived: true }))).toBe(2);
  });
});

describe("review states", () => {
  it("keys a state by its language entry", async () => {
    await db.run((stores) =>
      stores.reviewStates.putMany(ENTRIES.map((entry) => newReviewState(entry.id, DUE))),
    );

    const zh = await db.run((stores) => stores.reviewStates.find(ENTRY_ZH.id));
    const ja = await db.run((stores) => stores.reviewStates.find(ENTRY_JA.id));
    expect(zh?.languageEntryId).toBe(ENTRY_ZH.id);
    expect(ja?.languageEntryId).toBe(ENTRY_JA.id);
    expect(zh?.mastery).toBe(0);
  });

  it("reads only the states that exist", async () => {
    await db.run((stores) => stores.reviewStates.put(newReviewState(ENTRY_ZH.id, DUE)));

    const states = await db.run((stores) =>
      stores.reviewStates.forEntries([ENTRY_ZH.id, ENTRY_JA.id]),
    );
    expect(states.map((state) => state.languageEntryId)).toEqual([ENTRY_ZH.id]);
  });

  it("removes one state without touching the others", async () => {
    await db.run((stores) =>
      stores.reviewStates.putMany(ENTRIES.map((entry) => newReviewState(entry.id, DUE))),
    );
    await db.run((stores) => stores.reviewStates.remove(ENTRY_ZH.id));

    const all = await db.run((stores) => stores.reviewStates.all());
    expect(all).toHaveLength(2);
    expect(all.some((state) => state.languageEntryId === ENTRY_ZH.id)).toBe(false);
  });
});

describe("composite and legacy records", () => {
  it("stores list memberships under the list and target pair", async () => {
    await db.run((stores) => stores.lists.put(LIST));
    await db.run((stores) => stores.listMemberships.put(MEMBERSHIP));
    await db.run((stores) =>
      stores.listMemberships.put({
        listId: LIST.id,
        targetId: ENTRY_ZH.id,
        targetType: "languageEntry",
        position: 1,
      }),
    );

    const members = await db.run((stores) => stores.listMemberships.forList(LIST.id));
    expect(members).toHaveLength(2);
    expect(members.map((member) => member.position).sort()).toEqual([0, 1]);
  });

  it("removes a membership by its composite key", async () => {
    await db.run((stores) => stores.listMemberships.put(MEMBERSHIP));
    await db.run((stores) => stores.listMemberships.remove(MEMBERSHIP.listId, MEMBERSHIP.targetId));

    expect(await db.run((stores) => stores.listMemberships.forList(LIST.id))).toHaveLength(0);
  });

  it("keeps unmapped legacy columns", async () => {
    await db.run((stores) =>
      stores.legacyFieldSets.put({
        recordId: "legacy-17",
        source: "legacy-csv",
        fields: { "Column 12": "unmapped value", "Difficulty Rating (1-5)": "3" },
      }),
    );

    const found = await db.run((stores) => stores.legacyFieldSets.find("legacy-17"));
    expect(found?.fields["Column 12"]).toBe("unmapped value");
    expect(found?.fields["Difficulty Rating (1-5)"]).toBe("3");
  });

  it("stores examples against their language entry", async () => {
    await db.run((stores) => stores.examples.put(EXAMPLE_ZH));
    const all = await db.run((stores) => stores.examples.all());
    expect(all[0]?.languageEntryId).toBe(ENTRY_ZH.id);
  });
});

describe("transactions", () => {
  it("rolls the whole write back when the work throws", async () => {
    await db.run((stores) => stores.concepts.put(CONCEPT));

    await expect(
      db.run(async (stores) => {
        await stores.concepts.put({ ...CONCEPT, id: "cpt_rolled_back", label: "rolled back" });
        await stores.languageEntries.putMany(ENTRIES);
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    const all = await db.run((stores) => stores.concepts.all());
    expect(all).toHaveLength(1);
    expect(all[0]?.id).toBe(CONCEPT.id);
    expect(await db.run((stores) => stores.languageEntries.all())).toHaveLength(0);
  });

  it("commits a batch that succeeds", async () => {
    const written = await db.run(async (stores) => {
      await stores.concepts.put(CONCEPT);
      await stores.languageEntries.putMany(ENTRIES);
      await stores.reviewStates.putMany(ENTRIES.map((entry) => newReviewState(entry.id, DUE)));
      return stores.reviewStates.all();
    });

    expect(written).toHaveLength(3);
    expect(await db.run((stores) => stores.reviewStates.all())).toHaveLength(3);
  });

  it("empties every store on clear", async () => {
    await db.run(async (stores) => {
      await stores.concepts.put(CONCEPT);
      await stores.languageEntries.putMany(ENTRIES);
      await stores.reviewStates.put(newReviewState(ENTRY_ZH.id, DUE));
    });

    await db.clear();

    expect(await db.run((stores) => stores.concepts.all({ includeArchived: true }))).toHaveLength(0);
    expect(await db.run((stores) => stores.languageEntries.all())).toHaveLength(0);
    expect(await db.run((stores) => stores.reviewStates.all())).toHaveLength(0);
  });
});

describe("durability and isolation", () => {
  it("keeps data after the connection is closed and reopened", async () => {
    await db.run((stores) => stores.concepts.put(CONCEPT));
    db.close();

    const reopened = await openLexiDatabase({ name });
    const found = await reopened.run((stores) => stores.concepts.find(CONCEPT.id));
    expect(found).toEqual(CONCEPT);
    reopened.close();
  });

  it("does not leak records between two databases", async () => {
    const otherName = `lexi-test-${crypto.randomUUID()}`;
    const other = await openLexiDatabase({ name: otherName });

    await db.run((stores) => stores.concepts.put(CONCEPT));

    expect(await other.run((stores) => stores.concepts.all())).toHaveLength(0);
    other.close();
    await deleteLexiDatabase(otherName);
  });
});
