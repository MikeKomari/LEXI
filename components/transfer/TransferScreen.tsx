"use client";

import { useRef, useState } from "react";
import { Card } from "../ui/Card";
import { CsvImportCard } from "./CsvImportCard";
import { Icon } from "../ui/Icon";
import { useLexiDatabase } from "../DatabaseProvider";
import { useLastBackup } from "../useLastBackup";
import { useLiveQuery } from "../useLiveQuery";
import {
  backupFileName,
  exportBackup,
  readBackupText,
  restoreBackup,
  serializeBackup,
  summarizeBackup,
  type BackupSummary,
  type RestoreMode,
  type RestoreReport,
} from "@/application/backup";
import type { Backup } from "@/domain/backup";
import type { DomainIssue } from "@/domain/errors";
import { downloadText } from "@/lib/download";
import { daysSinceBackup, describeBackupAge, recordBackup } from "@/lib/last-backup";

export function downloadBackup(backup: Backup): void {
  downloadText(backupFileName(backup), serializeBackup(backup), "application/json");
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

function SummaryList({ summary }: { summary: Omit<BackupSummary, "exportedAt" | "applicationVersion"> }) {
  const rows: [string, number][] = [
    ["Words", summary.words],
    ["Language entries", summary.entries],
    ["Examples", summary.examples],
    ["Relationships", summary.relationships],
    ["Review schedules", summary.reviewStates],
    ["Ratings in history", summary.reviewLog],
    ["Inbox captures", summary.captureItems],
    ["Lists", summary.lists],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-[var(--space-4)] gap-y-[var(--space-1)] sm:grid-cols-4">
      {rows.map(([label, count]) => (
        <div key={label} className="flex flex-col">
          <dt className="card-sub">{label}</dt>
          <dd className="text-[length:var(--text-course-title)] font-[number:var(--weight-medium)]">{count}</dd>
        </div>
      ))}
    </dl>
  );
}

type Staged = { backup: Backup; fileName: string };

export function TransferScreen() {
  const { db, error: dbError } = useLexiDatabase();
  const fileInput = useRef<HTMLInputElement>(null);

  const { data: current } = useLiveQuery(async (database) => summarizeBackup(await exportBackup(database)), []);
  const lastBackup = useLastBackup();

  const [exporting, setExporting] = useState(false);
  const [staged, setStaged] = useState<Staged | null>(null);
  const [issues, setIssues] = useState<readonly DomainIssue[]>([]);
  const [mode, setMode] = useState<RestoreMode>("merge");
  const [confirmed, setConfirmed] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [report, setReport] = useState<RestoreReport | null>(null);
  const [failure, setFailure] = useState("");
  // What was here before the last restore, kept in memory so it can be put back.
  const [previous, setPrevious] = useState<Backup | null>(null);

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

  const chooseFile = async (file: File | undefined) => {
    setReport(null);
    setFailure("");
    setConfirmed(false);
    if (!file) return;
    const result = readBackupText(await file.text());
    if (!result.ok) {
      setStaged(null);
      setIssues(result.issues);
      return;
    }
    setIssues([]);
    setStaged({ backup: result.value, fileName: file.name });
  };

  const restore = async () => {
    if (!db || !staged) return;
    setRestoring(true);
    setFailure("");
    try {
      const snapshot = await exportBackup(db);
      const result = await restoreBackup(db, staged.backup, mode);
      setPrevious(snapshot);
      setReport(result);
      setStaged(null);
      if (fileInput.current) fileInput.current.value = "";
    } catch (error) {
      setFailure(
        `Nothing was changed. ${error instanceof Error ? error.message : "The restore could not be written."}`,
      );
    } finally {
      setRestoring(false);
    }
  };

  const undo = async () => {
    if (!db || !previous) return;
    setRestoring(true);
    try {
      await restoreBackup(db, previous, "replace");
      setPrevious(null);
      setReport(null);
    } finally {
      setRestoring(false);
    }
  };

  const canRestore = staged !== null && !restoring && (mode === "merge" || confirmed);

  return (
    <>
      <h1 className="page-title">Import and export</h1>
      <p className="card-sub">
        Everything LEXI knows lives in this browser. A backup file is the copy you own: keep one
        somewhere safe, or use it to move your words to another device.
      </p>

      {dbError && (
        <p className="rounded-[var(--radius-inner)] bg-[var(--color-icon-tile-warm)] p-[var(--space-3)] text-[length:var(--text-label)]">
          {dbError}
        </p>
      )}

      <Card
        title="Back up"
        subtitle="One JSON file with every word, example, link, list and review"
        control={
          <button
            type="button"
            onClick={() => void download()}
            disabled={!db || exporting}
            className="pill pill-action"
          >
            <Icon name="download" size={16} />
            {exporting ? "Preparing" : "Download backup"}
          </button>
        }
      >
        {current ? <SummaryList summary={current} /> : <p className="card-sub">Reading your local database</p>}
        {lastBackup !== undefined && (
          <p className="card-sub">
            {lastBackup === null
              ? "No backup has been downloaded on this device yet."
              : `Last backup downloaded ${describeBackupAge(daysSinceBackup(lastBackup, new Date()))}.`}
          </p>
        )}
        <p className="card-sub flex items-start gap-[var(--space-2)]">
          <Icon name="lock" size={16} />
          The file is personal data: it holds your whole vocabulary and review history. LEXI never
          uploads it anywhere, so where it goes next is up to you.
        </p>
      </Card>

      <Card title="Restore" subtitle="Read a LEXI backup file. Nothing changes until you confirm.">
        <div className="flex flex-col gap-[var(--space-1)]">
          <label className="card-sub" htmlFor="backup-file">
            Backup file
          </label>
          <input
            id="backup-file"
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            onChange={(event) => void chooseFile(event.target.files?.[0])}
            className="text-[length:var(--text-label)] file:mr-[var(--space-3)] file:rounded-[var(--radius-pill)] file:border-0 file:bg-[var(--color-surface-inset)] file:px-[var(--space-4)] file:py-[var(--space-2)] file:text-[var(--color-ink)]"
          />
        </div>

        {issues.length > 0 && (
          <div role="alert" className="flex flex-col gap-[var(--space-1)] text-[length:var(--text-caption)] text-danger">
            <p>This file cannot be restored. Your data is untouched.</p>
            <ul className="list-disc pl-[var(--space-5)]">
              {issues.slice(0, 8).map((entry, index) => (
                <li key={`${entry.path}-${index}`}>
                  {entry.path}: {entry.message}
                </li>
              ))}
              {issues.length > 8 && <li>and {issues.length - 8} more problems</li>}
            </ul>
          </div>
        )}

        {staged && (
          <div className="flex flex-col gap-[var(--space-3)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)]">
            <p className="text-[length:var(--text-label)]">
              <span className="font-[number:var(--weight-medium)]">{staged.fileName}</span>, exported{" "}
              {formatDate(staged.backup.exportedAt)} by LEXI {staged.backup.applicationVersion}
            </p>
            <SummaryList summary={summarizeBackup(staged.backup)} />

            <fieldset className="flex flex-col gap-[var(--space-2)]">
              <legend className="card-sub mb-[var(--space-1)]">How to restore</legend>
              <label className="flex items-start gap-[var(--space-2)] text-[length:var(--text-label)]">
                <input
                  type="radio"
                  name="restore-mode"
                  value="merge"
                  checked={mode === "merge"}
                  onChange={() => setMode("merge")}
                  className="mt-1 accent-[var(--color-action)]"
                />
                <span>
                  <span className="font-[number:var(--weight-medium)]">Merge.</span> Keep what is here
                  and add what the file has. Where both hold the same word, the newer edit wins.
                  Nothing is deleted.
                </span>
              </label>
              <label className="flex items-start gap-[var(--space-2)] text-[length:var(--text-label)]">
                <input
                  type="radio"
                  name="restore-mode"
                  value="replace"
                  checked={mode === "replace"}
                  onChange={() => setMode("replace")}
                  className="mt-1 accent-[var(--color-action)]"
                />
                <span>
                  <span className="font-[number:var(--weight-medium)]">Replace.</span> Delete
                  everything in this browser and load the file instead.
                </span>
              </label>
            </fieldset>

            {mode === "replace" && current && (
              <label className="flex items-start gap-[var(--space-2)] text-[length:var(--text-label)] text-danger">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  className="mt-1 h-4 w-4 accent-[var(--color-action)]"
                />
                <span>
                  I understand that {plural(current.words, "word")} and{" "}
                  {plural(current.reviewLog, "rating")} in this browser will be replaced.
                </span>
              </label>
            )}

            <div className="flex flex-wrap gap-[var(--space-2)]">
              <button
                type="button"
                onClick={() => void restore()}
                disabled={!canRestore}
                className="pill pill-action"
              >
                <Icon name="upload" size={16} />
                {restoring ? "Restoring" : mode === "merge" ? "Merge this backup" : "Replace with this backup"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStaged(null);
                  if (fileInput.current) fileInput.current.value = "";
                }}
                className="pill pill-muted"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {failure && (
          <p role="alert" className="text-[length:var(--text-caption)] text-danger">
            {failure}
          </p>
        )}

        {report && (
          <div role="status" className="flex flex-col gap-[var(--space-2)]">
            <p className="text-[length:var(--text-label)]">
              {report.mode === "merge" ? "Merged." : "Restored."} {plural(report.written.words, "word")},{" "}
              {plural(report.written.entries, "entry", "entries")} and{" "}
              {plural(report.written.reviewLog, "rating")} written.
            </p>
            {previous && (
              <div className="flex flex-wrap gap-[var(--space-2)]">
                <button
                  type="button"
                  onClick={() => void undo()}
                  disabled={restoring}
                  className="pill pill-muted text-[length:var(--text-caption)]"
                >
                  <Icon name="restore" size={16} />
                  Undo the restore
                </button>
                <button
                  type="button"
                  onClick={() => downloadBackup(previous)}
                  className="pill pill-muted text-[length:var(--text-caption)]"
                >
                  <Icon name="download" size={16} />
                  Download what was here before
                </button>
              </div>
            )}
          </div>
        )}
      </Card>

      <CsvImportCard />
    </>
  );
}
