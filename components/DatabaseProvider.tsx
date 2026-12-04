"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { LexiDatabase } from "@/application/repositories";
import { openLexiDatabase } from "@/infrastructure/indexeddb/database";
import { withReadCache } from "@/infrastructure/indexeddb/read-cache";
import { requestPersistentStorage } from "@/lib/persistent-storage";

export type DatabaseState =
  | { status: "opening"; db: null; error: null | string }
  | { status: "ready"; db: LexiDatabase; error: null }
  | { status: "error"; db: null; error: string };

const INITIAL: DatabaseState = { status: "opening", db: null, error: null };

const DatabaseContext = createContext<DatabaseState>(INITIAL);

/*
 * Increments after every committed write, here or in another tab. Screens list
 * it as a load dependency, so the dashboard, the header and any open screen
 * stay current without each one knowing who else changed what.
 */
const DataVersionContext = createContext(0);

const CHANNEL_NAME = "lexi-data";

type DatabaseProviderProps = {
  children: React.ReactNode;
  databaseName?: string;
};

export function DatabaseProvider({ children, databaseName }: DatabaseProviderProps) {
  const [state, setState] = useState<DatabaseState>(INITIAL);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let opened: LexiDatabase | null = null;
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL_NAME);
    const bump = () => setVersion((current) => current + 1);
    let invalidate = () => {};
    // Another tab wrote: drop shared reads before the screens query again.
    channel?.addEventListener("message", () => {
      invalidate();
      bump();
    });

    const onBlocked = () => {
      if (!cancelled) {
        setState({
          status: "opening",
          db: null,
          error: "LEXI is updating its local database. Close any other LEXI tabs to finish.",
        });
      }
    };

    openLexiDatabase({ ...(databaseName ? { name: databaseName } : {}), onBlocked })
      .then((database) => {
        if (cancelled) {
          database.close();
          return;
        }
        opened = database;
        const cached = withReadCache(database);
        invalidate = cached.invalidate;

        const notifying: LexiDatabase = {
          ...cached.db,
          async run(work) {
            const result = await cached.db.run(work);
            // A write can finish after this provider unmounted and closed the channel.
            if (!cancelled) {
              bump();
              channel?.postMessage("changed");
            }
            return result;
          },
        };
        setState({ status: "ready", db: notifying, error: null });
        // Ask the browser not to evict the words; it does not block opening.
        void requestPersistentStorage();
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState({
          status: "error",
          db: null,
          error:
            error instanceof Error
              ? error.message
              : "Could not open the local database in this browser.",
        });
      });

    return () => {
      cancelled = true;
      channel?.close();
      opened?.close();
    };
  }, [databaseName]);

  return (
    <DatabaseContext.Provider value={state}>
      <DataVersionContext.Provider value={version}>{children}</DataVersionContext.Provider>
    </DatabaseContext.Provider>
  );
}

export function useLexiDatabase(): DatabaseState {
  return useContext(DatabaseContext);
}

export function useDataVersion(): number {
  return useContext(DataVersionContext);
}
