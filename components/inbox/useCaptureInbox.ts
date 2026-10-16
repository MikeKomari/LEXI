"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  archiveCaptureItem,
  createCaptureItem,
  createCaptureItems,
  listCaptureItems,
  matchesCaptureFilter,
  restoreCaptureItem,
  updateCaptureItem,
  type CaptureDraft,
  type CaptureFilter,
} from "@/application/capture";
import type { CaptureItem, CaptureStatus } from "@/domain/entities";
import type { DomainIssue } from "@/domain/errors";
import type { EntityId } from "@/domain/ids";
import { useLexiDatabase } from "../DatabaseProvider";

export type InboxFilter = {
  status: CaptureStatus | "all";
  query: string;
};

const SEARCH_DEBOUNCE_MS = 140;

export function useCaptureInbox() {
  const { db, status, error } = useLexiDatabase();
  const [allItems, setAllItems] = useState<readonly CaptureItem[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<EntityId>>(() => new Set());
  const [statusFilter, setStatusFilter] = useState<CaptureStatus | "all">("captured");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [issues, setIssues] = useState<readonly DomainIssue[]>([]);
  const [loading, setLoading] = useState(true);

  /*
   * Reloads everything once. Filtering happens in memory, so typing in the
   * search box no longer triggers a database read per keystroke.
   */
  const refresh = useCallback(async () => {
    if (!db) return;
    setAllItems(await listCaptureItems(db, { includeArchived: true }));
    setLoading(false);
  }, [db]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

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

  const add = useCallback(
    async (draft: CaptureDraft) => {
      if (!db) return false;
      const result = await createCaptureItem(db, draft);
      if (!result.ok) {
        setIssues(result.issues);
        return false;
      }
      setIssues([]);
      await refresh();
      return true;
    },
    [db, refresh],
  );

  const addMany = useCallback(
    async (drafts: readonly CaptureDraft[]) => {
      if (!db || drafts.length === 0) return false;
      const result = await createCaptureItems(db, drafts);
      if (!result.ok) {
        setIssues(result.issues);
        return false;
      }
      setIssues([]);
      await refresh();
      return true;
    },
    [db, refresh],
  );

  const edit = useCallback(
    async (id: EntityId, patch: Partial<CaptureDraft>) => {
      if (!db) return false;
      const result = await updateCaptureItem(db, id, patch);
      if (!result.ok) {
        setIssues(result.issues);
        return false;
      }
      setIssues([]);
      await refresh();
      return true;
    },
    [db, refresh],
  );

  const archive = useCallback(
    async (id: EntityId) => {
      if (!db) return;
      await archiveCaptureItem(db, id);
      await refresh();
    },
    [db, refresh],
  );

  const restore = useCallback(
    async (id: EntityId) => {
      if (!db) return;
      await restoreCaptureItem(db, id);
      await refresh();
    },
    [db, refresh],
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
    add,
    addMany,
    edit,
    archive,
    restore,
    toggleSelected,
    clearSelection,
    refresh,
  };
}
