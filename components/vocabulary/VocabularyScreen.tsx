"use client";

import { AnimatePresence, motion } from "motion/react";
import { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../ui/Icon";
import { SegmentedPills } from "../ui/SegmentedPills";
import { ConceptPanel } from "./ConceptPanel";
import { useLexiDatabase } from "../DatabaseProvider";
import { useLiveQuery } from "../useLiveQuery";
import { BulkBar, type BulkResult } from "./BulkBar";
import { bulkChangeSize, undoBulkChange } from "@/application/bulk";
import { undoMerge, type MergeReceipt } from "@/application/merge";
import {
  collectTags,
  groupVocabulary,
  listVocabulary,
  restoreConcept,
  vocabularyCounts,
  type ConceptWithEntries,
  type VocabularyGrouping,
  type VocabularyShow,
} from "@/application/vocabulary";
import type { ReviewStatus } from "@/domain/entities";
import { LANGUAGE_TAG, type LanguageCode } from "@/domain/language";
import { onFocusRequest } from "@/lib/focus-request";

const LANGUAGE_FILTERS = ["All", "Chinese", "Japanese", "Korean"] as const;
type LanguageFilter = (typeof LANGUAGE_FILTERS)[number];

const GROUPINGS: readonly { value: VocabularyGrouping; label: string }[] = [
  { value: "none", label: "No grouping" },
  { value: "tag", label: "Group by tag" },
  { value: "status", label: "Group by review status" },
  { value: "character", label: "Group by shared character" },
];

const STATUS_LABEL: Record<ReviewStatus, string> = {
  new: "New",
  learning: "Learning",
  relearning: "Relearning",
  familiar: "Familiar",
  review: "Review",
  mastered: "Mastered",
};

// Phones keep Chinese, meaning and status; the Japanese and Korean columns join from md.
const COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_76px] md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1.6fr)_88px] items-center gap-[var(--space-3)]";
// The same with a leading check column, while picking words for a bulk edit.
const SELECT_COLUMNS =
  "grid grid-cols-[18px_minmax(0,1fr)_minmax(0,1.4fr)_76px] md:grid-cols-[18px_minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1.6fr)_88px] items-center gap-[var(--space-3)]";

function filterToLanguage(value: LanguageFilter): LanguageCode | "all" {
  if (value === "Chinese") return "zh";
  if (value === "Japanese") return "ja";
  if (value === "Korean") return "ko";
  return "all";
}

const WIDE = "(min-width: 1024px)";

/** True when the detail panel can sit beside the table instead of over it. */
function useWideLayout(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}

function FormCell({ row, language }: { row: ConceptWithEntries; language: LanguageCode }) {
  const entry = row.entries.find((item) => item.language === language);
  const visibility = language === "zh" ? "flex" : "hidden md:flex";
  if (!entry) return <span className={`${visibility} text-[var(--color-ink-muted)]`}>–</span>;
  return (
    <span className={`${visibility} min-w-0 flex-col`}>
      <span lang={LANGUAGE_TAG[language]} className={`cjk-${language} truncate text-[length:var(--text-course-title)] font-[number:var(--weight-medium)] leading-tight`}>
        {entry.writtenForm}
      </span>
      <span className="truncate text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">{entry.reading}</span>
    </span>
  );
}

type VocabRowProps = {
  row: ConceptWithEntries;
  active: boolean;
  /** Set while picking words for a bulk edit: whether this one is picked. */
  picked?: boolean;
  onSelect: (id: string, range: boolean) => void;
};

