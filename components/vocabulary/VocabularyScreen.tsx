"use client";

import { useEffect, useRef, useState } from "react";
import { Card } from "../ui/Card";
import { SegmentedPills } from "../ui/SegmentedPills";
import { ConceptCard } from "./ConceptCard";
import { useLexiDatabase } from "../DatabaseProvider";
import { useLiveQuery } from "../useLiveQuery";
import { collectTags, listVocabulary, vocabularyCounts } from "@/application/vocabulary";
import type { LanguageCode } from "@/domain/language";
import { onFocusRequest } from "@/lib/focus-request";

const LANGUAGE_FILTERS = ["All", "Chinese", "Japanese", "Korean"] as const;
type LanguageFilter = (typeof LANGUAGE_FILTERS)[number];

// Rendering every card at once got slow past a few hundred concepts.
const PAGE_SIZE = 30;

function filterToLanguage(value: LanguageFilter): LanguageCode | "all" {
  if (value === "Chinese") return "zh";
  if (value === "Japanese") return "ja";
  if (value === "Korean") return "ko";
  return "all";
}

export function VocabularyScreen() {
  const { db, status, error } = useLexiDatabase();
  const searchRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [language, setLanguage] = useState<LanguageCode | "all">("all");
  const [tag, setTag] = useState<string>("all");
  const [visible, setVisible] = useState(PAGE_SIZE);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 140);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => setVisible(PAGE_SIZE), [debounced, language, tag]);

  useEffect(() => onFocusRequest("search", () => searchRef.current?.focus()), []);

  // "/" jumps to the search box, unless you are already typing somewhere.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      searchRef.current?.focus();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Counts and tags do not depend on the filters, so typing does not re-read them.
  const { data: counts } = useLiveQuery((database) => vocabularyCounts(database), []);
  const { data: tags = [] } = useLiveQuery((database) => collectTags(database), []);
  const { data: rows = [], loading } = useLiveQuery(
    (database) => listVocabulary(database, { query: debounced, language, tag }),
    [debounced, language, tag],
  );

  const activeFilter = LANGUAGE_FILTERS.find((option) => filterToLanguage(option) === language) ?? "All";
  const shown = rows.slice(0, visible);

  return (
    <>
      <h1 className="page-title">Vocabulary</h1>
      <p className="card-sub">
        Every concept with its Chinese, Japanese and Korean entries.
      </p>

      {error && (
        <p className="rounded-[var(--radius-inner)] bg-[var(--color-icon-tile-warm)] p-[var(--space-3)] text-[length:var(--text-label)]">
          {error}
        </p>
      )}

      {counts && (
        <Card title="Your lexicon" subtitle="Counts across everything stored locally">
          <dl className="grid grid-cols-2 gap-[var(--space-4)] md:grid-cols-4">
            <div>
              <dt className="card-sub">Concepts</dt>
              <dd className="stat-value">{counts.concepts}</dd>
            </div>
            <div>
              <dt className="card-sub">Chinese entries</dt>
              <dd className="stat-value">{counts.byLanguage.zh}</dd>
            </div>
            <div>
              <dt className="card-sub">Japanese entries</dt>
              <dd className="stat-value">{counts.byLanguage.ja}</dd>
            </div>
            <div>
              <dt className="card-sub">Korean entries</dt>
              <dd className="stat-value">{counts.byLanguage.ko}</dd>
            </div>
          </dl>
          <p className="card-sub">
            {counts.examples} {counts.examples === 1 ? "example" : "examples"} and {counts.relationships}{" "}
            typed {counts.relationships === 1 ? "relationship" : "relationships"}.
          </p>
        </Card>
      )}

      <Card
        title={rows.length === 1 ? "1 concept" : `${rows.length} concepts`}
        subtitle="Filter by language, tag or text"
        control={
          <div className="flex flex-col gap-[var(--space-1)]">
            <label className="sr-only" htmlFor="vocabulary-search">
              Search vocabulary
            </label>
            <input
              id="vocabulary-search"
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && query) {
                  event.preventDefault();
                  setQuery("");
                }
              }}
              placeholder="Search any language  /"
              className="w-full rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)] md:w-[240px]"
            />
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-[var(--space-3)]">
          <SegmentedPills
            options={LANGUAGE_FILTERS}
            value={activeFilter}
            label="Filter by language"
            onChange={(value) => setLanguage(filterToLanguage(value))}
          />
          {tags.length > 0 && (
            <div className="flex flex-col gap-[var(--space-1)]">
              <label className="sr-only" htmlFor="vocabulary-tag">
                Filter by tag
              </label>
              <select
                id="vocabulary-tag"
                value={tag}
                onChange={(event) => setTag(event.target.value)}
                className="rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)]"
              >
                <option value="all">Every tag</option>
                {tags.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {status === "error" ? null : loading ? (
          <p className="card-sub">Opening your local database</p>
        ) : rows.length === 0 ? (
          <p className="card-sub">
            {counts && counts.concepts > 0
              ? "No concepts match these filters. Try clearing the search or switching language."
              : "Nothing here yet. Capture words in the inbox, enrich them, then come back."}
          </p>
        ) : (
          <div className="flex flex-col gap-[var(--space-4)]">
            {db &&
              shown.map((row) => <ConceptCard key={row.concept.id} row={row} db={db} />)}
            {rows.length > shown.length && (
              <button
                type="button"
                onClick={() => setVisible((current) => current + PAGE_SIZE)}
                className="pill h-9 self-center"
              >
                Show {Math.min(PAGE_SIZE, rows.length - shown.length)} more of{" "}
                {rows.length - shown.length}
              </button>
            )}
          </div>
        )}
      </Card>
    </>
  );
}
