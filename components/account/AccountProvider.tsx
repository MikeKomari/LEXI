"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { restoreBackup } from "@/application/backup";
import { holdsAnotherAccountsWords, synchronize, type SyncOutcome, type SyncRemote } from "@/application/sync";
import { APPLICATION_VERSION } from "@/application/version";
import { emptyBackup } from "@/domain/backup";
import {
  AccountServerError,
  SessionExpiredError,
  fetchSession,
  httpSyncRemote,
  logIn as requestLogIn,
  logOut as requestLogOut,
  register as requestRegister,
  type AccountInfo,
  type AuthResult,
} from "@/lib/account-client";
import { clearSyncMark, loadLinkedAccount, loadSyncMark, saveLinkedAccount, saveSyncMark } from "@/lib/sync-mark";
import { useDataVersion, useLexiDatabase } from "../DatabaseProvider";

/*
 * Who is signed in, if anyone, and how syncing is going. An account is
 * optional: signed out, LEXI works exactly as before from this browser's
 * IndexedDB. "unavailable" means the account server could not answer, which
 * must never block local use.
 */
export type AccountState =
  | { status: "loading" }
  | { status: "unavailable"; message: string }
  | { status: "signed-out"; signupCodeRequired: boolean }
  | { status: "signed-in"; account: AccountInfo; signupCodeRequired: boolean };

export type SyncStatus = {
  /** "needs-choice": this browser holds another account's words, and syncing waits for the person to decide. */
  phase: "idle" | "syncing" | "error" | "needs-choice";
  lastSyncedAt: string | null;
  lastOutcome: SyncOutcome | null;
  message: string | null;
};

export type AccountContextValue = {
  state: AccountState;
  sync: SyncStatus;
  logIn(username: string, password: string): Promise<AuthResult>;
  register(username: string, password: string, code?: string): Promise<AuthResult>;
  logOut(): Promise<void>;
  refresh(): Promise<void>;
  syncNow(): Promise<void>;
  /** Answers "needs-choice": bring this browser's words into the account, or swap them for the account's. */
  resolveAccountSwitch(choice: "merge" | "replace"): Promise<void>;
};

const IDLE: SyncStatus = { phase: "idle", lastSyncedAt: null, lastOutcome: null, message: null };
/** Quiet time after an edit before syncing, so a burst of edits uploads once. */
const AFTER_EDIT_MS = 3000;
/** How often an open, visible tab checks for words added on another device. */
const POLL_MS = 60_000;

const AccountContext = createContext<AccountContextValue | null>(null);

function codeRequired(state: AccountState): boolean {
  return "signupCodeRequired" in state ? state.signupCodeRequired : false;
}

type AccountProviderProps = {
  children: React.ReactNode;
  /** Tests pass an in-memory server; the app uses /api/sync. */
  remote?: SyncRemote;
};