// Memoised so selecting a word re-renders two rows, not the whole list.
const VocabRow = memo(function VocabRow({ row, active, picked, onSelect }: VocabRowProps) {
  const selecting = picked !== undefined;
  const highlighted = selecting ? picked : active;
  return (
    <li className="vocab-row">
      <button
        type="button"
        data-row={row.concept.id}
        onClick={(event) => onSelect(row.concept.id, event.shiftKey)}
        aria-current={!selecting && active ? "true" : undefined}
        aria-pressed={selecting ? picked : undefined}
        className={`${selecting ? SELECT_COLUMNS : COLUMNS} w-full rounded-[var(--radius-inner)] px-[var(--space-3)] py-[var(--space-2)] text-left transition-colors duration-[var(--motion-fast)] ${
          highlighted ? "bg-[var(--color-accent-lavender-soft)]" : "hover:bg-[var(--color-surface-inset)]"
        }`}
      >
        {selecting && (
          <span
            aria-hidden="true"
            className={`flex h-[18px] w-[18px] items-center justify-center rounded-[4px] border ${
              picked
                ? "border-[var(--color-action)] bg-[var(--color-action)] text-[var(--color-on-action)]"
                : "border-[color:color-mix(in_srgb,var(--color-ink)_30%,transparent)]"
            }`}
          >
            {picked && <Icon name="check" size={16} />}
          </span>
        )}
        <FormCell row={row} language="zh" />
        <FormCell row={row} language="ja" />
        <FormCell row={row} language="ko" />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[length:var(--text-label)]">{row.concept.label}</span>
          {row.concept.tags.length > 0 && (
            <span className="truncate text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
              {row.concept.tags.join(" · ")}
            </span>
          )}
        </span>
        <span className="flex items-center gap-[var(--space-1)] text-[length:var(--text-caption)]">
          {row.due && (
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-[var(--radius-pill)] bg-[var(--color-accent-pink-strong)]"
              title="Due for review"
              aria-label="due"
            />
          )}
          {STATUS_LABEL[row.status]}
        </span>
      </button>
    </li>
  );
});

// Rows painted straight away; the rest follow in an interruptible render.
const FIRST_PAINT_ROWS = 80;

