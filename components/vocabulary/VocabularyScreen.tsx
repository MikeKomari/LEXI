"use client";

import { useCallback, useEffect, useState } from "react";
import { Card } from "../ui/Card";
import { SegmentedPills } from "../ui/SegmentedPills";
import { ConceptCard } from "./ConceptCard";
import { useLexiDatabase } from "../DatabaseProvider";
import {
  collectTags,
  listVocabulary,
  vocabularyCounts,
  type ConceptWithEntries,
  type VocabularyCounts,
} from "@/application/vocabulary";
import type { LanguageCode } from "@/domain/language";

const LANGUAGE_FILTERS = ["All", "Chinese", "Japanese", "Korean"] as const;
type LanguageFilter = (typeof LANGUAGE_FILTERS)[number];

function filterToLanguage(value: LanguageFilter): LanguageCode | "all" {
  if (value === "Chinese") return "zh";
  if (value === "Japanese") return "ja";
  if (value === "Korean") return "ko";
  return "all";
}

export function VocabularyScreen() {
  const { db, status, error } = useLexiDatabase();

  const [rows, setRows] = useState<readonly ConceptWithEntries[]>([]);
  const [counts, setCounts] = useState<VocabularyCounts | null>(null);
  const [tags, setTags] = useState<readonly string[]>([]);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [language, setLanguage] = useState<LanguageCode | "all">("all");
  const [tag, setTag] = useState<string>("all");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 140);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    if (!db) return;
    const [next, nextCounts, nextTags] = await Promise.all([
      listVocabulary(db, { query: debounced, language, tag }),
      vocabularyCounts(db),
      collectTags(db),
    ]);
    setRows(next);
    setCounts(nextCounts);
    setTags(nextTags);
    setLoading(false);
  }, [db, debounced, language, tag]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeFilter = LANGUAGE_FILTERS.find((option) => filterToLanguage(option) === language) ?? "All";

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
            {counts.examples} examples and {counts.relationships} typed relationships.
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
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search any language"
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

        {loading && status === "opening" ? (
          <p className="card-sub">Opening your local database</p>
        ) : rows.length === 0 ? (
          <p className="card-sub">
            {counts && counts.concepts > 0
              ? "No concepts match these filters. Try clearing the search or switching language."
              : "Nothing here yet. Capture words in the inbox, enrich them, then come back."}
          </p>
        ) : (
          <div className="flex flex-col gap-[var(--space-4)]">
            {rows.map((row) => (
              <ConceptCard
                key={row.concept.id}
                row={row}
                db={db!}
                onChanged={() => void load()}
              />
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
