"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "../ui/Icon";
import { useLiveQuery } from "../useLiveQuery";
import { listLists } from "@/application/lists";
import { installWordPack, undoWordPackInstall, type PackInstallReceipt } from "@/application/word-packs";
import type { LexiDatabase } from "@/application/repositories";
import { parseWordPack, parseWordPackIndex, type WordPackSummary } from "@/domain/word-pack";

/** Where the bundled packs are served from (built by scripts/build-hsk-packs.mjs). */
export const PACK_BASE = "/packs/hsk3";

async function fetchJson(path: string): Promise<unknown> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status}).`);
  return response.json();
}

/**
 * Lists the HSK 3.0 levels LEXI ships with (TSD D-037). Adding one puts its
 * words straight into the vocabulary, ready to review, with one Undo.
 */
export function WordPackPicker({ db }: { db: LexiDatabase }) {
  const [packs, setPacks] = useState<readonly WordPackSummary[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<PackInstallReceipt | null>(null);
  const { data: lists = [] } = useLiveQuery((database) => listLists(database), []);

  useEffect(() => {
    let cancelled = false;
    fetchJson(`${PACK_BASE}/index.json`)
      .then((raw) => {
        const index = parseWordPackIndex(raw);
        if (cancelled) return;
        if (index.ok) setPacks(index.value.packs);
        else setLoadError(index.issues[0]?.message ?? "The word packs could not be read.");
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadError(cause instanceof Error ? cause.message : "The word packs could not be loaded.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const add = async (summary: WordPackSummary) => {
    setBusyId(summary.id);
    setError("");
    setReceipt(null);
    try {
      const pack = parseWordPack(await fetchJson(`${PACK_BASE}/${summary.file}`));
      if (!pack.ok) {
        setError(pack.issues[0]?.message ?? "This pack could not be read.");
        return;
      }
      const result = await installWordPack(db, pack.value);
      if (!result.ok) {
        setError(result.issues.map((entry) => entry.message).join(" "));
        return;
      }
      setReceipt(result.value);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The pack could not be added.");
    } finally {
      setBusyId(null);
    }
  };

  const undo = async () => {
    if (!receipt) return;
    const result = await undoWordPackInstall(db, receipt);
    if (!result.ok) {
      setError(result.issues.map((entry) => entry.message).join(" "));
      return;
    }
    setReceipt(null);
  };

  if (loadError) return <p className="card-sub text-danger">{loadError}</p>;
  if (!packs) return <p className="card-sub">Loading the HSK levels</p>;

  return (
    <div className="flex flex-col gap-[var(--space-2)]">
      <ul aria-label="HSK 3.0 levels" className="flex flex-col gap-[var(--space-1)]">
        {packs.map((summary) => {
          const owned = lists.find(({ list }) => list.name.toLowerCase() === summary.name.toLowerCase());
          return (
            <li
              key={summary.id}
              className="flex flex-wrap items-center gap-[var(--space-3)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] px-[var(--space-3)] py-[var(--space-2)]"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[length:var(--text-label)] font-[number:var(--weight-medium)]">{summary.name}</span>
                <span className="card-sub">
                  {summary.wordCount.toLocaleString()} words
                  {owned ? ` · ${owned.size.toLocaleString()} in your list` : ""}
                </span>
              </span>
              {owned && owned.size >= summary.wordCount ? (
                <span className="flex items-center gap-[var(--space-1)]">
                  <Link href={`/review?list=${encodeURIComponent(owned.list.id)}`} className="pill pill-action h-8 text-[length:var(--text-caption)]">
                    <Icon name="review" size={16} />
                    Review
                  </Link>
                  <Link href={`/lists?list=${encodeURIComponent(owned.list.id)}`} className="pill pill-muted h-8 text-[length:var(--text-caption)]">
                    Open list
                  </Link>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void add(summary)}
                  aria-label={`Add ${summary.name}`}
                  className="pill pill-action h-8 text-[length:var(--text-caption)] disabled:opacity-50"
                >
                  <Icon name="plus" size={16} />
                  {busyId === summary.id ? "Adding…" : owned ? "Add the rest" : "Add"}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {error && (
        <p role="alert" className="text-[length:var(--text-caption)] text-danger">
          {error}
        </p>
      )}

      {receipt && (
        <div role="status" className="card-sub flex flex-wrap items-center gap-[var(--space-2)]">
          <span>
            Added {receipt.listName}: {receipt.createdConceptIds.length.toLocaleString()} new words
            {receipt.reused > 0 ? `, ${receipt.reused.toLocaleString()} you already had` : ""}. New cards come in a few a day,
            most common first.
          </span>
          <Link href={`/review?list=${encodeURIComponent(receipt.listId)}`} className="underline">
            Start reviewing
          </Link>
          <button type="button" className="underline" onClick={() => void undo()}>
            Undo
          </button>
        </div>
      )}

      <p className="card-sub">
        Words come with pinyin and an English meaning. Japanese and Korean are not included. Word lists from{" "}
        <a href="https://github.com/drkameleon/complete-hsk-vocabulary" className="underline" target="_blank" rel="noreferrer">
          complete-hsk-vocabulary
        </a>{" "}
        (MIT), definitions from CC-CEDICT.
      </p>
    </div>
  );
}
