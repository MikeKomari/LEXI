import type { LexiDatabase } from "./repositories";
import { exportBackup, replaceBackupIf, restoreBackup } from "./backup";
import type { Clock } from "./capture";
import { parseBackup, type Backup } from "@/domain/backup";

/*
 * Keeps this browser's IndexedDB and the account's copy on the server in step.
 * IndexedDB stays the live store; the server holds one lexi-backup snapshot
 * and a revision number.
 *
 * Each device remembers the revision it last synced and a fingerprint of what
 * it held then (a SyncMark). Comparing both sides against that mark says who
 * changed since:
 *
 *   neither changed       nothing to do
 *   only this device      upload
 *   only the server       replace local data with the server's copy, so deletes travel too
 *   both, or first sync   merge (newer record wins, nothing deleted), then upload
 *
 * Uploads name the revision they were based on. If another device got there
 * first the server refuses, and the loop starts again from a fresh download.
 */

export type RemoteSnapshot = {
  /** 0 when the account has never synced. */
  revision: number;
  /** Left out when the caller already holds this revision. */
  snapshot?: unknown;
};

export type PushResult = { ok: true; revision: number } | { ok: false; revision: number };

export interface SyncRemote {
  pull(knownRevision: number | null): Promise<RemoteSnapshot>;
  push(backup: Backup, baseRevision: number): Promise<PushResult>;
}

export type SyncMark = {
  revision: number;
  fingerprint: string;
};

export type SyncOutcome = "unchanged" | "uploaded" | "downloaded" | "merged";

export type SyncResult = {
  outcome: SyncOutcome;
  mark: SyncMark;
};

export class SyncError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SyncError";
  }
}

/** JSON with object keys sorted, so two copies of the same records always print the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** cyrb53: a fast 53-bit string hash. Not cryptographic; it only has to notice a change. */
function cyrb53(text: string, seed: number): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/** What the records are, ignoring when and by which build they were exported. */
export function fingerprintBackup(backup: Backup): string {
  const { exportedAt: _at, applicationVersion: _version, ...records } = backup;
  const text = canonical(records);
  return `${cyrb53(text, 1)}${cyrb53(text, 2)}`;
}

export function isBackupEmpty(backup: Backup): boolean {
  return (
    backup.concepts.length === 0 &&
    backup.languageEntries.length === 0 &&
    backup.captureItems.length === 0 &&
    backup.lists.length === 0 &&
    backup.reviewLog.length === 0
  );
}

const ATTEMPTS = 3;

export async function synchronize(
  db: LexiDatabase,
  remote: SyncRemote,
  mark: SyncMark | null,
  options: { clock?: Clock } = {},
): Promise<SyncResult> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const server = await remote.pull(mark?.revision ?? null);
    const local = await exportBackup(db, options);
    const localPrint = fingerprintBackup(local);
    const localChanged = mark === null || mark.fingerprint !== localPrint;
    const serverChanged = mark === null || server.revision !== mark.revision;

    const upload = async (backup: Backup, print: string, outcome: SyncOutcome): Promise<SyncResult | null> => {
      const pushed = await remote.push(backup, server.revision);
      return pushed.ok ? { outcome, mark: { revision: pushed.revision, fingerprint: print } } : null;
    };

    if (!serverChanged) {
      if (!localChanged) return { outcome: "unchanged", mark: mark! };
      const done = await upload(local, localPrint, "uploaded");
      if (done) return done;
      continue;
    }

    if (server.revision === 0) {
      // The account has nothing yet; this device's words become its first copy.
      if (isBackupEmpty(local)) return { outcome: "unchanged", mark: { revision: 0, fingerprint: localPrint } };
      const done = await upload(local, localPrint, "uploaded");
      if (done) return done;
      continue;
    }

    if (server.snapshot === undefined) {
      throw new SyncError("The server answered without its copy of your words.");
    }
    const parsed = parseBackup(server.snapshot);
    if (!parsed.ok) {
      throw new SyncError("The copy on the server did not pass validation, so nothing was changed here.");
    }

    if (!localChanged) {
      // Re-checked inside the replacing transaction: an edit from another tab since the
      // export above makes this refuse, and the next attempt merges instead.
      const expected = localPrint;
      const after = await replaceBackupIf(db, parsed.value, (current) => fingerprintBackup(current) === expected);
      if (after) {
        return { outcome: "downloaded", mark: { revision: server.revision, fingerprint: fingerprintBackup(after) } };
      }
      continue;
    }

    await restoreBackup(db, parsed.value, "merge");
    const merged = await exportBackup(db, options);
    const mergedPrint = fingerprintBackup(merged);
    // This device added nothing the server lacked: no need to upload the same thing back.
    if (mergedPrint === fingerprintBackup(parsed.value)) {
      return { outcome: "downloaded", mark: { revision: server.revision, fingerprint: mergedPrint } };
    }
    const done = await upload(merged, mergedPrint, "merged");
    if (done) return done;
  }
  throw new SyncError("Another device kept syncing at the same moment. Try again in a moment.");
}

/**
 * True when this browser holds words last synced with a different account.
 * Syncing then would pour one person's vocabulary into another's account, so
 * the caller must ask first. An empty browser has nothing to mix.
 */
export async function holdsAnotherAccountsWords(
  db: LexiDatabase,
  linkedAccountId: string | null,
  accountId: string,
): Promise<boolean> {
  if (linkedAccountId === null || linkedAccountId === accountId) return false;
  return !isBackupEmpty(await exportBackup(db));
}
