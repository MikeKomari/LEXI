import { afterEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import { exportBackup } from "@/application/backup";
import {
  SyncError,
  fingerprintBackup,
  synchronize,
  type SyncMark,
  type SyncRemote,
} from "@/application/sync";
import { emptyBackup, type Backup } from "@/domain/backup";
import type { Concept } from "@/domain/entities";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";
import { AT, CONCEPT, ENTRY_ZH, LATER, LIST, MEMBERSHIP } from "../../fixtures/vocabulary";

const clock = () => new Date("2026-10-28T08:00:00.000Z");

/** The server's side: one snapshot and a revision, with the same compare-and-set rule as Postgres. */
function memoryServer() {
  const state = { revision: 0, data: undefined as string | undefined, pushes: 0 };
  const remote: SyncRemote = {
    async pull(known) {
      if (state.revision === known || state.data === undefined) return { revision: state.revision };
      return { revision: state.revision, snapshot: JSON.parse(state.data) as unknown };
    },
    async push(backup, base) {
      if (base !== state.revision) return { ok: false, revision: state.revision };
      state.pushes += 1;
      state.revision += 1;
      state.data = JSON.stringify(backup);
      return { ok: true, revision: state.revision };
    },
  };
  return { state, remote };
}

const opened: { db: LexiDatabase; name: string }[] = [];

async function device(): Promise<LexiDatabase> {
  const name = `lexi-sync-${crypto.randomUUID()}`;
  const db = await openLexiDatabase({ name });
  opened.push({ db, name });
  return db;
}

afterEach(async () => {
  for (const { db, name } of opened.splice(0)) {
    db.close();
    await deleteLexiDatabase(name);
  }
});

function concept(id: string, label: string, updatedAt = AT): Concept {
  return { id, label, notes: "", tags: [], createdAt: AT, updatedAt };
}

async function labels(db: LexiDatabase): Promise<string[]> {
  const backup = await exportBackup(db);
  return backup.concepts.map((entry) => entry.label).sort();
}

async function seedTea(db: LexiDatabase) {
  await db.run(async (stores) => {
    await stores.concepts.put(CONCEPT);
    await stores.languageEntries.put(ENTRY_ZH);
    await stores.lists.put(LIST);
    await stores.listMemberships.put(MEMBERSHIP);
  });
}

describe("synchronize", () => {
  it("uploads the first device's words and downloads them on the second", async () => {
    const server = memoryServer();
    const laptop = await device();
    const phone = await device();
    await seedTea(laptop);

    const first = await synchronize(laptop, server.remote, null, { clock });
    expect(first.outcome).toBe("uploaded");
    expect(first.mark.revision).toBe(1);

    const second = await synchronize(phone, server.remote, null, { clock });
    expect(second.outcome).toBe("downloaded");
    expect(second.mark).toEqual(first.mark);
    expect(await labels(phone)).toEqual(["tea"]);
    // The phone added nothing, so it did not upload the same words back.
    expect(server.state.pushes).toBe(1);
  });

  it("does nothing when neither side changed", async () => {
    const server = memoryServer();
    const laptop = await device();
    await seedTea(laptop);
    const { mark } = await synchronize(laptop, server.remote, null, { clock });

    expect(await synchronize(laptop, server.remote, mark, { clock })).toEqual({ outcome: "unchanged", mark });
    expect(server.state.pushes).toBe(1);
  });

  it("writes nothing for an empty browser on an empty account", async () => {
    const server = memoryServer();
    const result = await synchronize(await device(), server.remote, null, { clock });
    expect(result.outcome).toBe("unchanged");
    expect(result.mark.revision).toBe(0);
    expect(server.state.pushes).toBe(0);
  });

  it("replaces an unchanged device with the server's copy, so removals travel too", async () => {
    const server = memoryServer();
    const laptop = await device();
    const phone = await device();
    await seedTea(laptop);
    let laptopMark = (await synchronize(laptop, server.remote, null, { clock })).mark;
    const phoneMark = (await synchronize(phone, server.remote, null, { clock })).mark;

    // On the laptop: take tea off its list and add a word.
    await laptop.run(async (stores) => {
      await stores.listMemberships.remove(MEMBERSHIP.listId, MEMBERSHIP.targetId);
      await stores.concepts.put(concept("cpt_water", "water"));
    });
    const upload = await synchronize(laptop, server.remote, laptopMark, { clock });
    expect(upload.outcome).toBe("uploaded");
    laptopMark = upload.mark;

    const download = await synchronize(phone, server.remote, phoneMark, { clock });
    expect(download.outcome).toBe("downloaded");
    expect(await labels(phone)).toEqual(["tea", "water"]);
    expect((await exportBackup(phone)).listMemberships).toEqual([]);
    expect(download.mark).toEqual(laptopMark);
  });

  it("merges when both devices changed, keeping the newer copy of a shared word", async () => {
    const server = memoryServer();
    const laptop = await device();
    const phone = await device();
    await seedTea(laptop);
    const laptopMark = (await synchronize(laptop, server.remote, null, { clock })).mark;
    const phoneMark = (await synchronize(phone, server.remote, null, { clock })).mark;

    await laptop.run(async (stores) => {
      await stores.concepts.put(concept("cpt_water", "water"));
    });
    await phone.run(async (stores) => {
      await stores.concepts.put(concept("cpt_rice", "rice"));
      await stores.concepts.put({ ...CONCEPT, notes: "green, oolong", updatedAt: LATER });
    });

    const laptopUpload = await synchronize(laptop, server.remote, laptopMark, { clock });
    expect(laptopUpload.outcome).toBe("uploaded");
    const merged = await synchronize(phone, server.remote, phoneMark, { clock });
    expect(merged.outcome).toBe("merged");
    expect(await labels(phone)).toEqual(["rice", "tea", "water"]);

    // The laptop has not changed since its upload, so it simply takes the merged copy.
    const caughtUp = await synchronize(laptop, server.remote, laptopUpload.mark, { clock });
    expect(caughtUp.outcome).toBe("downloaded");
    expect(caughtUp.mark).toEqual(merged.mark);
    const laptopBackup = await exportBackup(laptop);
    expect(laptopBackup.concepts.map((entry) => entry.label).sort()).toEqual(["rice", "tea", "water"]);
    expect(laptopBackup.concepts.find((entry) => entry.id === CONCEPT.id)?.notes).toBe("green, oolong");
  });

  it("starts again from a fresh download when another device uploads first", async () => {
    const server = memoryServer();
    const laptop = await device();
    await seedTea(laptop);
    const { mark } = await synchronize(laptop, server.remote, null, { clock });
    await laptop.run(async (stores) => {
      await stores.concepts.put(concept("cpt_water", "water"));
    });

    // Another device slips in an upload between this device's download and upload.
    let interfered = false;
    const racing: SyncRemote = {
      pull: server.remote.pull,
      async push(backup, base) {
        if (!interfered) {
          interfered = true;
          const other = { ...backup, concepts: [...backup.concepts.filter((c) => c.id !== "cpt_water"), concept("cpt_rice", "rice")] };
          await server.remote.push(other, base);
        }
        return server.remote.push(backup, base);
      },
    };

    const result = await synchronize(laptop, racing, mark, { clock });
    expect(result.outcome).toBe("merged");
    expect(result.mark.revision).toBe(3);
    expect(await labels(laptop)).toEqual(["rice", "tea", "water"]);
  });

  it("never lets a download wipe an edit another tab makes mid-sync", async () => {
    const server = memoryServer();
    const laptop = await device();
    const phone = await device();
    await seedTea(laptop);
    await synchronize(laptop, server.remote, null, { clock });
    const phoneMark = (await synchronize(phone, server.remote, null, { clock })).mark;
    await laptop.run(async (stores) => {
      await stores.concepts.put(concept("cpt_water", "water"));
    });
    await synchronize(laptop, server.remote, (await synchronize(laptop, server.remote, null, { clock })).mark, { clock });

    // Another tab on the phone saves a word just after this sync has read the phone's data.
    let edited = false;
    const racy: LexiDatabase = {
      ...phone,
      async read(work) {
        const result = await phone.read(work);
        if (!edited) {
          edited = true;
          await phone.run(async (stores) => {
            await stores.concepts.put(concept("cpt_rice", "rice"));
          });
        }
        return result;
      },
    };

    const result = await synchronize(racy, server.remote, phoneMark, { clock });
    expect(result.outcome).toBe("merged");
    expect(await labels(phone)).toEqual(["rice", "tea", "water"]);
  });

  it("refuses an invalid copy from the server and leaves local data alone", async () => {
    const laptop = await device();
    await seedTea(laptop);
    const before = await exportBackup(laptop, { clock });
    const broken: SyncRemote = {
      async pull() {
        return { revision: 4, snapshot: { format: "lexi-backup", schemaVersion: 1, concepts: "nope" } };
      },
      async push() {
        throw new Error("should not upload");
      },
    };

    await expect(synchronize(laptop, broken, null, { clock })).rejects.toBeInstanceOf(SyncError);
    expect(await exportBackup(laptop, { clock })).toEqual(before);
  });

  it("gives up with a clear error when the server keeps moving", async () => {
    const laptop = await device();
    await seedTea(laptop);
    // Every upload loses the race, and every download says nothing new arrived.
    let pushes = 0;
    const busy: SyncRemote = {
      async pull() {
        return { revision: 0 };
      },
      async push() {
        pushes += 1;
        return { ok: false, revision: 0 };
      },
    };
    const stale: SyncMark = { revision: 0, fingerprint: "old" };
    await expect(synchronize(laptop, busy, stale, { clock })).rejects.toThrow(/Another device/);
    expect(pushes).toBe(3);
  });
});

describe("fingerprintBackup", () => {
  it("ignores when and by which build a backup was exported", () => {
    const a = emptyBackup("2026-10-01T00:00:00.000Z", "0.1.0");
    const b = emptyBackup("2026-10-28T00:00:00.000Z", "0.2.0");
    expect(fingerprintBackup(a)).toBe(fingerprintBackup(b));
  });

  it("ignores key order but notices any change in a record", () => {
    const base = emptyBackup(AT, "0.1.0");
    const reordered = JSON.parse(JSON.stringify({ ...base, concepts: [CONCEPT] })) as Backup;
    const shuffled: Backup = {
      ...base,
      concepts: [{ updatedAt: AT, tags: ["drink"], notes: "", label: "tea", id: "cpt_tea", createdAt: AT }],
    };
    expect(fingerprintBackup(shuffled)).toBe(fingerprintBackup(reordered));
    expect(fingerprintBackup({ ...base, concepts: [{ ...CONCEPT, label: "Tea" }] })).not.toBe(fingerprintBackup(reordered));
  });
});
