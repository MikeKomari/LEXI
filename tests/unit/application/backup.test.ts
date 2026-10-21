import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import {
  backupFileName,
  exportBackup,
  readBackupText,
  restoreBackup,
  serializeBackup,
  summarizeBackup,
} from "@/application/backup";
import { newReviewState } from "@/domain/review";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";
import type { ReviewLogEntry } from "@/domain/entities";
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

const EXPORTED = new Date("2026-10-20T08:00:00.000Z");
const clock = () => EXPORTED;

const LOG: ReviewLogEntry = {
  id: "rvl_1",
  languageEntryId: ENTRY_ZH.id,
  language: "zh",
  rating: "good",
  reviewedAt: LATER,
};

let names: string[] = [];

async function freshDatabase(): Promise<LexiDatabase> {
  const name = `lexi-backup-${crypto.randomUUID()}`;
  names.push(name);
  return openLexiDatabase({ name });
}

async function seed(db: LexiDatabase): Promise<void> {
  await db.run(async (stores) => {
    await stores.concepts.put(CONCEPT);
    await stores.languageEntries.putMany(ENTRIES);
    await stores.examples.put({ ...EXAMPLE_ZH, archivedAt: LATER });
    await stores.reviewStates.putMany(ENTRIES.map((entry) => newReviewState(entry.id, DUE)));
    await stores.lists.put(LIST);
    await stores.listMemberships.put(MEMBERSHIP);
    await stores.legacyFieldSets.put({ recordId: "legacy-1", source: "legacy-csv", fields: { x: "y" } });
    await stores.reviewLog.add(LOG);
  });
}

let db: LexiDatabase;
const opened: LexiDatabase[] = [];

beforeEach(async () => {
  names = [];
  db = await freshDatabase();
  opened.push(db);
});

afterEach(async () => {
  for (const database of opened.splice(0)) database.close();
  for (const name of names) await deleteLexiDatabase(name);
});

describe("exportBackup", () => {
  it("holds every record, archived ones and review history included", async () => {
    await seed(db);
    const backup = await exportBackup(db, { clock });

    expect(backup.exportedAt).toBe(EXPORTED.toISOString());
    expect(backup.concepts).toEqual([CONCEPT]);
    expect(backup.languageEntries).toHaveLength(3);
    expect(backup.examples[0]?.archivedAt).toBe(LATER);
    expect(backup.listMemberships).toEqual([MEMBERSHIP]);
    expect(backup.reviewLog).toEqual([LOG]);
    expect(backup.legacyFieldSets).toHaveLength(1);
  });

  it("names the file after the export date", async () => {
    const backup = await exportBackup(db, { clock });
    expect(backupFileName(backup)).toBe("lexi-backup-2026-10-20.json");
  });

  it("reads back what it wrote", async () => {
    await seed(db);
    const backup = await exportBackup(db, { clock });
    const result = readBackupText(serializeBackup(backup));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(backup);
  });
});

describe("readBackupText", () => {
  it("rejects text that is not JSON", () => {
    const result = readBackupText("{not json");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues[0]?.message).toMatch(/not valid JSON/);
  });

  it("rejects JSON from another tool", () => {
    const result = readBackupText(JSON.stringify({ hello: "world" }));
    expect(result.ok).toBe(false);
  });

  it("accepts a file written before the review log existed", async () => {
    await seed(db);
    const { reviewLog: _log, ...older } = await exportBackup(db, { clock });
    const result = readBackupText(JSON.stringify(older));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.reviewLog).toEqual([]);
  });
});

describe("summarizeBackup", () => {
  it("counts words with at least one entry, not placeholders", async () => {
    await seed(db);
    await db.run((stores) =>
      stores.concepts.put({ ...CONCEPT, id: "cpt_placeholder", label: "placeholder" }),
    );
    const summary = summarizeBackup(await exportBackup(db, { clock }));
    expect(summary.words).toBe(1);
    expect(summary.entries).toBe(3);
    expect(summary.reviewLog).toBe(1);
  });
});

