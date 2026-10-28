"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  AccountServerError,
  fetchSession,
  logIn as requestLogIn,
  logOut as requestLogOut,
  register as requestRegister,
  type AccountInfo,
  type AuthResult,
} from "@/lib/account-client";

/*
 * Who is signed in, if anyone. An account is optional: signed out, LEXI works
 * exactly as before from this browser's IndexedDB. "unavailable" means the
 * account server could not answer, which must never block local use.
 */
export type AccountState =
  | { status: "loading" }
  | { status: "unavailable"; message: string }
  | { status: "signed-out"; signupCodeRequired: boolean }
  | { status: "signed-in"; account: AccountInfo; signupCodeRequired: boolean };

export type AccountContextValue = {
  state: AccountState;
  logIn(username: string, password: string): Promise<AuthResult>;
  register(username: string, password: string, code?: string): Promise<AuthResult>;
  logOut(): Promise<void>;
  refresh(): Promise<void>;
};

const AccountContext = createContext<AccountContextValue | null>(null);

export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AccountState>({ status: "loading" });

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

  const signedIn = useCallback(
    (result: AuthResult) => {
      if (result.ok) {
        setState((current) => ({
          status: "signed-in",
          account: result.account,
          signupCodeRequired: "signupCodeRequired" in current ? current.signupCodeRequired : false,
        }));
      }
      return result;
    },
    [],
  );

  const value = useMemo<AccountContextValue>(
    () => ({
      state,
      refresh,
      logIn: async (username, password) => signedIn(await requestLogIn(username, password)),
      register: async (username, password, code) => signedIn(await requestRegister(username, password, code)),
      logOut: async () => {
        await requestLogOut();
        setState((current) => ({
          status: "signed-out",
          signupCodeRequired: "signupCodeRequired" in current ? current.signupCodeRequired : false,
        }));
      },
    }),
    [state, refresh, signedIn],
  );

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): AccountContextValue {
  const value = useContext(AccountContext);
  if (!value) throw new Error("useAccount must be used inside <AccountProvider>.");
  return value;
}
