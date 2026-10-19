"use client";

import { motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import { NAME_MAX_LENGTH, ROLE_MAX_LENGTH, saveProfile, type Profile } from "@/lib/profile";

const ROLE_SUGGESTIONS = ["Student", "Developer", "Designer", "Teacher", "Translator"] as const;

const FIELD_CLASS =
  "w-full rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-body)] text-[var(--color-ink)]";

type ProfileDialogProps = {
  /** Called after the profile is saved or skipped. */
  onDone?: () => void;
};

/**
 * The first-visit welcome: asks for a name and what the person does. Skipping
 * saves an empty profile, so it does not ask again. It is a native modal
 * dialog, which traps focus and makes the page behind it inert.
 */
export function ProfileDialog({ onDone }: ProfileDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const nameId = useId();
  const roleId = useId();
  const [name, setName] = useState("");
  const [role, setRole] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    // jsdom and very old browsers have no showModal.
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }, []);

  function finish(profile: Profile) {
    saveProfile(profile);
    onDone?.();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      // Escape counts as "Skip for now".
      onCancel={(event) => {
        event.preventDefault();
        finish({ name: "", role: "" });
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
          <span className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-inner)] bg-[var(--color-ink)] text-[var(--color-ink-on-dark)]">
            <Icon name="logo" size={20} />
          </span>
          <h2 id={titleId} className="card-title !text-[26px]">
            Welcome to LEXI
          </h2>
          <p className="text-[length:var(--text-label)] text-[var(--color-ink-muted)]">
            Learn Chinese first, with Japanese and Korean alongside. Before you start, how should LEXI greet you?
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
                className={`chip ${role === suggestion ? "!bg-[var(--color-ink)] !text-[var(--color-ink-on-dark)]" : ""}`}
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>

        <p className="flex items-start gap-[var(--space-2)] text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
          <Icon name="lock" size={16} className="mt-px shrink-0" />
          Kept only in this browser, never in your vocabulary data or anywhere else.
        </p>

        <div className="flex flex-wrap justify-end gap-[var(--space-2)]">
          <button type="button" className="pill pill-muted" onClick={() => finish({ name: "", role: "" })}>
            Skip for now
          </button>
          <button type="submit" className="pill pill-ink" disabled={name.trim() === ""}>
            Get started
          </button>
        </div>
      </motion.form>
    </dialog>
  );
}
