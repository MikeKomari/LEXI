"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import { NAME_MAX_LENGTH, ROLE_MAX_LENGTH, saveProfile, type Profile } from "@/lib/profile";

const ROLE_SUGGESTIONS = ["Student", "Developer", "Designer", "Teacher", "Translator"] as const;

const FIELD_CLASS =
  "w-full rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-body)] text-[var(--color-ink)]";

type ProfileDialogProps = {
  /** "welcome" on the first visit; "edit" when opened from the avatar. */
  mode?: "welcome" | "edit";
  initial?: Profile | null;
  /** Called after the profile is saved, skipped or (when editing) cancelled. */
  onDone?: () => void;
};

/**
 * Asks for a name and what the person does. On the first visit it is the
 * welcome, and skipping saves an empty profile so it does not ask again; from
 * the avatar it edits the profile. It is a native modal dialog, which traps
 * focus and makes the page behind it inert.
 */
export function ProfileDialog({ mode = "welcome", initial, onDone }: ProfileDialogProps) {
  const welcome = mode === "welcome";
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const nameId = useId();
  const roleId = useId();
  const [name, setName] = useState(initial?.name ?? "");
  const [role, setRole] = useState(initial?.role ?? "");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // jsdom and very old browsers have no showModal.
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    // The dialog is unmounted rather than closed, which skips the browser's own
    // focus restore, so hand focus back to whatever opened it.
    return () => opener?.focus();
  }, []);

  function finish(profile: Profile) {
    saveProfile(profile);
    onDone?.();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      // Escape counts as "Skip for now" on the welcome and "Cancel" when editing.
      onCancel={(event) => {
        event.preventDefault();
        if (welcome) finish({ name: "", role: "" });
        else onDone?.();
      }}
      className="m-auto w-[calc(100%-2*var(--space-4))] max-w-[440px] bg-transparent p-0 text-[var(--color-ink)] backdrop:bg-black/35 backdrop:backdrop-blur-[2px]"
    >
      <motion.form
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        onSubmit={(event) => {
          event.preventDefault();
          finish({ name, role });
        }}
        className="flex flex-col gap-[var(--space-5)] rounded-[var(--radius-card)] bg-[var(--color-surface)] p-[var(--space-6)] shadow-[var(--shadow-float)]"
      >
        <div className="flex flex-col gap-[var(--space-3)]">
          <span className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-inner)] bg-[var(--color-action)] text-[var(--color-on-action)]">
            <Icon name="logo" size={24} weight="semibold" />
          </span>
          <h2 id={titleId} className="card-title !text-[26px]">
            {welcome ? "Welcome to LEXI" : "Your profile"}
          </h2>
          <p className="text-[length:var(--text-label)] text-[var(--color-ink-muted)]">
            {welcome
              ? "Learn Chinese first, with Japanese and Korean alongside. Before you start, how should LEXI greet you?"
              : "LEXI uses your name in the dashboard greeting."}
          </p>
        </div>

        <div className="flex flex-col gap-[var(--space-2)]">
          <label className="card-sub" htmlFor={nameId}>
            Your name
          </label>
          <input
            id={nameId}
            autoFocus
            required
            autoComplete="given-name"
            maxLength={NAME_MAX_LENGTH}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Mike, 小明, ゆき…"
            className={FIELD_CLASS}
          />
        </div>

        <div className="flex flex-col gap-[var(--space-2)]">
          <label className="card-sub" htmlFor={roleId}>
            What do you do? <span className="opacity-70">(optional)</span>
          </label>
          <input
            id={roleId}
            autoComplete="organization-title"
            maxLength={ROLE_MAX_LENGTH}
            value={role}
            onChange={(event) => setRole(event.target.value)}
            placeholder="Student, designer, nurse…"
            className={FIELD_CLASS}
          />
          <div className="flex flex-wrap gap-[var(--space-2)]" role="group" aria-label="Suggestions">
            {ROLE_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                aria-pressed={role === suggestion}
                onClick={() => setRole(role === suggestion ? "" : suggestion)}
                className={`chip ${role === suggestion ? "!bg-[var(--color-action)] !text-[var(--color-on-action)]" : ""}`}
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>

        <p className="flex items-start gap-[var(--space-2)] text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
          <Icon name="lock" size={16} className="mt-px shrink-0" />
          Kept only in this browser, never in your vocabulary data or anywhere else.
          {welcome && " You can change it later from your avatar."}
        </p>

        <div className="flex flex-wrap items-center justify-end gap-[var(--space-2)]">
          {/* Keeps whatever was typed; on the welcome an empty name counts as a skip. */}
          <Link
            href="/guide"
            onClick={() => (welcome ? finish({ name, role }) : onDone?.())}
            className="mr-auto text-[length:var(--text-label)] text-[var(--color-ink-muted)] underline underline-offset-4 hover:text-[var(--color-ink)]"
          >
            {welcome ? "See how LEXI works" : "How LEXI works"}
          </Link>
          <button
            type="button"
            className="pill pill-muted"
            onClick={() => (welcome ? finish({ name: "", role: "" }) : onDone?.())}
          >
            {welcome ? "Skip for now" : "Cancel"}
          </button>
          <button type="submit" className="pill pill-action" disabled={name.trim() === ""}>
            {welcome ? "Get started" : "Save"}
          </button>
        </div>
      </motion.form>
    </dialog>
  );
}