export function AccountProvider({ children, remote: givenRemote }: AccountProviderProps) {
  const [state, setState] = useState<AccountState>({ status: "loading" });
  const [sync, setSync] = useState<SyncStatus>(IDLE);
  const { db } = useLexiDatabase();
  const version = useDataVersion();
  const remote = useMemo(() => givenRemote ?? httpSyncRemote(), [givenRemote]);
  const accountId = state.status === "signed-in" ? state.account.id : null;

  const refresh = useCallback(async () => {
    try {
      const session = await fetchSession();
      setState(
        session.account
          ? { status: "signed-in", account: session.account, signupCodeRequired: session.signupCodeRequired }
          : { status: "signed-out", signupCodeRequired: session.signupCodeRequired },
      );
    } catch (error) {
      setState({
        status: "unavailable",
        message: error instanceof AccountServerError ? error.message : "The account server is not reachable.",
      });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // One sync at a time. A request that arrives mid-sync runs once more afterwards.
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);

  const syncNow = useCallback(async () => {
    if (!db || !accountId) return;
    if (running.current) {
      again.current = true;
      return running.current;
    }
    const work = (async () => {
      do {
        again.current = false;
        setSync((current) => ({ ...current, phase: "syncing", message: null }));
        try {
          const run = async () => {
            if (await holdsAnotherAccountsWords(db, loadLinkedAccount(), accountId)) return "needs-choice" as const;
            // Read inside the lock: another tab may have just synced and moved the mark.
            const stored = loadSyncMark(accountId);
            const mark = stored ? { revision: stored.revision, fingerprint: stored.fingerprint } : null;
            return synchronize(db, remote, mark);
          };
          // One tab syncs at a time; the others wait their turn and then find little to do.
          const result =
            typeof navigator !== "undefined" && navigator.locks
              ? await navigator.locks.request("lexi-sync", run)
              : await run();
          if (result === "needs-choice") {
            again.current = false;
            setSync((current) => ({
              ...current,
              phase: "needs-choice",
              message: "This browser holds words from a different account.",
            }));
            break;
          }
          const syncedAt = new Date().toISOString();
          saveSyncMark({ accountId, ...result.mark, syncedAt });
          saveLinkedAccount(accountId);
          setSync({ phase: "idle", lastSyncedAt: syncedAt, lastOutcome: result.outcome, message: null });
        } catch (error) {
          again.current = false;
          if (error instanceof SessionExpiredError) {
            setState((current) => ({ status: "signed-out", signupCodeRequired: codeRequired(current) }));
          }
          setSync((current) => ({
            ...current,
            phase: "error",
            message: error instanceof Error ? error.message : "Syncing failed.",
          }));
        }
      } while (again.current);
    })();
    running.current = work;
    try {
      await work;
    } finally {
      running.current = null;
    }
  }, [db, accountId, remote]);

  // A new account (or a reload) shows when this device last synced it.
  useEffect(() => {
    setSync(accountId ? { ...IDLE, lastSyncedAt: loadSyncMark(accountId)?.syncedAt ?? null } : IDLE);
  }, [accountId]);

  // Sync straight away on sign-in, then a few seconds after each local edit.
  const syncedAccount = useRef<string | null>(null);
  useEffect(() => {
    if (!db || !accountId) return;
    const first = syncedAccount.current !== accountId;
    syncedAccount.current = accountId;
    const timer = setTimeout(() => void syncNow(), first ? 0 : AFTER_EDIT_MS);
    return () => clearTimeout(timer);
  }, [version, db, accountId, syncNow]);

  // Pick up other devices' words when the tab comes back, the network returns, or a minute passes.
  useEffect(() => {
    if (!db || !accountId) return;
    const check = () => {
      if (document.visibilityState === "visible") void syncNow();
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    const timer = setInterval(check, POLL_MS);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
      clearInterval(timer);
    };
  }, [db, accountId, syncNow]);

  const signedIn = useCallback((result: AuthResult) => {
    if (result.ok) {
      setState((current) => ({ status: "signed-in", account: result.account, signupCodeRequired: codeRequired(current) }));
    }
    return result;
  }, []);

  const value = useMemo<AccountContextValue>(
    () => ({
      state,
      sync,
      refresh,
      syncNow,
      resolveAccountSwitch: async (choice) => {
        if (!db || !accountId) return;
        if (choice === "replace") {
          // Recoverable only through a downloaded backup, which the dialog offers first.
          await restoreBackup(db, emptyBackup(new Date().toISOString(), APPLICATION_VERSION), "replace");
          clearSyncMark();
        }
        saveLinkedAccount(accountId);
        await syncNow();
      },
      logIn: async (username, password) => signedIn(await requestLogIn(username, password)),
      register: async (username, password, code) => signedIn(await requestRegister(username, password, code)),
      logOut: async () => {
        await requestLogOut();
        // The words stay in this browser; only the link to the account goes.
        clearSyncMark();
        syncedAccount.current = null;
        setState((current) => ({ status: "signed-out", signupCodeRequired: codeRequired(current) }));
      },
    }),
    [state, sync, refresh, syncNow, signedIn, db, accountId],
  );

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): AccountContextValue {
  const value = useContext(AccountContext);
  if (!value) throw new Error("useAccount must be used inside <AccountProvider>.");
  return value;
}
