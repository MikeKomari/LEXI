/*
 * When a backup file was last downloaded on this device. Everything LEXI holds
 * lives in one browser, so the dashboard uses this to nudge towards a fresh
 * copy. Like the profile it lives in localStorage and is not part of a backup:
 * it describes this device, not the vocabulary.
 */

export const LAST_BACKUP_KEY = "lexi-last-backup";
/** Days after a backup before the dashboard asks for another one. */
export const BACKUP_REMINDER_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

export function parseLastBackup(raw: string | null): string | null {
  if (raw === null) return null;
  return Number.isNaN(Date.parse(raw)) ? null : raw;
}

export type BackupReminder = {
  /** True when the dashboard should ask for a backup. */
  due: boolean;
  /** Whole days since the last backup, or null when there has never been one. */
  daysSince: number | null;
};

/** Whole days since `lastBackupAt`, never negative so a clock change cannot show "-1 days". */
export function daysSinceBackup(lastBackupAt: string, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - Date.parse(lastBackupAt)) / DAY_MS));
}

/** Nothing to protect means nothing to ask for, however old the last backup is. */
export function backupReminder(lastBackupAt: string | null, hasData: boolean, now: Date): BackupReminder {
  const daysSince = lastBackupAt === null ? null : daysSinceBackup(lastBackupAt, now);
  const due = hasData && (daysSince === null || daysSince >= BACKUP_REMINDER_DAYS);
  return { due, daysSince };
}

/** "today", "yesterday" or "12 days ago", for a sentence about the last backup. */
export function describeBackupAge(daysSince: number): string {
  if (daysSince === 0) return "today";
  if (daysSince === 1) return "yesterday";
  return `${daysSince} days ago`;
}

const listeners = new Set<() => void>();
let memory: string | null = null;

export function loadLastBackup(): string | null {
  try {
    return parseLastBackup(window.localStorage.getItem(LAST_BACKUP_KEY));
  } catch {
    return memory;
  }
}

export function recordBackup(at: Date): void {
  memory = at.toISOString();
  try {
    window.localStorage.setItem(LAST_BACKUP_KEY, memory);
  } catch {
    // Blocked storage: the in-memory copy lasts for this visit.
  }
  listeners.forEach((listener) => listener());
}

export function subscribeLastBackup(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === LAST_BACKUP_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
