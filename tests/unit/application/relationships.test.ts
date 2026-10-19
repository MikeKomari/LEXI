import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import {
  archiveRelationship,
  autoDetectRelationships,
  conceptOptions,
  createRelationship,
  listRelationships,
  relationshipCounts,
  relationshipTypeOptions,
  restoreRelationship,
  updateRelationship,
} from "@/application/relationships";
import { RELATIONSHIP_TYPE_NAMES } from "@/domain/relationships";
import type { EntityId } from "@/domain/ids";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

let databaseName: string;
let db: LexiDatabase;

let counter = 0;
const ids = () => `uuid-${++counter}`;

const AT = "2026-10-13T09:00:00.000Z";

beforeEach(async () => {
  counter = 0;
  databaseName = `lexi-rel-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name: databaseName });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(databaseName);
});

/**
 * Seeds a concept and its Chinese entry directly, so these tests exercise the
 * relationship layer rather than the capture and enrichment path.
 */
async function seedConcept(label: string, writtenForm: string, tags: string[] = []): Promise<EntityId> {
  const id = `cpt_${writtenForm}`;
  await db.run(async (stores) => {
    await stores.concepts.put({
      id,
      label,
      notes: "",
      tags,
      createdAt: AT,
      updatedAt: AT,
    });
    await stores.languageEntries.put({
      id: `ent_${writtenForm}`,
      conceptId: id,
      language: "zh",
      writtenForm,
      reading: "",
      meaning: label,
      notes: "",
      createdAt: AT,
      updatedAt: AT,
    });
  });
  return id;
}

type Seeded = {
  solve: EntityId;
  handle: EntityId;
  complete: EntityId;
  getDone: EntityId;
};

/** 解决 solve, 处理 deal with, 完成 complete, 搞定 get done (informal). */
async function seedFour(): Promise<Seeded> {
  return {
    solve: await seedConcept("solve", "解决", ["verb"]),
    handle: await seedConcept("deal with", "处理", ["verb"]),
    complete: await seedConcept("complete", "完成", ["verb"]),
    getDone: await seedConcept("get done", "搞定", ["informal"]),
  };
}

describe("the type registry as options", () => {
  it("covers every registered type with its symmetry", () => {
    const options = relationshipTypeOptions();
    expect(options.map((option) => option.type)).toEqual(RELATIONSHIP_TYPE_NAMES);
    expect(options).toHaveLength(9);

    const synonym = options.find((option) => option.type === "synonym");
    const collocation = options.find((option) => option.type === "collocation");
    const formal = options.find((option) => option.type === "formal_variant");

    expect(synonym?.symmetry).toBe("symmetric");
    expect(collocation?.symmetry).toBe("directed");
    expect(formal?.symmetry).toBe("paired");
    expect(formal?.inverse).toBe("informal_variant");
  });
});

describe("creating a relationship", () => {
  it("stores a directed type with the direction it expects", async () => {
    const { solve, handle } = await seedFour();

    const result = await createRelationship(
      db,
      { sourceConceptId: solve, targetConceptId: handle, type: "collocation" },
      { idSource: ids },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toHaveLength(1);
    expect(result.value[0]?.direction).toBe("forward");
    expect(result.value[0]?.type).toBe("collocation");
  });

  it("stores a symmetric type once, with direction symmetric", async () => {
    const { solve, handle } = await seedFour();

    const result = await createRelationship(
      db,
      { sourceConceptId: solve, targetConceptId: handle, type: "synonym" },
      { idSource: ids },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toHaveLength(1);
    expect(result.value[0]?.direction).toBe("symmetric");

    const rows = await listRelationships(db);
    expect(rows).toHaveLength(1);
  });

  it("writes both sides of a paired type and leaves no inverse missing", async () => {
    const { complete, getDone } = await seedFour();

    const result = await createRelationship(
      db,
      { sourceConceptId: complete, targetConceptId: getDone, type: "formal_variant" },
      { idSource: ids },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toHaveLength(2);
    expect(result.value.map((row) => row.type).sort()).toEqual([
      "formal_variant",
      "informal_variant",
    ]);

    const rows = await listRelationships(db);
    expect(rows.every((row) => row.missingInverse === undefined)).toBe(true);

    const counts = await relationshipCounts(db);
    expect(counts.total).toBe(2);
    expect(counts.missingInverse).toBe(0);
  });

  it("refuses a concept related to itself and writes nothing", async () => {
    const { solve } = await seedFour();

    const result = await createRelationship(
      db,
      { sourceConceptId: solve, targetConceptId: solve, type: "synonym" },
      { idSource: ids },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-REF-001");
      expect(result.issues[0]?.message).toMatch(/cannot be related to itself/i);
    }
    expect(await listRelationships(db)).toHaveLength(0);
  });

  it("refuses an unknown concept and writes nothing", async () => {
    const { solve } = await seedFour();

    const result = await createRelationship(
      db,
      { sourceConceptId: solve, targetConceptId: "cpt_ghost", type: "synonym" },
      { idSource: ids },
    );

    expect(result.ok).toBe(false);
    expect(await listRelationships(db)).toHaveLength(0);
  });

  it("refuses a duplicate in the same direction", async () => {
    const { solve, handle } = await seedFour();

    const first = await createRelationship(
      db,
      { sourceConceptId: solve, targetConceptId: handle, type: "synonym" },
      { idSource: ids },
    );
    expect(first.ok).toBe(true);

    const second = await createRelationship(
      db,
      { sourceConceptId: solve, targetConceptId: handle, type: "synonym" },
      { idSource: ids },
    );

    expect(second.ok).toBe(false);
    if (!second.ok) {
      expect(second.issues[0]?.message).toMatch(/already links/i);
    }
    expect(await listRelationships(db)).toHaveLength(1);
  });

  it("keeps the note it was given", async () => {
    const { solve, handle } = await seedFour();

    const result = await createRelationship(
      db,
      {
        sourceConceptId: solve,
        targetConceptId: handle,
        type: "contrast",
        note: "  Both mean to deal with something.  ",
      },
      { idSource: ids },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value[0]?.note).toBe("Both mean to deal with something.");
  });
});

describe("listing relationships", () => {
  it("carries a label for each side of a directed row", async () => {
    const { solve, handle } = await seedFour();
    await createRelationship(
      db,
      { sourceConceptId: solve, targetConceptId: handle, type: "collocation" },
      { idSource: ids },
    );

    const rows = await listRelationships(db);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.typeLabel).toBe("Collocation");
    expect(rows[0]?.symmetry).toBe("directed");
    expect(rows[0]?.source?.label).toBe("solve");
    expect(rows[0]?.target?.label).toBe("deal with");
  });

  it("filters by type", async () => {
    const { solve, handle, complete } = await seedFour();
    await createRelationship(
      db,
      { sourceConceptId: solve, targetConceptId: handle, type: "synonym" },
      { idSource: ids },
    );
    await createRelationship(
      db,
      { sourceConceptId: solve, targetConceptId: complete, type: "contrast" },
      { idSource: ids },
    );

    expect(await listRelationships(db, { type: "synonym" })).toHaveLength(1);
    expect(await listRelationships(db, { type: "contrast" })).toHaveLength(1);
    expect(await listRelationships(db, { type: "related" })).toHaveLength(0);
  });

  it("filters by concept on either side", async () => {
    const { solve, handle, complete } = await seedFour();
    await createRelationship(
      db,
      { sourceConceptId: solve, targetConceptId: handle, type: "synonym" },
      { idSource: ids },
    );

    expect(await listRelationships(db, { conceptId: solve })).toHaveLength(1);
    expect(await listRelationships(db, { conceptId: handle })).toHaveLength(1);
    expect(await listRelationships(db, { conceptId: complete })).toHaveLength(0);
  });

  it("searches the note, the labels and the tags", async () => {
    const { solve, getDone } = await seedFour();
    await createRelationship(
      db,
      {
        sourceConceptId: solve,
        targetConceptId: getDone,
        type: "contrast",
        note: "Register differs",
      },
      { idSource: ids },
    );

    expect(await listRelationships(db, { query: "register" })).toHaveLength(1);
    expect(await listRelationships(db, { query: "informal" })).toHaveLength(1);
    expect(await listRelationships(db, { query: "nothing here" })).toHaveLength(0);
  });

  it("hides archived rows by default", async () => {
    const { solve, handle } = await seedFour();
    const created = await createRelationship(
      db,
      { sourceConceptId: solve, targetConceptId: handle, type: "synonym" },
      { idSource: ids },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    await archiveRelationship(db, created.value[0]!.id);

    expect(await listRelationships(db)).toHaveLength(0);
    expect(await listRelationships(db, { includeArchived: true })).toHaveLength(1);
  });

  it("returns nothing on a fresh database", async () => {
    expect(await listRelationships(db)).toEqual([]);
    const counts = await relationshipCounts(db);
    expect(counts.total).toBe(0);
    expect(counts.byType).toEqual([]);
  });
});

describe("editing a relationship", () => {
  it("changes the note without touching the type", async () => {
    const { solve, handle } = await seedFour();
    const created = await createRelationship(
      db,
      { sourceConceptId: solve, targetConceptId: handle, type: "collocation" },
      { idSource: ids },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const updated = await updateRelationship(db, created.value[0]!.id, { note: "Common pairing" });

    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.value.note).toBe("Common pairing");
    expect(updated.value.type).toBe("collocation");
    expect(await listRelationships(db)).toHaveLength(1);
  });

  it("creates the inverse when the type becomes paired", async () => {
    const { complete, getDone } = await seedFour();
    const created = await createRelationship(
      db,
      { sourceConceptId: complete, targetConceptId: getDone, type: "related" },
      { idSource: ids },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.value).toHaveLength(1);

    const updated = await updateRelationship(
      db,
      created.value[0]!.id,
      { type: "formal_variant" },
      { idSource: ids },
    );

    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.value.type).toBe("formal_variant");
    expect(updated.value.direction).toBe("forward");

    const rows = await listRelationships(db);
    expect(rows).toHaveLength(2);
    expect(rows.some((row) => row.relationship.type === "informal_variant")).toBe(true);
    expect(rows.every((row) => row.missingInverse === undefined)).toBe(true);
  });

  it("archives the old inverse when the type stops being paired", async () => {
    const { complete, getDone } = await seedFour();
    const created = await createRelationship(
      db,
      { sourceConceptId: complete, targetConceptId: getDone, type: "formal_variant" },
      { idSource: ids },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(await listRelationships(db)).toHaveLength(2);

    const updated = await updateRelationship(db, created.value[0]!.id, { type: "related" });

    expect(updated.ok).toBe(true);

    const rows = await listRelationships(db);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.relationship.type).toBe("related");
  });

  it("refuses an unknown relationship", async () => {
    const result = await updateRelationship(db, "rel_ghost", { note: "x" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues[0]?.code).toBe("LEXI-DB-001");
  });
});

describe("archiving a paired relationship", () => {
  it("archives and restores both sides together", async () => {
    const { complete, getDone } = await seedFour();
    const created = await createRelationship(
      db,
      { sourceConceptId: complete, targetConceptId: getDone, type: "formal_variant" },
      { idSource: ids },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    await archiveRelationship(db, created.value[0]!.id);
    expect(await listRelationships(db)).toHaveLength(0);

    const archived = await listRelationships(db, { includeArchived: true });
    expect(archived.every((row) => row.relationship.archivedAt !== undefined)).toBe(true);

    await restoreRelationship(db, created.value[0]!.id);
    expect(await listRelationships(db)).toHaveLength(2);
    expect((await listRelationships(db)).every((row) => row.relationship.archivedAt === undefined)).toBe(
      true,
    );
  });

  it("ignores an unknown relationship", async () => {
    await expect(archiveRelationship(db, "rel_ghost")).resolves.toBeUndefined();
    await expect(restoreRelationship(db, "rel_ghost")).resolves.toBeUndefined();
  });
});

describe("concept options for a picker", () => {
  it("returns labels with their written forms and tags", async () => {
    const { solve, handle } = await seedFour();
    void handle;

    const options = await conceptOptions(db);
    expect(options).toHaveLength(4);

    const solveOption = options.find((option) => option.id === solve);
    expect(solveOption?.label).toBe("solve");
    expect(solveOption?.writtenForms).toEqual(["解决"]);
    expect(solveOption?.tags).toEqual(["verb"]);
  });

  it("sorts by label", async () => {
    await seedFour();
    const labels = (await conceptOptions(db)).map((option) => option.label);
    expect([...labels].sort()).toEqual(labels);
  });

  describe("autoDetectRelationships", () => {
    it("automatically detects compound relationships when one word is part of another", async () => {
      await seedConcept("learn", "学");
      await seedConcept("student", "学生");

      const result = await autoDetectRelationships(db, { idSource: ids });
      expect(result.createdCount).toBe(1);
      expect(result.relationships[0]?.type).toBe("compound");
      expect(result.relationships[0]?.note).toContain('Auto-detected: "学" is part of "学生"');

      const listed = await listRelationships(db);
      expect(listed).toHaveLength(1);
      expect(listed[0]?.relationship.type).toBe("compound");
    });

    it("automatically detects word families when words share Hanzi roots", async () => {
      await seedConcept("study", "学习");
      await seedConcept("student", "学生");

      const result = await autoDetectRelationships(db, { idSource: ids });
      expect(result.createdCount).toBe(1);
      expect(result.relationships[0]?.type).toBe("word_family");
      expect(result.relationships[0]?.note).toContain('Auto-detected: shares "学"');
    });
  });
});

describe("symmetric duplicates", () => {
  it("refuses B to A when A to B already exists for a symmetric type", async () => {
    const a = await seedConcept("big", "大");
    const b = await seedConcept("large", "巨大");
    expect((await createRelationship(db, { sourceConceptId: a, targetConceptId: b, type: "synonym" })).ok).toBe(true);

    const reverse = await createRelationship(db, { sourceConceptId: b, targetConceptId: a, type: "synonym" });
    expect(reverse.ok).toBe(false);
  });
});
