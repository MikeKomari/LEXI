import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import { commitLegacyImport, previewLegacyImport } from "@/application/legacy-import";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

const CSV = readFileSync(new URL("../../fixtures/legacy-import/seventeen-columns.csv", import.meta.url), "utf8");
const AT = new Date("2026-10-21T09:00:00.000Z");
const clock = () => AT;
let counter = 0;
const idSource = () => `id-${++counter}`;

let name: string;
let db: LexiDatabase;

beforeEach(async () => {
  counter = 0;
  name = `lexi-csv-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(name);
});

async function importAll() {
  const preview = await previewLegacyImport(db, CSV);
  const result = await commitLegacyImport(db, preview.importable, { clock, idSource });
  if (!result.ok) throw new Error(result.issues.map((entry) => entry.message).join("\n"));
  return result.value;
}

describe("previewLegacyImport", () => {
  it("counts what would be written without writing it", async () => {
    const preview = await previewLegacyImport(db, CSV);
    expect(preview.importable).toHaveLength(6);
    expect(preview.byLanguage).toEqual({ zh: 6, ja: 5, ko: 4 });
    expect(preview.examples).toBe(4);
    expect(await db.read((stores) => stores.concepts.count())).toBe(0);
  });
});

describe("commitLegacyImport", () => {
  it("writes concepts, entries, examples and legacy fields", async () => {
    const result = await importAll();
    expect(result.concepts).toBe(6);
    expect(result.entries).toBe(15);
    expect(result.examples).toBe(4);

    const legacy = await db.read((stores) => stores.legacyFieldSets.all());
    expect(legacy.length).toBeGreaterThan(0);
    expect(legacy.every((set) => set.source === "legacy-csv")).toBe(true);
  });

  it("sets the Chinese review status from the CSV and starts the others new (D-011)", async () => {
    await importAll();
    const { entries, states } = await db.read(async (stores) => ({
      entries: await stores.languageEntries.all(),
      states: await stores.reviewStates.all(),
    }));
    const stateOf = (form: string) => {
      const entry = entries.find((item) => item.writtenForm === form)!;
      return states.find((state) => state.languageEntryId === entry.id)!;
    };
    expect(stateOf("喜欢").status).toBe("mastered");
    expect(stateOf("喜欢").dueAt).toBe(AT.toISOString());
    expect(stateOf("喜欢").repetitions).toBe(0);
    expect(stateOf("好き").status).toBe("new");
    expect(stateOf("准备").status).toBe("familiar");
  });

  it("turns collocations into links, with a placeholder per new fragment (D-013)", async () => {
    const result = await importAll();
    const relationships = await db.read((stores) => stores.relationships.all());
    expect(relationships.every((link) => link.type === "collocation" && link.direction === "forward")).toBe(true);
    expect(relationships).toHaveLength(result.relationships);
    expect(result.placeholders).toBe(result.relationships);

    const concepts = await db.read((stores) => stores.concepts.all());
    expect(concepts.some((concept) => concept.label === "学习中文")).toBe(true);
  });

  it("skips words already stored on a second import", async () => {
    await importAll();
    const preview = await previewLegacyImport(db, CSV);
    expect(preview.importable).toHaveLength(0);
    expect(preview.skipped).toHaveLength(6);
    expect(preview.skipped[0]!.reason).toMatch(/Already/);
  });

  it("fills in a placeholder when its word arrives as a row", async () => {
    const first = await previewLegacyImport(db, "汉字,Collocations\n解决,解决问题");
    await commitLegacyImport(db, first.importable, { clock, idSource });
    const placeholder = (await db.read((stores) => stores.concepts.all())).find((c) => c.label === "解决问题")!;

    const second = await previewLegacyImport(db, "汉字,Meaning (EN)\n解决问题,to solve a problem");
    await commitLegacyImport(db, second.importable, { clock, idSource });

    const concepts = await db.read((stores) => stores.concepts.all());
    expect(concepts).toHaveLength(2);
    const filled = concepts.find((concept) => concept.id === placeholder.id)!;
    expect(filled.label).toBe("to solve a problem");
  });
});
