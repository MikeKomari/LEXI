import type { LexiDatabase, LexiStores } from "./repositories";
import { createBackup, parseBackup, type Backup } from "@/domain/backup";
import { fail, issue, type DomainResult } from "@/domain/errors";
import { nowIso } from "@/domain/ids";
import type { ReviewState } from "@/domain/entities";
import type { Clock } from "./capture";
import { APPLICATION_VERSION } from "./version";

export type BackupSummary = {
  exportedAt: string;
  applicationVersion: string;
  words: number;
  entries: number;
  examples: number;
  relationships: number;
  reviewStates: number;
  reviewLog: number;
  captureItems: number;
  lists: number;
  legacyFieldSets: number;
};

/** How a restore treats what is already stored. */
export type RestoreMode = "replace" | "merge";

export type RestoreReport = {
  mode: RestoreMode;
  /** Records written, per collection. */
  written: Omit<BackupSummary, "exportedAt" | "applicationVersion">;
};

async function readEverything(stores: LexiStores, at: string): Promise<Backup> {
  const all = { includeArchived: true };
  const [
    concepts,
    languageEntries,
    examples,
    relationships,
    reviewStates,
    captureItems,
    lists,
    listMemberships,
    legacyFieldSets,
    reviewLog,
  ] = await Promise.all([
    stores.concepts.all(all),
    stores.languageEntries.all(all),
    stores.examples.all(all),
    stores.relationships.all(all),
    stores.reviewStates.all(),
    stores.captureItems.all(all),
    stores.lists.all(all),
    stores.listMemberships.all(),
    stores.legacyFieldSets.all(),
    stores.reviewLog.all(),
  ]);

  return createBackup({
    exportedAt: at,
    applicationVersion: APPLICATION_VERSION,
    concepts,
    languageEntries,
    examples,
    relationships,
    reviewStates,
    captureItems,
    lists,
    listMemberships,
    legacyFieldSets,
    reviewLog,
  });
}

/** Everything stored, archived records and review history included. */
export async function exportBackup(db: LexiDatabase, options: { clock?: Clock } = {}): Promise<Backup> {
  const at = nowIso(options.clock);
  return db.read((stores) => readEverything(stores, at));
}

export function backupFileName(backup: Backup): string {
  return `lexi-backup-${backup.exportedAt.slice(0, 10)}.json`;
}

export function serializeBackup(backup: Backup): string {
  return `${JSON.stringify(backup, null, 2)}\n`;
}

export function summarizeBackup(backup: Backup): BackupSummary {
  const hasEntries = new Set(backup.languageEntries.map((entry) => entry.conceptId));
  return {
    exportedAt: backup.exportedAt,
    applicationVersion: backup.applicationVersion,
    words: backup.concepts.filter((concept) => hasEntries.has(concept.id)).length,
    entries: backup.languageEntries.length,
    examples: backup.examples.length,
    relationships: backup.relationships.length,
    reviewStates: backup.reviewStates.length,
    reviewLog: backup.reviewLog.length,
    captureItems: backup.captureItems.length,
    lists: backup.lists.length,
    legacyFieldSets: backup.legacyFieldSets.length,
  };
}

/** Reads a file's text. Nothing is written; the result is a preview. */
export function readBackupText(text: string): DomainResult<Backup> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail([issue("LEXI-JSON-001", "backup", "This file is not valid JSON.")]);
  }
  return parseBackup(raw);
}

type Timestamped = { id: string; updatedAt: string };

/** The newer of each pair wins; records only one side has are kept. */
function newest<T extends Timestamped>(current: readonly T[], incoming: readonly T[]): T[] {
  const byId = new Map(current.map((row) => [row.id, row]));
  const changed: T[] = [];
  for (const row of incoming) {
    const existing = byId.get(row.id);
    if (!existing || existing.updatedAt < row.updatedAt) {
      changed.push(row);
    }
  }
  return changed;
}

function reviewedAt(state: ReviewState): string {
  return state.lastReviewedAt ?? "";
}

/*
 * Review state carries no updatedAt. The schedule from the later review is
 * the one to keep, and a never-reviewed state never beats a reviewed one.
 */
