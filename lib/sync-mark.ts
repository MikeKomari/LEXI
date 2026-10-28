/*
 * What this device last synced: the account, the server revision and a
 * fingerprint of the local data at that moment (application/sync.ts). Like
 * the last-backup time it describes this device, not the vocabulary, so it
 * lives in localStorage and is not part of a backup.
 */

import type { SyncMark } from "@/application/sync";

export const SYNC_MARK_KEY = "lexi-sync";
/**
 * The account this browser's words were last synced with. Unlike the mark it
 * survives log out, so a different account signing in later is noticed and
 * asked before the two vocabularies are mixed.
 */
export const LINKED_ACCOUNT_KEY = "lexi-sync-account";

export type StoredSyncMark = SyncMark & {
  accountId: string;
  syncedAt: string;
};

export function parseSyncMark(raw: string | null): StoredSyncMark | null {
  if (raw === null) return null;
  try {
    const value = JSON.parse(raw) as Partial<StoredSyncMark>;
    if (
      typeof value.accountId === "string" &&
      typeof value.revision === "number" &&
      typeof value.fingerprint === "string" &&
      typeof value.syncedAt === "string"
    ) {
      return value as StoredSyncMark;
    }
  } catch {
    // Unreadable: treated as never synced, which only means the next sync merges.
  }
  return null;
}

let memory: StoredSyncMark | null = null;

/** The mark for this account, or null when this device has never synced it. */
export function loadSyncMark(accountId: string): StoredSyncMark | null {
  let stored: StoredSyncMark | null;
  try {
    stored = parseSyncMark(window.localStorage.getItem(SYNC_MARK_KEY));
  } catch {
    stored = memory;
  }
  return stored?.accountId === accountId ? stored : null;
}

export function saveSyncMark(mark: StoredSyncMark): void {
  memory = mark;
  try {
    window.localStorage.setItem(SYNC_MARK_KEY, JSON.stringify(mark));
  } catch {
    // Blocked storage: the in-memory copy lasts for this visit.
  }
}

export function clearSyncMark(): void {
  memory = null;
  try {
    window.localStorage.removeItem(SYNC_MARK_KEY);
  } catch {
    // Nothing stored to clear.
  }
}

let linkedMemory: string | null = null;

export function loadLinkedAccount(): string | null {
  try {
    return window.localStorage.getItem(LINKED_ACCOUNT_KEY);
  } catch {
    return linkedMemory;
  }
}

export function saveLinkedAccount(accountId: string): void {
  linkedMemory = accountId;
  try {
    window.localStorage.setItem(LINKED_ACCOUNT_KEY, accountId);
  } catch {
    // Blocked storage: the in-memory copy lasts for this visit.
  }
}
