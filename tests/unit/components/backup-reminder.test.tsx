// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseProvider } from "@/components/DatabaseProvider";
import { BackupReminderCard } from "@/components/dashboard/BackupReminderCard";
import { deleteLexiDatabase } from "@/infrastructure/indexeddb/database";
import { LAST_BACKUP_KEY, loadLastBackup } from "@/lib/last-backup";

let databaseName: string;

beforeEach(() => {
  databaseName = `lexi-backup-reminder-${crypto.randomUUID()}`;
  // jsdom has no object URLs; the download itself is the browser's business.
  URL.createObjectURL = vi.fn(() => "blob:lexi");
  URL.revokeObjectURL = vi.fn();
});

afterEach(async () => {
  cleanup();
  window.localStorage.clear();
  await deleteLexiDatabase(databaseName);
});

function renderCard(hasData: boolean) {
  return render(
    <DatabaseProvider databaseName={databaseName}>
      <BackupReminderCard hasData={hasData} />
    </DatabaseProvider>,
  );
}

describe("the backup reminder card", () => {
  it("asks for a first backup, and goes away once one is downloaded", async () => {
    const user = userEvent.setup();
    renderCard(true);
    expect(await screen.findByText(/have not downloaded a backup yet/)).toBeDefined();

    const download = screen.getByRole("button", { name: /download backup/i });
    // The button waits for the database to open.
    await waitFor(() => expect((download as HTMLButtonElement).disabled).toBe(false));
    await user.click(download);
    await waitFor(() => expect(screen.queryByText("Time for a backup")).toBeNull());
    expect(loadLastBackup()).not.toBeNull();
    expect(URL.createObjectURL).toHaveBeenCalledOnce();
  });

  it("says how old the last backup is once a week has passed", async () => {
    window.localStorage.setItem(LAST_BACKUP_KEY, new Date(Date.now() - 12 * 24 * 60 * 60 * 1000).toISOString());
    renderCard(true);
    expect(await screen.findByText(/last backup was 12 days ago/)).toBeDefined();
  });

  it("stays hidden after a recent backup", () => {
    window.localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString());
    renderCard(true);
    expect(screen.queryByText("Time for a backup")).toBeNull();
  });

  it("stays hidden when there are no words to protect", () => {
    renderCard(false);
    expect(screen.queryByText("Time for a backup")).toBeNull();
  });
});
