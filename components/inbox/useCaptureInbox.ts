"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  archiveCaptureItem,
  createNewCaptureItems,
  listCaptureItems,
  matchesCaptureFilter,
  restoreCaptureItem,
  updateCaptureItem,
  type CaptureDraft,
  type CaptureFilter,
  type SkippedCapture,
} from "@/application/capture";
import type { CaptureItem, CaptureStatus } from "@/domain/entities";
import type { DomainIssue } from "@/domain/errors";
import type { EntityId } from "@/domain/ids";
import { useDataVersion, useLexiDatabase } from "../DatabaseProvider";

export type InboxFilter = {
  status: CaptureStatus | "all";
  query: string;
};

const SEARCH_DEBOUNCE_MS = 140;

/** Archived words and words already added to the vocabulary cannot be enriched again. */
function isSelectable(item: CaptureItem): boolean {
  return item.archivedAt === undefined && item.status !== "converted";
}

export function useCaptureInbox() {
  const { db, status, error } = useLexiDatabase();
  const version = useDataVersion();
  const latest = useRef(0);
  const [allItems, setAllItems] = useState<readonly CaptureItem[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<EntityId>>(() => new Set());
  const [statusFilter, setStatusFilter] = useState<CaptureStatus | "all">("captured");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [issues, setIssues] = useState<readonly DomainIssue[]>([]);
  const [skipped, setSkipped] = useState<readonly SkippedCapture[]>([]);
  const [loading, setLoading] = useState(true);

  /*
   * Reloads everything once. Filtering happens in memory, so typing in the
   * search box no longer triggers a database read per keystroke. Every write
   * bumps the data version, which reloads here, so the actions below do not
   * refresh by hand. A slower, older read never overwrites a newer one.
   */
  const refresh = useCallback(async () => {
    if (!db) return;
    const ticket = ++latest.current;
    let items: CaptureItem[];
    try {
      items = await listCaptureItems(db, { includeArchived: true });
    } catch (cause) {
      // A read can fail, for example when the database closes as the screen goes away.
      // Show it rather than leave it unhandled; an outdated read is simply dropped.
      if (ticket !== latest.current) return;
      setIssues([
        {
          code: "LEXI-DB-001",
          path: "captureItems",
          message: `Could not read the inbox. ${cause instanceof Error ? cause.message : ""}`.trim(),
        },
      ]);
      setLoading(false);
      return;
    }
    if (ticket !== latest.current) return;
    setAllItems(items);
    setLoading(false);
  }, [db]);

  useEffect(() => {
    void refresh();
  }, [refresh, version]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const filter = useMemo<CaptureFilter>(
    () => ({ status: statusFilter, query: debouncedQuery }),
    [statusFilter, debouncedQuery],
  );

  const items = useMemo(
    () =>
      allItems
        .filter((item) => matchesCaptureFilter(item, filter))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [allItems, filter],
  );

  useEffect(() => {
    setSelected((current) => {
      if (current.size === 0) return current;
      const visible = new Set(items.map((item) => item.id));
      const kept = [...current].filter((id) => visible.has(id));
      return kept.length === current.size ? current : new Set(kept);
    });
  }, [items]);

  /*
   * Words already in the inbox, the archive or the vocabulary are skipped
   * rather than saved twice; the skipped list is kept so the screen can say
   * which ones and why. Saving counts as done even when every word was a
   * double, so the composer clears either way.
   */
  const addMany = useCallback(
    async (drafts: readonly CaptureDraft[]) => {
      if (!db || drafts.length === 0) return false;
      const result = await createNewCaptureItems(db, drafts);
      if (!result.ok) {
        setIssues(result.issues);
        return false;
      }
      setIssues([]);
      setSkipped(result.value.skipped);
      return true;
    },
    [db],
  );

  const add = useCallback((draft: CaptureDraft) => addMany([draft]), [addMany]);

  const edit = useCallback(
    async (id: EntityId, patch: Partial<CaptureDraft>) => {
      if (!db) return false;
      const result = await updateCaptureItem(db, id, patch);
      if (!result.ok) {
        setIssues(result.issues);
        return false;
      }
      setIssues([]);
      return true;
    },
    [db],
  );

  const archive = useCallback(
    async (id: EntityId) => {
      if (!db) return;
      await archiveCaptureItem(db, id);
    },
    [db],
  );

  const restore = useCallback(
    async (id: EntityId) => {
      if (!db) return;
      await restoreCaptureItem(db, id);
    },
    [db],
  );

  const toggleSelected = useCallback((id: EntityId) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => setSelected(new Set()), []);

  const selectableIds = useMemo(() => items.filter(isSelectable).map((item) => item.id), [items]);

  const selectAllVisible = useCallback(() => setSelected(new Set(selectableIds)), [selectableIds]);
  // A batch small enough for an AI tool to answer in one reply.
  const selectFirst = useCallback((count: number) => setSelected(new Set(selectableIds.slice(0, count))), [selectableIds]);
  const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selected.has(id));

  const dismissSkipped = useCallback(() => setSkipped([]), []);

  const selectedItems = useMemo(
    () => items.filter((item) => selected.has(item.id)),
    [items, selected],
  );

  return {
    db,
    dbStatus: status,
    dbError: error,
    loading,
    items,
    totalCount: allItems.filter((item) => item.archivedAt === undefined).length,
    selected,
    selectedCount: selected.size,
    selectedItems,
    statusFilter,
    setStatusFilter,
    query,
    setQuery,
    issues,
    skipped,
    dismissSkipped,
    selectableCount: selectableIds.length,
    allSelected,
    add,
    addMany,
    edit,
    archive,
    restore,
    toggleSelected,
    clearSelection,
    selectAllVisible,
    selectFirst,
    refresh,
  };
}
