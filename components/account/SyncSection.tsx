"use client";

import { Icon } from "../ui/Icon";
import { useAccount, type SyncStatus } from "./AccountProvider";

/** "just now", "5 minutes ago" or a clock time, for the last successful sync. */
export function describeSyncTime(at: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - Date.parse(at)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
  const date = new Date(at);
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return date.toDateString() === now.toDateString() ? `at ${time}` : `on ${date.toLocaleDateString()} at ${time}`;
}

export function describeSync(sync: SyncStatus, now: Date): string {
  if (sync.phase === "syncing") return "Syncing…";
  if (sync.phase === "error") return sync.message ?? "Syncing failed.";
  if (sync.lastSyncedAt === null) return "Not synced on this device yet.";
  return `Synced ${describeSyncTime(sync.lastSyncedAt, now)}.`;
}

/** Sync status and a manual Sync now, inside the signed-in account dialog. */
export function SyncSection() {
  const { sync, syncNow } = useAccount();
  const failed = sync.phase === "error";

  return (
    <div className="flex flex-col gap-[var(--space-3)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-4)]">
      <p
        role={failed ? "alert" : "status"}
        className={`flex items-start gap-[var(--space-2)] text-[length:var(--text-label)] ${failed ? "text-danger" : ""}`}
      >
        <Icon
          name={failed ? "cloud-alert" : sync.phase === "syncing" ? "loader" : "cloud-check"}
          size={20}
          className={`shrink-0 ${sync.phase === "syncing" ? "motion-safe:animate-spin" : ""}`}
        />
        {describeSync(sync, new Date())}
      </p>
      <p className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
        Words sync on their own a few seconds after each change and whenever LEXI comes back into view. They also
        stay in this browser, so LEXI keeps working offline.
      </p>
      <button
        type="button"
        className="pill pill-muted self-start"
        onClick={() => void syncNow()}
        disabled={sync.phase === "syncing"}
      >
        {failed ? "Try again" : "Sync now"}
      </button>
    </div>
  );
}