function newestStates(current: readonly ReviewState[], incoming: readonly ReviewState[]): ReviewState[] {
  const byEntry = new Map(current.map((state) => [state.languageEntryId, state]));
  return incoming.filter((state) => {
    const existing = byEntry.get(state.languageEntryId);
    return !existing || reviewedAt(existing) < reviewedAt(state);
  });
}

async function clearEverything(stores: LexiStores): Promise<void> {
  await Promise.all([
    stores.concepts.clear(),
    stores.languageEntries.clear(),
    stores.examples.clear(),
    stores.relationships.clear(),
    stores.reviewStates.clear(),
    stores.captureItems.clear(),
    stores.lists.clear(),
    stores.listMemberships.clear(),
    stores.legacyFieldSets.clear(),
    stores.reviewLog.clear(),
  ]);
}

async function writeEverything(stores: LexiStores, backup: Backup): Promise<void> {
  await Promise.all([
    stores.concepts.putMany(backup.concepts),
    stores.languageEntries.putMany(backup.languageEntries),
    stores.examples.putMany(backup.examples),
    stores.relationships.putMany(backup.relationships),
    stores.reviewStates.putMany(backup.reviewStates),
    stores.captureItems.putMany(backup.captureItems),
    stores.lists.putMany(backup.lists),
    stores.listMemberships.putMany(backup.listMemberships),
    stores.legacyFieldSets.putMany(backup.legacyFieldSets),
    stores.reviewLog.putMany(backup.reviewLog),
  ]);
}

/**
 * Writes a parsed backup in one transaction, so a failure leaves the database
 * exactly as it was.
 *
 * `replace` empties every store first: afterwards the database holds the
 * backup and nothing else. `merge` keeps what is here and adds what the backup
 * has, taking the newer copy of any record both sides hold. Merge never
 * deletes, so it is the safe way to bring another device's words in.
 */
export async function restoreBackup(
  db: LexiDatabase,
  backup: Backup,
  mode: RestoreMode,
): Promise<RestoreReport> {
  return db.run(async (stores) => {
    let incoming: Backup = backup;

    if (mode === "replace") {
      await clearEverything(stores);
    } else {
      const current = await readEverything(stores, backup.exportedAt);
      const knownLog = new Set(current.reviewLog.map((entry) => entry.id));
      const knownLegacy = new Set(current.legacyFieldSets.map((set) => set.recordId));
      incoming = {
        ...backup,
        concepts: newest(current.concepts, backup.concepts),
        languageEntries: newest(current.languageEntries, backup.languageEntries),
        examples: newest(current.examples, backup.examples),
        relationships: newest(current.relationships, backup.relationships),
        captureItems: newest(current.captureItems, backup.captureItems),
        lists: newest(current.lists, backup.lists),
        reviewStates: newestStates(current.reviewStates, backup.reviewStates),
        reviewLog: backup.reviewLog.filter((entry) => !knownLog.has(entry.id)),
        legacyFieldSets: backup.legacyFieldSets.filter((set) => !knownLegacy.has(set.recordId)),
      };
    }

    await writeEverything(stores, incoming);

    const { exportedAt: _at, applicationVersion: _version, ...written } = summarizeBackup(incoming);
    return { mode, written };
  });
}

/**
 * Replaces everything with `backup`, but only if `accept` approves what is
 * stored at that moment. The check, the replace and the read-back share one
 * transaction, so a write from another tab cannot land between them and be
 * wiped. `accept` must be synchronous: awaiting anything but IndexedDB inside
 * would let the transaction commit early. Returns what is stored afterwards,
 * or null when `accept` refused and nothing changed.
 */
export async function replaceBackupIf(
  db: LexiDatabase,
  backup: Backup,
  accept: (current: Backup) => boolean,
): Promise<Backup | null> {
  return db.run(async (stores) => {
    if (!accept(await readEverything(stores, backup.exportedAt))) return null;
    await clearEverything(stores);
    await writeEverything(stores, backup);
    return readEverything(stores, backup.exportedAt);
  });
}
