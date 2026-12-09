"use client";

import { motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import { SegmentedPills } from "../ui/SegmentedPills";
import { SyncSection } from "./SyncSection";
import { useAccount } from "./AccountProvider";
import { PASSWORD_MIN_LENGTH, USERNAME_MAX_LENGTH, PASSWORD_MAX_LENGTH } from "@/domain/account";
import type { AuthField } from "@/lib/account-client";

const FIELD_CLASS =
  "w-full rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-body)] text-[var(--color-ink)]";

const MODES = ["Log in", "Create account"] as const;
type Mode = (typeof MODES)[number];

type AccountDialogProps = {
  onDone: () => void;
};

/**
 * Log in, create an account, or (when signed in) see who you are and log out.
 * A native modal dialog like the profile, so focus is trapped and Escape closes it.
 */
export function AccountDialog({ onDone }: AccountDialogProps) {
  const { state, logIn, register, logOut } = useAccount();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const usernameId = useId();
  const passwordId = useId();
  const codeId = useId();
  const errorId = useId();

  const [mode, setMode] = useState<Mode>("Log in");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; field?: AuthField } | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    return () => opener?.focus();
  }, []);

  const creating = mode === "Create account";
  const needsCode = state.status === "signed-out" && state.signupCodeRequired && creating;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = creating ? await register(username, password, needsCode ? code : undefined) : await logIn(username, password);
    setBusy(false);
    if (!result.ok) {
      setError({ message: result.message, ...(result.field ? { field: result.field } : {}) });
      return;
    }
    setPassword("");
  }

  async function signOut() {
    setBusy(true);
    setError(null);
    try {
      await logOut();
    } catch (failure) {
      setError({ message: (failure as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const invalid = (field: AuthField) => (error?.field === field ? { "aria-invalid": true, "aria-describedby": errorId } : {});

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onDone();
      }}
      className="m-auto w-[calc(100%-2*var(--space-4))] max-w-[440px] bg-transparent p-0 text-[var(--color-ink)] backdrop:bg-black/35 backdrop:backdrop-blur-[2px]"
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-col gap-[var(--space-5)] rounded-[var(--radius-card)] bg-[var(--color-surface)] p-[var(--space-6)] shadow-[var(--shadow-float)]"
      >
        {state.status === "signed-in" ? (
          <>
            <div className="flex flex-col gap-[var(--space-2)]">
              <h2 id={titleId} className="card-title !text-[26px]">
                Your account
              </h2>
              <p className="text-[length:var(--text-label)] text-[var(--color-ink-muted)]">
                Signed in as <strong className="text-[var(--color-ink)]">{state.account.username}</strong>.
              </p>
            </div>
            <SyncSection />
            {error && (
              <p role="alert" className="text-[length:var(--text-label)] text-danger">
                {error.message}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-[var(--space-2)]">
              <button type="button" className="pill pill-muted mr-auto inline-flex items-center gap-[var(--space-2)]" onClick={signOut} disabled={busy}>
                <Icon name="log-out" size={16} />
                Log out
              </button>
              <button type="button" className="pill pill-action" onClick={onDone}>
                Done
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-[var(--space-5)]" noValidate>
            <div className="flex flex-col gap-[var(--space-3)]">
              <h2 id={titleId} className="card-title !text-[26px]">
                {creating ? "Create an account" : "Log in"}
              </h2>
              <p className="text-[length:var(--text-label)] text-[var(--color-ink-muted)]">
                An account keeps your words in step across your devices. Without one, LEXI keeps working from this
                browser as before. Sign-ups, log-ins and log-outs are kept in a security log with your IP address and
                browser name; your words never are.
              </p>
            </div>

            {state.status === "unavailable" ? (
              <p role="alert" className="flex items-start gap-[var(--space-2)] text-[length:var(--text-label)]">
                <Icon name="cloud-off" size={20} className="shrink-0" />
                {state.message}
              </p>
            ) : (
              <>
                <SegmentedPills
                  label="Log in or create an account"
                  options={MODES}
                  value={mode}
                  onChange={(next) => {
                    setMode(next);
                    setError(null);
                  }}
                />

                <div className="flex flex-col gap-[var(--space-2)]">
                  <label className="card-sub" htmlFor={usernameId}>
                    Username
                  </label>
                  <input
                    id={usernameId}
                    autoFocus
                    required
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={USERNAME_MAX_LENGTH}
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    className={FIELD_CLASS}
                    {...invalid("username")}
                  />
                </div>

                <div className="flex flex-col gap-[var(--space-2)]">
                  <label className="card-sub" htmlFor={passwordId}>
                    Password
                    {creating && <span className="opacity-70"> (at least {PASSWORD_MIN_LENGTH} characters)</span>}
                  </label>
                  <input
                    id={passwordId}
                    type="password"
                    required
                    autoComplete={creating ? "new-password" : "current-password"}
                    maxLength={PASSWORD_MAX_LENGTH}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className={FIELD_CLASS}
                    {...invalid("password")}
                  />
                </div>

                {needsCode && (
                  <div className="flex flex-col gap-[var(--space-2)]">
                    <label className="card-sub" htmlFor={codeId}>
                      Sign-up code
                    </label>
                    <input
                      id={codeId}
                      required
                      autoComplete="off"
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                      className={FIELD_CLASS}
                      {...invalid("code")}
                    />
                  </div>
                )}

                {error && (
                  <p id={errorId} role="alert" className="text-[length:var(--text-label)] text-danger">
                    {error.message}
                  </p>
                )}
              </>
            )}

            <div className="flex flex-wrap items-center justify-end gap-[var(--space-2)]">
              <button type="button" className="pill pill-muted" onClick={onDone}>
                Cancel
              </button>
              {state.status !== "unavailable" && (
                <button
                  type="submit"
                  className="pill pill-action"
                  disabled={busy || state.status === "loading" || username.trim() === "" || password === ""}
                >
                  {busy ? "Working…" : creating ? "Create account" : "Log in"}
                </button>
              )}
            </div>
          </form>
        )}
      </motion.div>
    </dialog>
  );
}
