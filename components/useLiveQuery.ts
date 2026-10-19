"use client";

import { useEffect, useRef, useState } from "react";
import type { LexiDatabase } from "@/application/repositories";
import { useDataVersion, useLexiDatabase } from "./DatabaseProvider";

export type LiveQuery<T> = {
  data: T | undefined;
  /** True until the first result for the current database arrives. */
  loading: boolean;
  error: string | null;
};

/**
 * Runs `query` once the database is open, again whenever `deps` change, and
 * again after any write. A result that arrives after a newer query has started
 * is dropped, so fast typing in a search box cannot leave an older result on
 * screen. The previous data stays visible while the next query runs.
 */
export function useLiveQuery<T>(
  query: (db: LexiDatabase) => Promise<T>,
  deps: readonly unknown[],
  options: { enabled?: boolean } = {},
): LiveQuery<T> {
  const enabled = options.enabled ?? true;
  const { db } = useLexiDatabase();
  const version = useDataVersion();
  const [state, setState] = useState<LiveQuery<T>>({ data: undefined, loading: true, error: null });
  const latest = useRef(0);
  const queryRef = useRef(query);
  queryRef.current = query;

  useEffect(() => {
    if (!db || !enabled) return;
    const ticket = ++latest.current;

    queryRef.current(db).then(
      (data) => {
        if (ticket !== latest.current) return;
        // Same data, same state object: no re-render for a reload that changed nothing.
        setState((current) =>
          current.data === data && !current.loading && current.error === null
            ? current
            : { data, loading: false, error: null },
        );
      },
      (error: unknown) => {
        if (ticket !== latest.current) return;
        setState((current) => ({
          ...current,
          loading: false,
          error: error instanceof Error ? error.message : "Could not read the local database.",
        }));
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, version, enabled, ...deps]);

  return state;
}
