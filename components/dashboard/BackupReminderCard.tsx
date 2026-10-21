"use client";

import Link from "next/link";
import { useState } from "react";
import { Card } from "../ui/Card";
import { Icon } from "../ui/Icon";
import { useLexiDatabase } from "../DatabaseProvider";
import { downloadBackup } from "../transfer/TransferScreen";
import { useLastBackup } from "../useLastBackup";
import { exportBackup } from "@/application/backup";
import { backupReminder, describeBackupAge, recordBackup } from "@/lib/last-backup";

/** Asks for a fresh backup when there are words and the last copy is a week old, or there is none. */
export function BackupReminderCard({ hasData }: { hasData: boolean }) {
  const { db } = useLexiDatabase();
  const lastBackup = useLastBackup();
  const [exporting, setExporting] = useState(false);

  if (lastBackup === undefined) return null;
  const { due, daysSince } = backupReminder(lastBackup, hasData, new Date());
  if (!due) return null;

  const download = async () => {
    if (!db) return;
    setExporting(true);
    try {
      downloadBackup(await exportBackup(db));
      recordBackup(new Date());
    } finally {
      setExporting(false);
    }
  };

  return (
    <Card
      title="Time for a backup"
      subtitle={
        daysSince === null
          ? "You have not downloaded a backup yet. Your words live only in this browser."
          : `Your last backup was ${describeBackupAge(daysSince)}. Your words live only in this browser.`
      }
      className="tint-warm-a"
    >
      <div className="flex flex-wrap items-center gap-[var(--space-2)]">
        <button type="button" onClick={() => void download()} disabled={!db || exporting} className="pill pill-action">
          <Icon name="download" size={16} />
          {exporting ? "Preparing" : "Download backup"}
        </button>
        <Link href="/transfer" className="pill">
          Import and export
        </Link>
      </div>
    </Card>
  );
}
