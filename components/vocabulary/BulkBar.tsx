"use client";

import { useState } from "react";
import { Icon } from "../ui/Icon";
import { useLiveQuery } from "../useLiveQuery";
import {
  addConceptsToList,
  addTagToConcepts,
  archiveConcepts,
  bulkChangeSize,
  removeTagFromConcepts,
  restoreConcepts,
  type BulkChange,
} from "@/application/bulk";
import type { LexiDatabase } from "@/application/repositories";
import { listLists } from "@/application/lists";

function words(count: number): string {
  return `${count} ${count === 1 ? "word" : "words"}`;
}

const FIELD =
  "rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)]";

export type BulkResult = { change: BulkChange; message: string };

type BulkBarProps = {
  db: LexiDatabase;
  /** Picked words the current filters still show; every action applies to these. */
  pickedIds: readonly string[];
  shownCount: number;
  tags: readonly string[];
  /** Showing archived words, so the action brings them back instead of archiving them. */
  archivedView: boolean;
  onPickAll: () => void;
  onClear: () => void;
  onDone: (result: BulkResult) => void;
};

/** Actions for the words picked in the vocabulary table, each undone in one step from the screen. */
export function BulkBar({ db, pickedIds, shownCount, tags, archivedView, onPickAll, onClear, onDone }: BulkBarProps) {
  const { data: lists = [] } = useLiveQuery((database) => listLists(database), []);
  const [tag, setTag] = useState("");
  const [listId, setListId] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const none = pickedIds.length === 0;
  const chosenList = lists.find((entry) => entry.list.id === listId) ?? lists[0];

  async function run(action: () => Promise<BulkResult | string>) {
    setBusy(true);
    setProblem("");
    try {
      const result = await action();
      if (typeof result === "string") setProblem(result);
      else onDone(result);
    } finally {
      setBusy(false);
    }
  }

  const retag = (adding: boolean) =>
    run(async () => {
      const name = tag.trim();
      const result = adding
        ? await addTagToConcepts(db, pickedIds, name)
        : await removeTagFromConcepts(db, pickedIds, name);
      if (!result.ok) return result.issues[0]?.message ?? "That tag could not be saved.";
      const count = bulkChangeSize(result.value);
      setTag("");
      return {
        change: result.value,
        message: adding
          ? count === 0
            ? `Every picked word already has "${name}".`
            : `Added "${name}" to ${words(count)}.`
          : count === 0
            ? `None of the picked words has "${name}".`
            : `Removed "${name}" from ${words(count)}.`,
      };
    });

  const addToList = () =>
    run(async () => {
      if (!chosenList) return "Create a list first, on the Lists screen.";
      const change = await addConceptsToList(db, chosenList.list.id, pickedIds);
      const added = bulkChangeSize(change);
      const already = pickedIds.length - added;
      return {
        change,
        message:
          added === 0
            ? `Every picked word is already in ${chosenList.list.name}.`
            : `Added ${words(added)} to ${chosenList.list.name}.${already > 0 ? ` ${words(already)} already there.` : ""}`,
      };
    });

  const archiveOrRestore = () =>
    run(async () => {
      if (archivedView) {
        const change = await restoreConcepts(db, pickedIds);
        return { change, message: `Restored ${words(bulkChangeSize(change))}.` };
      }
      const change = await archiveConcepts(db, pickedIds);
      return {
        change,
        message: `Archived ${words(bulkChangeSize(change))}. They are out of your lists and reviews, and kept under Archived.`,
      };
    });

  return (
    <div
      role="group"
      aria-label="Bulk edit"
      className="mx-[var(--card-padding)] flex flex-col gap-[var(--space-2)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)]"
    >
      <div className="flex flex-wrap items-center gap-[var(--space-2)] text-[length:var(--text-label)]">
        <span aria-live="polite" className="font-[number:var(--weight-medium)]">
          {words(pickedIds.length)} picked
        </span>
        <button type="button" className="underline" onClick={onPickAll} disabled={pickedIds.length === shownCount}>
          Pick all {shownCount} shown
        </button>
        {!none && (
          <button type="button" className="underline" onClick={onClear}>
            Clear
          </button>
        )}
        <span className="card-sub hidden md:inline">Shift-click picks a range</span>
      </div>

      <div className="flex flex-wrap items-center gap-[var(--space-2)]">
        <label className="sr-only" htmlFor="bulk-tag">
          Tag
        </label>
        <input
          id="bulk-tag"
          list="bulk-tag-options"
          value={tag}
          onChange={(event) => setTag(event.target.value)}
          placeholder="Tag"
          className={`${FIELD} w-[140px] bg-[var(--color-surface)]`}
        />
        <datalist id="bulk-tag-options">
          {tags.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
        <button type="button" className="pill h-9" disabled={none || busy || !tag.trim()} onClick={() => void retag(true)}>
          <Icon name="plus" size={16} />
          Add tag
        </button>
        <button type="button" className="pill h-9" disabled={none || busy || !tag.trim()} onClick={() => void retag(false)}>
          <Icon name="close" size={16} />
          Remove tag
        </button>

        {lists.length > 0 && (
          <>
            <label className="sr-only" htmlFor="bulk-list">
              List
            </label>
            <select
              id="bulk-list"
              value={chosenList?.list.id ?? ""}
              onChange={(event) => setListId(event.target.value)}
              className={`${FIELD} bg-[var(--color-surface)]`}
            >
              {lists.map((entry) => (
                <option key={entry.list.id} value={entry.list.id}>
                  {entry.list.name}
                </option>
              ))}
            </select>
            <button type="button" className="pill h-9" disabled={none || busy} onClick={() => void addToList()}>
              <Icon name="lists" size={16} />
              Add to list
            </button>
          </>
        )}

        <button type="button" className="pill h-9" disabled={none || busy} onClick={() => void archiveOrRestore()}>
          <Icon name={archivedView ? "restore" : "archive"} size={16} />
          {archivedView ? "Restore" : "Archive"}
        </button>
      </div>

      {problem && (
        <p role="alert" className="text-[length:var(--text-label)] text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
