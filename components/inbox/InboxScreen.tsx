"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card } from "../ui/Card";
import { Icon } from "../ui/Icon";
import { SegmentedPills } from "../ui/SegmentedPills";
import { CaptureRow } from "./CaptureRow";
import { ImportWordList } from "./ImportWordList";
import { useCaptureInbox } from "./useCaptureInbox";
import { useLiveQuery } from "../useLiveQuery";
import { listLists } from "@/application/lists";
import { onFocusRequest } from "@/lib/focus-request";
import type { CaptureSkipReason as SkipReason, SkippedCapture } from "@/application/capture";
import { buildEnrichmentPrompt } from "@/application/enrichment";
import { formatEnrichmentIssues } from "@/domain/enrichment";
import type { CaptureItem, CaptureStatus } from "@/domain/entities";

/** Words per enrichment batch when there are many: about what one AI reply can hold. */
export const SUGGESTED_BATCH = 100;

const STATUS_FILTERS = ["All", "Captured", "Added", "Archived"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

function filterToStatus(value: StatusFilter): CaptureStatus | "all" {
  if (value === "Captured") return "captured";
  if (value === "Added") return "converted";
  if (value === "Archived") return "archived";
  return "all";
}

function statusToFilter(status: CaptureStatus | "all"): StatusFilter {
  if (status === "captured") return "Captured";
  if (status === "converted") return "Added";
  if (status === "archived") return "Archived";
  return "All";
}

type EditDraft = { sourceText: string; notes: string; tags: string };

const SKIP_REASON: Record<SkipReason, string> = {
  inbox: "already in the inbox",
  added: "already added to your vocabulary",
  archived: "in Archived",
  vocabulary: "already in your vocabulary",
  repeated: "repeated in this paste",
};

/** "空调, 冰箱 already in the inbox; 洗衣机 in Archived." */
function describeSkipped(skipped: readonly SkippedCapture[]): string {
  const groups = new Map<SkipReason, string[]>();
  for (const entry of skipped) {
    groups.set(entry.reason, [...(groups.get(entry.reason) ?? []), entry.sourceText]);
  }
  return [...groups].map(([reason, words]) => `${words.join(", ")} ${SKIP_REASON[reason]}`).join("; ") + ".";
}

export function InboxScreen() {
  const inbox = useCaptureInbox();
  const [importing, setImporting] = useState(false);
  const { data: lists = [] } = useLiveQuery((database) => listLists(database), []);
  const listNames = useMemo(() => new Map(lists.map(({ list }) => [list.id, list.name])), [lists]);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);

  const [draft, setDraft] = useState("");
  const [notes, setNotes] = useState("");
  const [tags, setTags] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft>({ sourceText: "", notes: "", tags: "" });
  const [promptText, setPromptText] = useState<string | null>(null);
  const [promptMessage, setPromptMessage] = useState<string | null>(null);
  const [promptIssues, setPromptIssues] = useState<readonly string[]>([]);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => onFocusRequest("capture", () => composerRef.current?.focus()), []);

  const lines = draft
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  async function submitCapture() {
    // A ref, not state: a double click lands before React re-renders.
    if (savingRef.current || lines.length === 0) return;

    const parsedTags = tags
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);

    const drafts = lines.map((line) => ({
      sourceText: line,
      notes,
      tags: parsedTags,
    }));

    const firstDraft = drafts[0];
    if (!firstDraft) return;

    savingRef.current = true;
    setSaving(true);
    const saved = await (drafts.length === 1 ? inbox.add(firstDraft) : inbox.addMany(drafts)).finally(() => {
      savingRef.current = false;
      setSaving(false);
    });
    if (saved) {
      setDraft("");
      setNotes("");
      setTags("");
      inbox.setStatusFilter("captured");
      composerRef.current?.focus();
    }
  }

  const startEditing = useCallback((item: CaptureItem) => {
    setEditingId(item.id);
    setEditDraft({
      sourceText: item.sourceText,
      notes: item.notes,
      tags: item.tags.join(", "),
    });
  }, []);

  function onEditKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      setEditingId(null);
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void saveEditing();
    }
  }

  async function saveEditing() {
    if (!editingId) return;
    const saved = await inbox.edit(editingId, {
      sourceText: editDraft.sourceText,
      notes: editDraft.notes,
      tags: editDraft.tags.split(",").map((tag) => tag.trim()),
    });
    if (saved) setEditingId(null);
  }

  async function makePrompt() {
    if (!inbox.db || inbox.selectedCount === 0) return;
    setPromptMessage(null);

    const result = await buildEnrichmentPrompt(inbox.db, [...inbox.selected]);
    if (!result.ok) {
      setPromptIssues(formatEnrichmentIssues(result.issues));
      setPromptText(null);
      return;
    }

    setPromptIssues([]);
    setPromptText(result.value.text);

    try {
      await navigator.clipboard.writeText(result.value.text);
      setPromptMessage(`Copied the prompt for ${result.value.itemCount} captures.`);
    } catch {
      setPromptMessage("Your browser blocked the clipboard. Copy the text below.");
      window.setTimeout(() => promptRef.current?.select(), 0);
    }
  }

  const statusFilter = statusToFilter(inbox.statusFilter);

  return (
    <>
      <div className="flex flex-col gap-[var(--space-2)] md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="page-title">Inbox</h1>
          <p className="card-sub">
            Capture Chinese words as they come up, then enrich a batch somewhere else.
          </p>
        </div>
        {!importing && (
          <button type="button" onClick={() => setImporting(true)} className="pill pill-action h-9 self-start md:self-auto">
            <Icon name="lists" size={16} />
            Import a word list
          </button>
        )}
      </div>

      {importing && inbox.db && <ImportWordList db={inbox.db} onClose={() => setImporting(false)} />}

      {inbox.dbError && (
        <p className="rounded-[var(--radius-inner)] bg-[var(--color-icon-tile-warm)] p-[var(--space-3)] text-[length:var(--text-label)]">
          {inbox.dbError}
          {inbox.dbStatus === "error" && " Nothing you capture will be kept."}
        </p>
      )}

      <Card title="Quick capture" subtitle="Paste one or multiple words separated by enter">
        <div className="flex flex-col gap-[var(--space-3)]">
          <label className="card-sub" htmlFor="capture-text">
            Chinese text
          </label>
          <textarea
            id="capture-text"
            ref={composerRef}
            lang="zh-Hans"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              // Enter makes a new line (one word per line); Ctrl or Cmd + Enter saves.
              // isComposing keeps an IME's own Enter from submitting half a word.
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void submitCapture();
              }
            }}
            rows={3}
            placeholder={"空调\n冰箱\n洗衣机"}
            aria-invalid={inbox.issues.length > 0}
            className="cjk-zh w-full resize-none rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)] text-[length:var(--text-card-title)] text-[var(--color-ink)]"
          />

          <div className="grid gap-[var(--space-3)] md:grid-cols-2">
            <div className="flex flex-col gap-[var(--space-2)]">
              <label className="card-sub" htmlFor="capture-notes">
                Notes
              </label>
              <input
                id="capture-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Where you saw it"
                className="w-full rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)] text-[var(--color-ink)]"
              />
            </div>
            <div className="flex flex-col gap-[var(--space-2)]">
              <label className="card-sub" htmlFor="capture-tags">
                Tags
              </label>
              <input
                id="capture-tags"
                value={tags}
                onChange={(event) => setTags(event.target.value)}
                placeholder="home, hsk3-4"
                className="w-full rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)] text-[var(--color-ink)]"
              />
            </div>
          </div>

          {inbox.issues.length > 0 && (
            <ul role="alert" className="flex flex-col gap-[var(--space-1)]">
              {inbox.issues.map((entry) => (
                <li
                  key={`${entry.path}-${entry.message}`}
                  className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]"
                >
                  {entry.message}
                </li>
              ))}
            </ul>
          )}

          {inbox.skipped.length > 0 && (
            <p role="status" className="flex flex-wrap items-center gap-[var(--space-2)] rounded-[var(--radius-inner)] bg-[var(--color-accent-pink-soft)] px-[var(--space-3)] py-[var(--space-2)] text-[length:var(--text-label)]">
              <span className="min-w-0 flex-1">
                Skipped {inbox.skipped.length === 1 ? "1 word" : `${inbox.skipped.length} words`} so nothing is saved
                twice: <span lang="zh-Hans" className="cjk">{describeSkipped(inbox.skipped)}</span>
              </span>
              <button type="button" onClick={inbox.dismissSkipped} className="pill h-8">
                OK
              </button>
            </p>
          )}

          <div className="flex flex-wrap items-center gap-[var(--space-3)]">
            <button
              type="button"
              onClick={() => void submitCapture()}
              disabled={saving || lines.length === 0 || !inbox.db}
              className="pill pill-action h-9"
            >
              {lines.length > 1 ? `Add ${lines.length} items to inbox` : "Add to inbox"}
              <Icon name="plus" size={16} />
            </button>
            <span className="card-sub hidden md:inline">Ctrl or ⌘ + Enter</span>
          </div>
        </div>
      </Card>

      <Card
        title={inbox.items.length === 1 ? "1 capture item" : `${inbox.items.length} capture items`}
        subtitle="Select a batch, then copy the enrichment prompt"
        control={
          <span className="chip" aria-live="polite">
            {inbox.selectedCount} selected
          </span>
        }
      >
        <div className="flex flex-col gap-[var(--space-3)] md:flex-row md:items-center md:justify-between">
          <SegmentedPills
            options={STATUS_FILTERS}
            value={statusFilter}
            label="Filter by status"
            onChange={(value) => inbox.setStatusFilter(filterToStatus(value))}
          />
          <div className="flex flex-col gap-[var(--space-1)]">
            <label className="sr-only" htmlFor="capture-search">
              Search captures
            </label>
            <input
              id="capture-search"
              type="search"
              value={inbox.query}
              onChange={(event) => inbox.setQuery(event.target.value)}
              placeholder="Search text, notes or tags"
              className="w-full rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)] text-[var(--color-ink)] md:w-[280px]"
            />
          </div>
        </div>

        {inbox.loading && inbox.dbStatus === "opening" ? (
          <p className="card-sub">Loading your inbox</p>
        ) : inbox.items.length === 0 ? (
          <p className="card-sub">
            {statusFilter === "Archived"
              ? "Nothing archived. Archived words keep their notes and tags, so you can bring them back."
              : statusFilter === "Added"
                ? "Nothing added yet. Words you enrich move here, so you can see what is already in your vocabulary."
                : "No captures here yet. Add a Chinese word above to start your inbox."}
          </p>
        ) : (
          <>
            {inbox.selectableCount > 0 && (
              <label className="flex w-fit cursor-pointer items-center gap-[var(--space-3)] px-[var(--space-3)] text-[length:var(--text-label)] font-[number:var(--weight-medium)]">
                <SelectAllBox
                  checked={inbox.allSelected}
                  indeterminate={inbox.selectedCount > 0 && !inbox.allSelected}
                  onChange={inbox.allSelected ? inbox.clearSelection : inbox.selectAllVisible}
                />
                Select all {inbox.selectableCount === 1 ? "1 word" : `${inbox.selectableCount} words`}
              </label>
            )}
            {inbox.selectableCount > SUGGESTED_BATCH && (
              <p className="card-sub flex flex-wrap items-center gap-[var(--space-2)] px-[var(--space-3)]">
                <button type="button" onClick={() => inbox.selectFirst(SUGGESTED_BATCH)} className="pill pill-muted h-8">
                  Select the first {SUGGESTED_BATCH}
                </button>
                AI tools cut off very long replies, so work in batches of about {SUGGESTED_BATCH}. If a reply stops halfway, the check rejects it and nothing changes; try fewer words. Repeat until the Inbox is empty.
              </p>
            )}
            <ul className="flex flex-col gap-[var(--space-2)]">
              {inbox.items.map((item) =>
                editingId === item.id ? (
                  <li
                    key={item.id}
                    onKeyDown={onEditKeyDown}
                    className="flex flex-col gap-[var(--space-2)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)]"
                  >
                    <label className="sr-only" htmlFor={`edit-text-${item.id}`}>
                      Chinese text
                    </label>
                    <input
                      id={`edit-text-${item.id}`}
                      lang="zh-Hans"
                      autoFocus
                      value={editDraft.sourceText}
                      onChange={(event) =>
                        setEditDraft({ ...editDraft, sourceText: event.target.value })
                      }
                      className="cjk-zh rounded-[var(--radius-inner)] bg-[var(--color-surface)] px-[var(--space-3)] py-[var(--space-2)]"
                    />
                    <label className="sr-only" htmlFor={`edit-notes-${item.id}`}>
                      Notes
                    </label>
                    <input
                      id={`edit-notes-${item.id}`}
                      value={editDraft.notes}
                      onChange={(event) => setEditDraft({ ...editDraft, notes: event.target.value })}
                      placeholder="Notes"
                      className="rounded-[var(--radius-inner)] bg-[var(--color-surface)] px-[var(--space-3)] py-[var(--space-2)]"
                    />
                    <label className="sr-only" htmlFor={`edit-tags-${item.id}`}>
                      Tags
                    </label>
                    <input
                      id={`edit-tags-${item.id}`}
                      value={editDraft.tags}
                      onChange={(event) => setEditDraft({ ...editDraft, tags: event.target.value })}
                      placeholder="home, hsk3-4"
                      className="rounded-[var(--radius-inner)] bg-[var(--color-surface)] px-[var(--space-3)] py-[var(--space-2)]"
                    />
                    <div className="flex gap-[var(--space-2)]">
                      <button type="button" onClick={saveEditing} className="pill pill-action h-8">
                        Save
                        <Icon name="check" size={16} />
                      </button>
                      <button type="button" onClick={() => setEditingId(null)} className="pill h-8">
                        Cancel
                      </button>
                    </div>
                  </li>
                ) : (
                  <li key={item.id}>
                    <CaptureRow
                      item={item}
                      selected={inbox.selected.has(item.id)}
                      onToggle={inbox.toggleSelected}
                      onEdit={startEditing}
                      onArchive={inbox.archive}
                      onRestore={inbox.restore}
                      listNames={listNames}
                    />
                  </li>
                ),
              )}
            </ul>
          </>
        )}

        <div className="mt-[var(--space-4)] flex flex-wrap items-center justify-between gap-[var(--space-3)]">
          <p className="card-sub">
            {inbox.selectedCount === 0
              ? "Select captures to build an enrichment batch."
              : `${inbox.selectedCount} selected.`}
          </p>
          <div className="flex flex-wrap gap-[var(--space-2)]">
            {inbox.selectedCount > 0 && (
              <button type="button" onClick={inbox.clearSelection} className="pill h-9">
                Clear selection
              </button>
            )}
            <button
              type="button"
              onClick={makePrompt}
              className="pill pill-action h-9"
              disabled={inbox.selectedCount === 0}
              aria-disabled={inbox.selectedCount === 0}
            >
              Copy enrichment prompt
              <Icon name="arrow-right" size={16} />
            </button>
          </div>
        </div>

        {promptMessage && (
          <p role="status" className="card-sub mt-[var(--space-3)]">
            {promptMessage}{" "}
            <Link href="/enrich" className="underline">
              Paste the response in Enrich
            </Link>
            .
          </p>
        )}

        {promptIssues.length > 0 && (
          <ul role="alert" className="mt-[var(--space-3)] flex flex-col gap-[var(--space-1)]">
            {promptIssues.map((line) => (
              <li key={line} className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                {line}
              </li>
            ))}
          </ul>
        )}

        {promptText && (
          <details className="mt-[var(--space-3)]">
            <summary className="card-sub cursor-pointer">Show the prompt</summary>
            <label className="sr-only" htmlFor="prompt-output">
              Enrichment prompt
            </label>
            <textarea
              id="prompt-output"
              ref={promptRef}
              readOnly
              value={promptText}
              rows={10}
              onFocus={(event) => event.currentTarget.select()}
              className="mt-[var(--space-2)] w-full rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)] font-mono text-[length:var(--text-caption)]"
            />
          </details>
        )}
      </Card>
    </>
  );
}

/** A checkbox that can show "some selected", which has no HTML attribute. */
function SelectAllBox({
  checked,
  indeterminate,
  onChange,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={onChange}
      className="h-4 w-4 shrink-0 accent-[var(--color-ink)]"
    />
  );
}