describe("restoreBackup", () => {
  it("replace leaves exactly the backup behind", async () => {
    await seed(db);
    const backup = await exportBackup(db, { clock });

    const target = await freshDatabase();
    opened.push(target);
    await target.run((stores) =>
      stores.concepts.put({ ...CONCEPT, id: "cpt_other", label: "other" }),
    );

    await restoreBackup(target, backup, "replace");
    const after = await exportBackup(target, { clock });
    expect(after).toEqual(backup);
  });

  it("round trips identifiers, examples, relationships and per-language review state", async () => {
    await seed(db);
    await db.run(async (stores) => {
      await stores.reviewStates.put({
        ...newReviewState(ENTRY_JA.id, DUE),
        status: "review",
        repetitions: 4,
        lastReviewedAt: LATER,
      });
    });
    const backup = await exportBackup(db, { clock });
    const target = await freshDatabase();
    opened.push(target);
    await restoreBackup(target, JSON.parse(serializeBackup(backup)), "replace");

    const ja = await target.read((stores) => stores.reviewStates.find(ENTRY_JA.id));
    const zh = await target.read((stores) => stores.reviewStates.find(ENTRY_ZH.id));
    expect(ja?.repetitions).toBe(4);
    expect(zh?.repetitions).toBe(0);
  });

  it("merge keeps local records and takes the newer copy of shared ones", async () => {
    await seed(db);
    const backup = await exportBackup(db, { clock });

    const target = await freshDatabase();
    opened.push(target);
    const localOnly = { ...CONCEPT, id: "cpt_local", label: "local" };
    const newerLocal = { ...ENTRY_ZH, meaning: "tea (edited here)", updatedAt: "2026-10-30T00:00:00.000Z" };
    await target.run(async (stores) => {
      await stores.concepts.put(localOnly);
      await stores.concepts.put({ ...CONCEPT, label: "older label", updatedAt: "2026-01-01T00:00:00.000Z" });
      await stores.languageEntries.put(newerLocal);
    });

    const report = await restoreBackup(target, backup, "merge");
    expect(report.mode).toBe("merge");

    const concepts = await target.read((stores) => stores.concepts.all({ includeArchived: true }));
    expect(concepts.map((concept) => concept.id).sort()).toEqual(["cpt_local", "cpt_tea"]);
    expect(concepts.find((concept) => concept.id === "cpt_tea")?.label).toBe(CONCEPT.label);

    const zh = await target.read((stores) => stores.languageEntries.find(ENTRY_ZH.id));
    expect(zh?.meaning).toBe("tea (edited here)");
  });

  it("merge never overwrites a reviewed schedule with an unreviewed one", async () => {
    await seed(db);
    const backup = await exportBackup(db, { clock });

    const target = await freshDatabase();
    opened.push(target);
    await target.run((stores) =>
      stores.reviewStates.put({ ...newReviewState(ENTRY_ZH.id, DUE), repetitions: 3, lastReviewedAt: AT }),
    );
    await restoreBackup(target, backup, "merge");
    const zh = await target.read((stores) => stores.reviewStates.find(ENTRY_ZH.id));
    expect(zh?.repetitions).toBe(3);
  });

  it("merge does not duplicate review history", async () => {
    await seed(db);
    const backup = await exportBackup(db, { clock });
    await restoreBackup(db, backup, "merge");
    const log = await db.read((stores) => stores.reviewLog.all());
    expect(log).toHaveLength(1);
  });

  it("writes nothing when the transaction fails part way", async () => {
    await seed(db);
    const before = await exportBackup(db, { clock });
    const broken = { ...before, concepts: [{ ...CONCEPT, id: undefined as unknown as string }] };

    await expect(restoreBackup(db, broken, "replace")).rejects.toBeTruthy();
    expect(await exportBackup(db, { clock })).toEqual(before);
  });
});
