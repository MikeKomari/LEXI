import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import { withReadCache } from "@/infrastructure/indexeddb/read-cache";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

const AT = "2026-11-25T09:00:00.000Z";
let name: string;
let raw: LexiDatabase;

function concept(id: string, archived = false) {
  return { id, label: id, notes: "", tags: [], createdAt: AT, updatedAt: AT, ...(archived ? { archivedAt: AT } : {}) };
}

beforeEach(async () => {
  name = `lexi-cache-${crypto.randomUUID()}`;
  raw = await openLexiDatabase({ name });
  await raw.run(async (stores) => {
    await stores.concepts.putMany([concept("cpt_a"), concept("cpt_old", true)]);
  });
});

afterEach(async () => {
  raw.close();
  await deleteLexiDatabase(name);
});

/** Counts how many times the underlying database is asked for a read transaction. */
function counting() {
  const read = vi.spyOn(raw, "read");
  return { cached: withReadCache(raw), reads: () => read.mock.calls.length };
}

describe("the shared read cache", () => {
  it("loads the large stores once for many concurrent queries", async () => {
    const { cached, reads } = counting();
    const results = await Promise.all(
      Array.from({ length: 8 }, () => cached.db.read((stores) => stores.concepts.all())),
    );
    expect(results.every((rows) => rows.map((row) => row.id).join() === "cpt_a")).toBe(true);
    // One shared load, plus one transaction per query.
    expect(reads()).toBe(9);
  });

  it("keeps the archive filter", async () => {
    const { cached } = counting();
    const all = await cached.db.read((stores) => stores.concepts.all({ includeArchived: true }));
    expect(all.map((row) => row.id).sort()).toEqual(["cpt_a", "cpt_old"]);
  });

  it("sees a write made through it at once", async () => {
    const { cached } = counting();
    await cached.db.read((stores) => stores.concepts.all());
    await cached.db.run((stores) => stores.concepts.put(concept("cpt_b")));
    const rows = await cached.db.read((stores) => stores.concepts.all());
    expect(rows.map((row) => row.id).sort()).toEqual(["cpt_a", "cpt_b"]);
  });

  it("sees another tab's write after invalidate", async () => {
    const { cached } = counting();
    await cached.db.read((stores) => stores.concepts.all());
    await raw.run((stores) => stores.concepts.put(concept("cpt_other_tab")));
    expect((await cached.db.read((stores) => stores.concepts.all())).map((row) => row.id)).toEqual(["cpt_a"]);
    cached.invalidate();
    expect((await cached.db.read((stores) => stores.concepts.all())).map((row) => row.id).sort()).toEqual(["cpt_a", "cpt_other_tab"]);
  });

  it("never lets a write act on cached rows", async () => {
    const { cached } = counting();
    await cached.db.read((stores) => stores.concepts.all());
    await raw.run((stores) => stores.concepts.put(concept("cpt_c")));
    const seenByWrite = await cached.db.run((stores) => stores.concepts.all());
    expect(seenByWrite.map((row) => row.id).sort()).toEqual(["cpt_a", "cpt_c"]);
  });

  it("keeps the query's own transaction usable after shared reads", async () => {
    const { cached } = counting();
    const found = await cached.db.read(async (stores) => {
      await stores.concepts.all();
      await stores.languageEntries.all();
      return stores.concepts.find("cpt_a");
    });
    expect(found?.id).toBe("cpt_a");
  });

  it("freezes shared rows so a query cannot change what others see", async () => {
    const { cached } = counting();
    const rows = await cached.db.read((stores) => stores.concepts.all());
    expect(() => {
      (rows[0] as { label: string }).label = "changed";
    }).toThrow(TypeError);
    // The returned array is the caller's own: sorting it is fine.
    expect(() => rows.sort()).not.toThrow();
  });

  it("does not keep a failed load", async () => {
    const failing = { ...raw, read: vi.fn().mockRejectedValueOnce(new Error("disk")).mockImplementation(raw.read) } as LexiDatabase;
    const cached = withReadCache(failing);
    await expect(cached.db.read((stores) => stores.concepts.all())).rejects.toThrow("disk");
    expect((await cached.db.read((stores) => stores.concepts.all())).map((row) => row.id)).toEqual(["cpt_a"]);
  });
});
