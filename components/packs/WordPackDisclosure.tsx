"use client";

import { useId, useState } from "react";
import { Icon } from "../ui/Icon";
import { WordPackPicker } from "./WordPackPicker";
import type { LexiDatabase } from "@/application/repositories";

/**
 * The HSK 3.0 packs, folded away until asked for (TSD D-037). Many people
 * keep only their own words, so the levels are never shown by default, and
 * nothing about them is loaded until this is opened.
 */
export function WordPackDisclosure({ db, label = "Add an HSK 3.0 level" }: { db: LexiDatabase; label?: string }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <div className="flex flex-col gap-[var(--space-2)]">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
        className="pill pill-muted h-8 self-start text-[length:var(--text-caption)]"
      >
        <Icon name={open ? "chevron-up" : "chevron-down"} size={16} />
        {label}
      </button>
      {/* Mounted only when open, so the pack list is fetched only on request. */}
      {open && (
        <div id={panelId}>
          <WordPackPicker db={db} />
        </div>
      )}
    </div>
  );
}
