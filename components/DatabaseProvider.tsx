"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { LexiDatabase } from "@/application/repositories";
import { openLexiDatabase } from "@/infrastructure/indexeddb/database";

export type DatabaseState =
  | { status: "opening"; db: null; error: null }
  | { status: "ready"; db: LexiDatabase; error: null }
  | { status: "error"; db: null; error: string };

const INITIAL: DatabaseState = { status: "opening", db: null, error: null };

const DatabaseContext = createContext<DatabaseState>(INITIAL);

type DatabaseProviderProps = {
  children: React.ReactNode;
  databaseName?: string;
};

export function DatabaseProvider({ children, databaseName }: DatabaseProviderProps) {
  const [state, setState] = useState<DatabaseState>(INITIAL);

  useEffect(() => {
    let cancelled = false;
    let opened: LexiDatabase | null = null;

    openLexiDatabase(databaseName ? { name: databaseName } : {})
      .then((database) => {
        if (cancelled) {
          database.close();
          return;
        }
        opened = database;
        setState({ status: "ready", db: database, error: null });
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
      opened?.close();
    };
  }, []);

  return <DatabaseContext.Provider value={state}>{children}</DatabaseContext.Provider>;
}

export function useLexiDatabase(): DatabaseState {
  return useContext(DatabaseContext);
}