export function VocabularyScreen() {
  const { db, status, error } = useLexiDatabase();
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const wide = useWideLayout();

  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [language, setLanguage] = useState<LanguageCode | "all">("all");
  const [tag, setTag] = useState<string>("all");
  const [grouping, setGrouping] = useState<VocabularyGrouping>("none");
  const [show, setShow] = useState<VocabularyShow>("active");
  const [archived, setArchived] = useState<{ id: string; label: string } | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Picking words for a bulk edit replaces opening them in the panel.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const anchorRef = useRef<string | null>(null);
  const [bulk, setBulk] = useState<BulkResult | null>(null);
  const [merged, setMerged] = useState<{ receipt: MergeReceipt; keptLabel: string } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 140);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => onFocusRequest("search", () => searchRef.current?.focus()), []);

  /*
   * On narrow screens the panel opens over the list. The sheet scrolls on its
   * own (not .scroll-area, which phones turn off so the page scrolls instead),
   * and the page behind is held still, so a swipe moves the word details and
   * never the list underneath.
   */
  const sheetOpen = !wide && db !== null && selectedId !== null;
  useEffect(() => {
    if (!sheetOpen) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, [sheetOpen]);

  // "/" jumps to search; Escape closes the panel.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, select, [contenteditable='true']");
      if (event.key === "/" && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === "Escape" && !typing && selecting) {
        stopSelecting();
      } else if (event.key === "Escape" && !typing && selectedId) {
        closePanel();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const { data: counts } = useLiveQuery((database) => vocabularyCounts(database), []);
  const { data: tags = [] } = useLiveQuery((database) => collectTags(database), []);
  const { data: rows = [], loading } = useLiveQuery(
    (database) => listVocabulary(database, { query: debounced, language, tag, show }),
    [debounced, language, tag, show],
  );

  const groups = useMemo(() => groupVocabulary(rows, grouping), [rows, grouping]);

  /*
   * A thousand rows take a few hundred milliseconds to create. The first screen
   * renders at once and the rest is a transition, which React can interrupt, so
   * typing and clicking stay responsive while the long list fills in.
   */
  const [rowBudget, setRowBudget] = useState(FIRST_PAINT_ROWS);
  useEffect(() => {
    setRowBudget(FIRST_PAINT_ROWS);
    const timer = setTimeout(() => startTransition(() => setRowBudget(Number.POSITIVE_INFINITY)), 0);
    return () => clearTimeout(timer);
  }, [groups]);
  const activeFilter = LANGUAGE_FILTERS.find((option) => filterToLanguage(option) === language) ?? "All";

  const select = useCallback((id: string) => setSelectedId(id), []);

  // Shift-click picks every visible word between the last one clicked and this one.
  const visibleIds = useMemo(
    () => groups.flatMap((group) => (collapsed.has(group.key) ? [] : group.rows.map((row) => row.concept.id))),
    [groups, collapsed],
  );
  const pick = useCallback(
    (id: string, range: boolean) => {
      const anchor = anchorRef.current;
      setPicked((current) => {
        const next = new Set(current);
        const from = anchor ? visibleIds.indexOf(anchor) : -1;
        const to = visibleIds.indexOf(id);
        if (range && from >= 0 && to >= 0) {
          for (const between of visibleIds.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(between);
        } else if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
      anchorRef.current = id;
    },
    [visibleIds],
  );
  // Only words the filters still show are edited, so a hidden pick cannot change by surprise.
  const pickedIds = useMemo(() => rows.filter((row) => picked.has(row.concept.id)).map((row) => row.concept.id), [rows, picked]);

  function startSelecting() {
    setSelectedId(null);
    setSelecting(true);
  }

  function stopSelecting() {
    setSelecting(false);
    setPicked(new Set());
    anchorRef.current = null;
  }

  function closePanel() {
    const id = selectedId;
    setSelectedId(null);
    // Put focus back on the row the panel was opened from.
    if (id) {
      window.requestAnimationFrame(() =>
        listRef.current?.querySelector<HTMLButtonElement>(`[data-row="${CSS.escape(id)}"]`)?.focus(),
      );
    }
  }

  function toggleGroup(key: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  // Up and Down move through the rows and open each one, like a mail list.
  function onListKeyDown(event: React.KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const buttons = [...(listRef.current?.querySelectorAll<HTMLButtonElement>("[data-row]") ?? [])];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = buttons[index + (event.key === "ArrowDown" ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus();
    if (selectedId) select(next.dataset.row!);
  }

  const panel =
    db && selectedId ? (
      <ConceptPanel
        key="panel"
        conceptId={selectedId}
        db={db}
        onClose={closePanel}
        onSelect={select}
        onArchived={(id, label) => {
          setSelectedId(null);
          setArchived({ id, label });
        }}
        onMerged={(receipt) =>
          setMerged({ receipt, keptLabel: rows.find((row) => row.concept.id === receipt.keptId)?.concept.label ?? "this word" })
        }
        // Docked beside the list, focus stays in the list so the arrow keys keep working.
        focusOnChange={!wide}
      />
    ) : null;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-[var(--space-3)]">
        <div>
          <h1 className="page-title">Vocabulary</h1>
          <p className="card-sub">
            {counts
              ? `${counts.concepts} concepts · ${counts.byLanguage.zh} Chinese, ${counts.byLanguage.ja} Japanese, ${counts.byLanguage.ko} Korean entries · ${counts.relationships} links`
              : "Every concept with its Chinese, Japanese and Korean entries."}
          </p>
        </div>
      </div>

      {error && (
        <p className="rounded-[var(--radius-inner)] bg-[var(--color-icon-tile-warm)] p-[var(--space-3)] text-[length:var(--text-label)]">
          {error}
        </p>
      )}

      {archived && (
        <p role="status" className="card-sub flex items-center gap-[var(--space-2)]">
          Archived {archived.label}. It is out of your lists and reviews, and kept under Archived.
          <button
            type="button"
            className="underline"
            onClick={() => {
              if (db) void restoreConcept(db, archived.id);
              setArchived(null);
            }}
          >
            Undo
          </button>
        </p>
      )}

      {merged && (
        <p role="status" className="card-sub flex items-center gap-[var(--space-2)]">
          Merged {merged.receipt.droppedLabel} into {merged.keptLabel}. The old word is kept under Archived.
          <button
            type="button"
            className="underline"
            onClick={() => {
              if (db) void undoMerge(db, merged.receipt);
              setMerged(null);
            }}
          >
            Undo
          </button>
        </p>
      )}

      {bulk && (
        <p role="status" className="card-sub flex items-center gap-[var(--space-2)]">
          {bulk.message}
          {bulkChangeSize(bulk.change) > 0 && (
            <button
              type="button"
              className="underline"
              onClick={() => {
                if (db) void undoBulkChange(db, bulk.change);
                setBulk(null);
              }}
            >
              Undo
            </button>
          )}
        </p>
      )}

      <div className="flex min-h-[480px] flex-1 gap-[var(--gutter)] md:min-h-0">
        <section className="card flex min-w-0 flex-1 flex-col gap-[var(--space-3)] !p-0" aria-label="Word list">
          <div className="flex flex-wrap items-center gap-[var(--space-2)] px-[var(--card-padding)] pt-[var(--card-padding)]">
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
                } else if (event.key === "ArrowDown") {
                  event.preventDefault();
                  listRef.current?.querySelector<HTMLButtonElement>("[data-row]")?.focus();
                }
              }}
              placeholder="Search any language  /"
              className="min-w-[180px] flex-1 rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)]"
            />
            <SegmentedPills
              options={LANGUAGE_FILTERS}
              value={activeFilter}
              label="Filter by language"
              onChange={(value) => setLanguage(filterToLanguage(value))}
            />
            {tags.length > 0 && (
              <>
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
              </>
            )}
            <label className="sr-only" htmlFor="vocabulary-show">
              Show
            </label>
            <select
              id="vocabulary-show"
              value={show}
              onChange={(event) => {
                setShow(event.target.value as VocabularyShow);
                setSelectedId(null);
              }}
              className="rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)]"
            >
              <option value="active">All words</option>
              <option value="due">Due now</option>
              <option value="tricky">Tricky words</option>
              <option value="duplicates">Possible duplicates</option>
              <option value="archived">Archived</option>
            </select>
            <label className="sr-only" htmlFor="vocabulary-grouping">
              Group words
            </label>
            <select
              id="vocabulary-grouping"
              value={grouping}
              onChange={(event) => {
                setGrouping(event.target.value as VocabularyGrouping);
                setCollapsed(new Set());
              }}
              className="rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)]"
            >
              {GROUPINGS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={selecting ? stopSelecting : startSelecting}
              aria-pressed={selecting}
              className={`pill ${selecting ? "pill-action" : ""}`}
            >
              <Icon name="check" size={16} />
              {selecting ? "Done" : "Select"}
            </button>
          </div>

          {selecting && db && (
            <BulkBar
              db={db}
              pickedIds={pickedIds}
              shownCount={rows.length}
              tags={tags}
              archivedView={show === "archived"}
              onPickAll={() => setPicked(new Set(rows.map((row) => row.concept.id)))}
              onClear={() => setPicked(new Set())}
              onDone={(result) => {
                setArchived(null);
                setBulk(result);
                // Archived or restored words leave this view, so their picks go too.
                if (result.change.kind === "archive" || result.change.kind === "restore") setPicked(new Set());
              }}
            />
          )}

          <div
            aria-hidden="true"
            className={`${selecting ? SELECT_COLUMNS : COLUMNS} border-b border-[color:color-mix(in_srgb,var(--color-ink)_8%,transparent)] px-[calc(var(--card-padding)+var(--space-3))] pb-[var(--space-2)] text-[length:var(--text-caption)] text-[var(--color-ink-muted)]`}
          >
            {selecting && <span />}
            <span>中文</span>
            <span className="hidden md:inline">日本語</span>
            <span className="hidden md:inline">한국어</span>
            <span>Meaning</span>
            <span>Status</span>
          </div>

          <div ref={listRef} onKeyDown={onListKeyDown} className="scroll-area min-h-0 flex-1 px-[var(--space-3)] pb-[var(--space-3)]">
            {status === "error" ? null : loading ? (
              <p className="card-sub p-[var(--space-3)]">Opening your local database</p>
            ) : rows.length === 0 ? (
              <p className="card-sub p-[var(--space-3)]">
                {counts && counts.concepts > 0
                  ? "No words match these filters. Try clearing the search or switching language."
                  : "Nothing here yet. Capture words in the inbox, enrich them, then come back."}
              </p>
            ) : (
              (() => {
                let rendered = 0;
                return groups.map((group) => {
                  const isCollapsed = collapsed.has(group.key);
                  const remaining = rowBudget - rendered;
                  const take = Math.max(0, Math.min(group.rows.length, remaining));
                  if (!isCollapsed) rendered += take;
                  return (
                    <section key={group.key} aria-label={group.title}>
                      {grouping !== "none" && (
                        <button
                          type="button"
                          onClick={() => toggleGroup(group.key)}
                          aria-expanded={!isCollapsed}
                          aria-label={`${group.title}, ${group.rows.length} ${group.rows.length === 1 ? "word" : "words"}`}
                          className="sticky top-0 z-10 flex w-full items-center gap-[var(--space-2)] bg-[color:color-mix(in_srgb,var(--color-surface)_94%,transparent)] px-[var(--space-3)] py-[var(--space-2)] text-left backdrop-blur-sm"
                        >
                          <Icon name={isCollapsed ? "chevron-right" : "chevron-down"} size={16} />
                          <span
                            lang={grouping === "character" ? "zh-Hans" : undefined}
                            className={`${grouping === "character" ? "cjk text-[length:var(--text-course-title)]" : "text-[length:var(--text-label)]"} font-[number:var(--weight-medium)]`}
                          >
                            {group.title}
                          </span>
                          <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">{group.rows.length}</span>
                        </button>
                      )}
                      {!isCollapsed && remaining > 0 && (
                        <ul>
                          {group.rows.slice(0, take).map((row) => (
                            <VocabRow
                              key={row.concept.id}
                              row={row}
                              active={row.concept.id === selectedId}
                              picked={selecting ? picked.has(row.concept.id) : undefined}
                              onSelect={selecting ? pick : select}
                            />
                          ))}
                        </ul>
                      )}
                    </section>
                  );
                });
              })()
            )}
          </div>
        </section>

        {wide ? (
          panel && (
            <aside
              aria-label="Word details"
              className="card scroll-area w-[400px] shrink-0 !p-0 xl:w-[440px]"
            >
              {panel}
            </aside>
          )
        ) : (
          typeof document !== "undefined" &&
          createPortal(
            <AnimatePresence>
              {panel && (
                <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label="Word details">
                  <motion.button
                    type="button"
                    aria-label="Close details"
                    tabIndex={-1}
                    onClick={closePanel}
                    className="absolute inset-0 cursor-default bg-[color:color-mix(in_srgb,var(--color-ink)_25%,transparent)]"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                  />
                  <motion.div
                    className="app-window surface-glass relative h-full w-full max-w-[440px] overflow-y-auto overscroll-contain !rounded-r-none !m-0"
                    initial={{ x: 40, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    exit={{ x: 40, opacity: 0 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {panel}
                  </motion.div>
                </div>
              )}
            </AnimatePresence>,
            document.body,
          )
        )}
      </div>
    </>
  );
}
