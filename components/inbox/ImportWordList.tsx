"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Card } from "../ui/Card";
import { WordPackPicker } from "../packs/WordPackPicker";
import { Icon } from "../ui/Icon";
import { useLiveQuery } from "../useLiveQuery";
import { importWordList, listLists, type WordListImport } from "@/application/lists";
import type { LexiDatabase } from "@/application/repositories";

const NEW_LIST = "__new__";
const INPUT =
  "w-full rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)] text-[var(--color-ink)]";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * Starts from a whole word list, such as an HSK 3.0 level (TSD D-035, D-036):
 * words you already have join the list straight away, and the rest wait in
 * the Inbox below until a batch is enriched, then join the list too.
 */
export function ImportWordList({ db, onClose }: { db: LexiDatabase; onClose: () => void }) {
  const { data: lists = [] } = useLiveQuery((database) => listLists(database), []);
  const [choice, setChoice] = useState(NEW_LIST);
  const [newName, setNewName] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<WordListImport | null>(null);
  const ids = useId();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const outcome = await importWordList(
        db,
        choice === NEW_LIST ? { newListName: newName } : { listId: choice },
        text,
      );
      if (!outcome.ok) {
        setError(outcome.issues.map((entry) => entry.message).join(" "));
        return;
      }
      setError("");
      setResult(outcome.value);
      setText("");
      setNewName("");
      setChoice(outcome.value.list.id);
    } finally {
      setBusy(false);
    }
  };

  const skippedArchived = result?.inbox.skipped.archived ?? 0;

  return (
    <Card
      title="Import words"
      subtitle="Add a ready-made HSK 3.0 level, or paste a list of your own."
      control={
        <button type="button" onClick={onClose} className="icon-button h-8 w-8" aria-label="Close the import">
          <Icon name="close" size={16} />
        </button>
      }
    >
      <section aria-labelledby={`${ids}-packs`} className="flex flex-col gap-[var(--space-2)]">
        <h3 id={`${ids}-packs`} className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">
          HSK 3.0, ready to review
        </h3>
        <WordPackPicker db={db} />
      </section>

      <h3 className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">Or paste your own list</h3>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-[var(--space-3)]">
        <div className="grid gap-[var(--space-3)] md:grid-cols-2">
          <div className="flex flex-col gap-[var(--space-2)]">
            <label className="card-sub" htmlFor={`${ids}-list`}>
              Into list
            </label>
            <select id={`${ids}-list`} value={choice} onChange={(event) => setChoice(event.target.value)} className={INPUT}>
              {lists.map(({ list, size }) => (
                <option key={list.id} value={list.id}>
                  {list.name} ({size})
                </option>
              ))}
              <option value={NEW_LIST}>New list…</option>
            </select>
          </div>
          {choice === NEW_LIST && (
            <div className="flex flex-col gap-[var(--space-2)]">
              <label className="card-sub" htmlFor={`${ids}-name`}>
                New list name
              </label>
              <input
                id={`${ids}-name`}
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder="HSK 3.0 Level 4"
                className={INPUT}
              />
            </div>
          )}
        </div>

        <label className="card-sub" htmlFor={`${ids}-text`}>
          Words. Any layout works: pinyin, meanings and numbering are ignored.
        </label>
        <textarea
          id={`${ids}-text`}
          rows={6}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={"1. 爱情 àiqíng love\n2. 安排 ānpái arrange\n3. 安全 ānquán safe"}
          className="cjk-zh w-full rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)] text-[length:var(--text-label)] text-[var(--color-ink)]"
        />

        {error && (
          <p role="alert" className="text-[length:var(--text-caption)] text-danger">
            {error}
          </p>
        )}

        <div>
          <button type="submit" disabled={busy || !text.trim()} className="pill pill-action h-9 disabled:opacity-50">
            <Icon name="plus" size={16} />
            Import
          </button>
        </div>
      </form>

      {result && (
        <div role="status" className="card-sub flex flex-col gap-[var(--space-1)]">
          <p className="font-[number:var(--weight-medium)] text-[var(--color-ink)]">
            Imported into {result.list.name}
            {result.listCreated ? " (new list)" : ""}.
          </p>
          <ul className="flex list-disc flex-col gap-[var(--space-1)] pl-[var(--space-5)]">
            <li>
              {plural(result.added.length, "word you already have was", "words you already have were")} added to the list
              {result.alreadyInList > 0 ? `; ${result.alreadyInList} were already in it` : ""}.
            </li>
            <li>
              {plural(result.inbox.created, "new word is", "new words are")} waiting below for enrichment
              {result.inbox.linked > 0 ? `, plus ${result.inbox.linked} that were already waiting` : ""}. Each joins the list once it is added to
              your vocabulary.
            </li>
            {skippedArchived > 0 && (
              <li>{plural(skippedArchived, "word is", "words are")} in your archive and were left there; restore them under Archived to use them.</li>
            )}
            {result.inbox.notChinese.length > 0 && (
              <li>{plural(result.inbox.notChinese.length, "word", "words")} in Japanese or Korean script were left out, since the Inbox takes Chinese.</li>
            )}
          </ul>
          <p>
            Next: pick a batch below, copy the prompt and enrich it.{" "}
            <Link href={`/lists?list=${encodeURIComponent(result.list.id)}`} className="underline">
              Open the list
            </Link>
          </p>
        </div>
      )}
    </Card>
  );
}
