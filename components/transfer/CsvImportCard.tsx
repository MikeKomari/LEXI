"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Card } from "../ui/Card";
import { Icon } from "../ui/Icon";
import { useLexiDatabase } from "../DatabaseProvider";
import {
  commitLegacyImport,
  exportVocabularyCsv,
  previewLegacyImport,
  type LegacyImportPreview,
  type LegacyImportResult,
} from "@/application/legacy-import";
import { LEGACY_COLUMNS } from "@/domain/legacy-csv";
import { downloadText } from "@/lib/download";

const SAMPLE_ROWS = 5;

export function CsvImportCard() {
  const { db } = useLexiDatabase();
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<LegacyImportPreview | null>(null);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LegacyImportResult | null>(null);
  const [error, setError] = useState("");
  const [exportNote, setExportNote] = useState("");

  const download = async () => {
    if (!db) return;
    const exported = await exportVocabularyCsv(db);
    downloadText(`lexi-vocabulary-${new Date().toISOString().slice(0, 10)}.csv`, exported.text, "text/csv");
    setExportNote(
      `${exported.words} words written.` +
        (exported.skippedWithoutChinese > 0
          ? ` ${exported.skippedWithoutChinese} with no Chinese entry were left out, since the sheet is keyed on ${LEGACY_COLUMNS.hanzi}.`
          : ""),
    );
  };

  const reset = () => {
    setPreview(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  const chooseFile = async (file: File | undefined) => {
    setResult(null);
    setError("");
    if (!file || !db) return;
    setFileName(file.name);
    setPreview(await previewLegacyImport(db, await file.text()));
  };

  const commit = async () => {
    if (!db || !preview) return;
    setBusy(true);
    const outcome = await commitLegacyImport(db, preview.importable);
    setBusy(false);
    if (!outcome.ok) {
      setError(`Nothing was imported. ${outcome.issues.map((entry) => `${entry.path}: ${entry.message}`).join(" ")}`);
      return;
    }
    setResult(outcome.value);
    reset();
  };

  return (
    <Card
      title="Vocabulary spreadsheet"
      subtitle={`CSV with a "${LEGACY_COLUMNS.hanzi}" column, one word per row`}
      control={
        <button type="button" onClick={() => void download()} disabled={!db} className="pill pill-muted">
          <Icon name="download" size={16} />
          Download as CSV
        </button>
      }
    >
      <p className="card-sub">
        LEXI reads the {Object.keys(LEGACY_COLUMNS).length} columns of the original vocabulary sheet by
        name: Chinese, pinyin, meaning, an example, Japanese and Korean equivalents, collocations,
        review status and tags. Columns it does not use are kept with the word, not dropped. Words you
        already have are skipped. Downloading writes the same columns, so the file opens in any
        spreadsheet and imports back.
      </p>
      {exportNote && (
        <p role="status" className="card-sub">
          {exportNote}
        </p>
      )}

      <div className="flex flex-col gap-[var(--space-1)]">
        <label className="card-sub" htmlFor="csv-file">
          CSV file
        </label>
        <input
          id="csv-file"
          ref={fileInput}
          type="file"
          accept="text/csv,.csv,.tsv,.txt"
          onChange={(event) => void chooseFile(event.target.files?.[0])}
          className="text-[length:var(--text-label)] file:mr-[var(--space-3)] file:rounded-[var(--radius-pill)] file:border-0 file:bg-[var(--color-surface-inset)] file:px-[var(--space-4)] file:py-[var(--space-2)] file:text-[var(--color-ink)]"
        />
      </div>

      {preview && (
        <div className="flex flex-col gap-[var(--space-3)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)]">
          <p className="text-[length:var(--text-label)]">
            <span className="font-[number:var(--weight-medium)]">{fileName}</span>:{" "}
            {preview.importable.length} new words ({preview.byLanguage.ja} with Japanese,{" "}
            {preview.byLanguage.ko} with Korean), {preview.examples} examples and{" "}
            {preview.collocations} collocations.
          </p>

          {preview.importable.length > 0 && (
            <ul className="flex flex-col gap-[var(--space-1)]">
              {preview.importable.slice(0, SAMPLE_ROWS).map((row) => (
                <li key={row.line} className="flex flex-wrap items-baseline gap-[var(--space-2)]">
                  <span className="cjk cjk-zh text-[length:var(--text-course-title)]">{row.zh.writtenForm}</span>
                  <span className="card-sub">{row.zh.reading}</span>
                  <span className="text-[length:var(--text-label)]">{row.label}</span>
                  {row.ja && <span className="cjk cjk-ja card-sub">{row.ja.writtenForm}</span>}
                  {row.ko && <span className="cjk cjk-ko card-sub">{row.ko.writtenForm}</span>}
                </li>
              ))}
              {preview.importable.length > SAMPLE_ROWS && (
                <li className="card-sub">and {preview.importable.length - SAMPLE_ROWS} more</li>
              )}
            </ul>
          )}

          {preview.reading.unknownColumns.length > 0 && (
            <p className="card-sub">
              Kept as extra fields: {preview.reading.unknownColumns.join(", ")}.
            </p>
          )}

          {(preview.skipped.length > 0 || preview.reading.problems.length > 0) && (
            <details className="text-[length:var(--text-caption)]">
              <summary className="cursor-pointer">
                {preview.skipped.length} skipped, {preview.reading.problems.length} could not be read
              </summary>
              <ul className="mt-[var(--space-2)] flex flex-col gap-[var(--space-1)] pl-[var(--space-4)]">
                {preview.skipped.map((row) => (
                  <li key={`s-${row.line}`}>
                    Line {row.line}, <span className="cjk">{row.writtenForm}</span>: {row.reason}
                  </li>
                ))}
                {preview.reading.problems.map((problem) => (
                  <li key={`p-${problem.line}`} className="text-danger">
                    Line {problem.line}: {problem.message}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <div className="flex flex-wrap gap-[var(--space-2)]">
            <button
              type="button"
              onClick={() => void commit()}
              disabled={busy || preview.importable.length === 0}
              className="pill pill-action"
            >
              <Icon name="upload" size={16} />
              {busy ? "Importing" : `Import ${preview.importable.length} words`}
            </button>
            <button type="button" onClick={reset} className="pill pill-muted">
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-[length:var(--text-caption)] text-danger">
          {error}
        </p>
      )}

      {result && (
        <p role="status" className="text-[length:var(--text-label)]">
          Imported {result.concepts} words with {result.entries} language entries, {result.examples} examples
          and {result.relationships} collocation links.{" "}
          <Link href="/vocabulary" className="underline">
            Open your vocabulary
          </Link>
        </p>
      )}
    </Card>
  );
}
