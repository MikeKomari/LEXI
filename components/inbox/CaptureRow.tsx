"use client";

import { memo } from "react";
import { motion } from "motion/react";
import { Chip } from "../ui/Chip";
import { Icon } from "../ui/Icon";
import type { CaptureItem, CaptureStatus } from "@/domain/entities";

const STATUS_LABEL: Record<CaptureStatus, string> = {
  captured: "Captured",
  selected: "Selected",
  enriched: "Enriched",
  converted: "Added to vocabulary",
  needs_review: "Needs review",
  archived: "Archived",
};

type CaptureRowProps = {
  item: CaptureItem;
  selected: boolean;
  onToggle: (id: string) => void;
  onEdit: (item: CaptureItem) => void;
  onArchive: (id: string) => void;
  onRestore: (id: string) => void;
  /** List names by id, for the lists a word joins once enriched. */
  listNames: ReadonlyMap<string, string>;
};

/*
 * Memoised so that typing in the composer, or selecting a different row, does
 * not re-render the whole list. Every handler comes from a stable useCallback.
 */
export const CaptureRow = memo(function CaptureRow({
  item,
  selected,
  onToggle,
  onEdit,
  onArchive,
  onRestore,
  listNames,
}: CaptureRowProps) {
  const lists = (item.listIds ?? []).map((id) => listNames.get(id)).filter((name): name is string => !!name);
  const isArchived = item.archivedAt !== undefined;
  // Enrichment skips words it already added, so they cannot join a batch.
  const isAdded = item.status === "converted";

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="row"
      style={{
        backgroundColor: selected
          ? "var(--color-accent-lavender-soft)"
          : "var(--color-surface-inset)",
      }}
    >
      <input
        type="checkbox"
        checked={selected}
        disabled={isAdded}
        onChange={() => onToggle(item.id)}
        aria-label={`Select ${item.sourceText}`}
        title={isAdded ? "Already added to your vocabulary" : undefined}
        className="h-4 w-4 shrink-0 accent-[var(--color-ink)]"
      />

      <span lang="zh-Hans" className="cjk shrink-0 text-[length:var(--text-course-title)] font-[number:var(--weight-medium)]">
        {item.sourceText}
      </span>

      <span className="min-w-0 truncate text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
        {item.notes || STATUS_LABEL[item.status]}
      </span>

      <span className="hidden shrink-0 items-center gap-[var(--space-2)] md:flex">
        {item.tags.map((tag) => (
          <Chip key={tag}>{tag}</Chip>
        ))}
        {!isAdded &&
          lists.map((name) => (
            <span key={name} title={`Joins the list ${name} once enriched`}>
              <Chip icon="lists">{name}</Chip>
            </span>
          ))}
      </span>

      <button
        type="button"
        onClick={() => onEdit(item)}
        className="icon-button h-8 w-8 shrink-0"
        aria-label={`Edit ${item.sourceText}`}
      >
        <Icon name="edit" size={16} />
      </button>

      <button
        type="button"
        onClick={() => (isArchived ? onRestore(item.id) : onArchive(item.id))}
        className="icon-button h-8 w-8 shrink-0"
        aria-label={isArchived ? `Restore ${item.sourceText}` : `Archive ${item.sourceText}`}
      >
        <Icon name={isArchived ? "restore" : "archive"} size={16} />
      </button>
    </motion.div>
  );
});
