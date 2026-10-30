// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BACKUP_REMINDER_DAYS,
  LAST_BACKUP_KEY,
  backupReminder,
  describeBackupAge,
  loadLastBackup,
  parseLastBackup,
  recordBackup,
  subscribeLastBackup,
} from "@/lib/last-backup";

const NOW = new Date("2026-10-21T12:00:00.000Z");

function daysBefore(days: number): string {
  return new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("backup reminder", () => {
  it("asks when there are words and no backup has ever been downloaded", () => {
    expect(backupReminder(null, true, NOW)).toEqual({ due: true, daysSince: null });
  });

  it("stays quiet with nothing to protect, however old the backup is", () => {
    expect(backupReminder(null, false, NOW).due).toBe(false);
    expect(backupReminder(daysBefore(90), false, NOW).due).toBe(false);
  });

  it("waits a week after a backup before asking again", () => {
    expect(backupReminder(daysBefore(BACKUP_REMINDER_DAYS - 1), true, NOW)).toEqual({ due: false, daysSince: 6 });
    expect(backupReminder(daysBefore(BACKUP_REMINDER_DAYS), true, NOW)).toEqual({ due: true, daysSince: 7 });
  });

  it("never counts negative days when the clock is behind the stored time", () => {
    expect(backupReminder(daysBefore(-2), true, NOW)).toEqual({ due: false, daysSince: 0 });
  });

  it("describes the age in words", () => {
    expect(describeBackupAge(0)).toBe("today");
    expect(describeBackupAge(1)).toBe("yesterday");
    expect(describeBackupAge(12)).toBe("12 days ago");
  });
});

describe("last backup storage", () => {
  it("is null before any backup", () => {
    expect(loadLastBackup()).toBeNull();
  });

  it("records the time and tells subscribers", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeLastBackup(listener);
    recordBackup(NOW);
    unsubscribe();

    expect(window.localStorage.getItem(LAST_BACKUP_KEY)).toBe(NOW.toISOString());
    expect(loadLastBackup()).toBe(NOW.toISOString());
    expect(listener).toHaveBeenCalledOnce();
  });

  it("ignores a stored value that is not a date", () => {
    expect(parseLastBackup("not a date")).toBeNull();
    window.localStorage.setItem(LAST_BACKUP_KEY, "garbage");
    expect(loadLastBackup()).toBeNull();
  });

  it("keeps the time in memory when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    recordBackup(NOW);
    expect(loadLastBackup()).toBe(NOW.toISOString());
  });
});
