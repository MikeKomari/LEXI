"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Card } from "../ui/Card";
import { Icon } from "../ui/Icon";
import { IconButton } from "../ui/IconButton";
import { useLexiDatabase } from "../DatabaseProvider";
import { useLiveQuery } from "../useLiveQuery";
import { WordPackPicker } from "../packs/WordPackPicker";
import {
  addToList,
  archiveList,
  createList,
  getListDetail,
  appendToList,
  listLists,
  matchPastedWords,
  moveInList,
  removeManyFromList,
  sendMissingToInbox,
  type InboxSend,
  removeFromList,
  restoreList,
  updateList,
  type ListSummary,
} from "@/application/lists";
import { listVocabulary } from "@/application/vocabulary";
import type { LexiDatabase } from "@/application/repositories";
import { LANGUAGE_TAG } from "@/domain/language";
import { isChineseWord } from "@/domain/pasted-words";
import type { List } from "@/domain/entities";

const INPUT =
  "w-full rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)]";
const SUGGESTIONS = 8;

function NewListForm({ db, onCreated }: { db: LexiDatabase; onCreated: (list: List) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const result = await createList(db, { name });
    if (!result.ok) {
      setError(result.issues.map((entry) => entry.message).join(" "));
      return;
    }
    setError("");
    setName("");
    onCreated(result.value);
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-[var(--space-2)]">
      <label className="sr-only" htmlFor="new-list-name">
        New list name
      </label>
      <div className="flex gap-[var(--space-2)]">
        <input
          id="new-list-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="New list, e.g. HSK 3.0 Level 4 or Travel"
          className={INPUT}
        />
        <button type="submit" className="pill pill-action shrink-0">
          <Icon name="plus" size={16} />
          Create
        </button>
      </div>
      {error && <p className="text-[length:var(--text-caption)] text-danger">{error}</p>}
    </form>
  );
}

function ListPicker({
  lists,
  selectedId,
  onSelect,
}: {
  lists: readonly ListSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <ul className="flex flex-col gap-[var(--space-1)]">
      {lists.map(({ list, size, due, new: fresh }) => {
        const selected = list.id === selectedId;
        return (
          <li key={list.id}>
            <button
              type="button"
              onClick={() => onSelect(list.id)}
              aria-current={selected ? "true" : undefined}
              className={`flex w-full items-center gap-[var(--space-3)] rounded-[var(--radius-inner)] px-[var(--space-3)] py-[var(--space-2)] text-left transition-colors ${
                selected ? "bg-[var(--color-action)] text-[var(--color-on-action)]" : "hover:bg-[var(--color-surface-inset)]"
              }`}
            >
              <Icon name="lists" size={16} />
              <span className="min-w-0 flex-1 truncate text-[length:var(--text-label)] font-[number:var(--weight-medium)]">
                {list.name}
              </span>
              <span className="text-[length:var(--text-caption)] opacity-80">
                {size} {size === 1 ? "word" : "words"}
                {due > 0 ? ` · ${due} due` : fresh > 0 ? ` · ${fresh} new` : ""}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const MISSING_SHOWN = 30;

type PasteOutcome = { added: string[]; alreadyInList: number; missing: string[] };

/**
 * Adds every word of a pasted word list (HSK, JLPT, a textbook glossary) that
 * is already in the vocabulary. Readings and meanings in the paste are
 * ignored, and one Undo takes back exactly the words it added.
 */
function PasteWords({ db, listId }: { db: LexiDatabase; listId: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<PasteOutcome | null>(null);
  const [sent, setSent] = useState<InboxSend | null>(null);
  const [sendError, setSendError] = useState("");

  useEffect(() => {
    setOpen(false);
    setText("");
    setOutcome(null);
    setSent(null);
  }, [listId]);

  const sendable = outcome ? outcome.missing.filter(isChineseWord) : [];

  const send = async () => {
    if (!outcome) return;
    setBusy(true);
    try {
      const result = await sendMissingToInbox(db, listId, outcome.missing);
      if (!result.ok) {
        setSendError(result.issues.map((entry) => entry.message).join(" "));
        return;
      }
      setSendError("");
      setSent(result.value);
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const match = await matchPastedWords(db, listId, text);
      const added = await appendToList(db, listId, match.conceptIds);
      setOutcome({ added, alreadyInList: match.alreadyInList, missing: match.missing });
      setSent(null);
      setText("");
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="pill pill-muted h-8 self-start text-[length:var(--text-caption)]">
        <Icon name="plus" size={16} />
        Paste a word list
      </button>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-[var(--space-2)]">
      <label className="card-sub" htmlFor="list-paste">
        Paste a word list, such as HSK 3.0 Level 4. Words already in your vocabulary are added; pinyin, meanings and numbers are ignored.
      </label>
      <textarea
        id="list-paste"
        rows={5}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={"爱情 àiqíng love\n安排 ānpái arrange\n…"}
        className="w-full rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)]"
      />
      <div className="flex gap-[var(--space-2)]">
        <button type="submit" disabled={busy || !text.trim()} className="pill pill-action h-8 disabled:opacity-50">
          Add matching words
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setOutcome(null);
          }}
          className="pill pill-muted h-8"
        >
          Close
        </button>
      </div>
      {outcome && (
        <div role="status" className="card-sub flex flex-col gap-[var(--space-1)]">
          <p className="flex flex-wrap items-center gap-[var(--space-2)]">
            {outcome.added.length === 0 && outcome.alreadyInList === 0
              ? "None of these words are in your vocabulary yet."
              : `Added ${outcome.added.length} ${outcome.added.length === 1 ? "word" : "words"}${
                  outcome.alreadyInList > 0 ? `, ${outcome.alreadyInList} already in the list` : ""
                }.`}
            {outcome.added.length > 0 && (
              <button
                type="button"
                className="underline"
                onClick={() => {
                  void removeManyFromList(db, listId, outcome.added);
                  setOutcome(null);
                }}
              >
                Undo
              </button>
            )}
          </p>
          {outcome.missing.length > 0 && (
            <p>
              {outcome.missing.length} not in your vocabulary yet:{" "}
              <span lang="zh-Hans" className="cjk">
                {outcome.missing.slice(0, MISSING_SHOWN).join("、")}
                {outcome.missing.length > MISSING_SHOWN ? "…" : ""}
              </span>
            </p>
          )}
          {sendable.length > 0 && !sent && (
            <div className="flex flex-col gap-[var(--space-1)]">
              <button type="button" disabled={busy} onClick={() => void send()} className="pill pill-action h-8 self-start disabled:opacity-50">
                <Icon name="plus" size={16} />
                Send {sendable.length} to the Inbox
              </button>
              <p>
                They wait in the Inbox for enrichment, and each joins this list as soon as it is added to your vocabulary.
              </p>
            </div>
          )}
          {sendError && <p className="text-danger">{sendError}</p>}
          {sent && (
            <p>
              Sent {sent.created} to the Inbox
              {sent.linked > 0 ? `; ${sent.linked} already there will join this list too` : ""}
              {sent.notChinese.length > 0 ? `; ${sent.notChinese.length} in Japanese or Korean script left out, since the Inbox takes Chinese` : ""}
              .{" "}
              <Link href="/inbox" className="underline">
                Open the Inbox
              </Link>{" "}
              to enrich them in batches.
            </p>
          )}
        </div>
      )}
    </form>
  );
}

function ListDetailCard({
  db,
  listId,
  onArchived,
}: {
  db: LexiDatabase;
  listId: string;
  onArchived: (list: List) => void;
}) {
  const { data: detail } = useLiveQuery((database) => getListDetail(database, listId), [listId]);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 140);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setEditing(false);
    setQuery("");
    setError("");
  }, [listId]);

  const { data: candidates = [] } = useLiveQuery(
    (database) => (debounced.trim() ? listVocabulary(database, { query: debounced }) : Promise.resolve([])),
    [debounced],
  );

  if (!detail) return <Card><p className="card-sub">Loading</p></Card>;

  const memberIds = new Set(detail.members.map((member) => member.concept.id));
  const suggestions = candidates.filter((row) => !memberIds.has(row.concept.id)).slice(0, SUGGESTIONS);

  const save = async () => {
    const result = await updateList(db, listId, { name, description });
    if (!result.ok) {
      setError(result.issues.map((entry) => entry.message).join(" "));
      return;
    }
    setError("");
    setEditing(false);
  };

  return (
    <Card
      title={detail.list.name}
      subtitle={detail.list.description || `${detail.members.length} ${detail.members.length === 1 ? "word" : "words"}`}
      control={
        <div className="flex flex-wrap items-center gap-[var(--space-1)]">
          {detail.members.length > 0 && (
            <Link href={`/review?list=${encodeURIComponent(listId)}`} className="pill pill-action h-8 text-[length:var(--text-caption)]">
              <Icon name="review" size={16} />
              Review this list
            </Link>
          )}
          <IconButton
            icon="edit"
            label="Rename this list"
            iconSize={16}
            square
            onClick={() => {
              setName(detail.list.name);
              setDescription(detail.list.description);
              setEditing(!editing);
            }}
          />
          <IconButton
            icon="archive"
            label="Archive this list"
            iconSize={16}
            square
            onClick={async () => {
              await archiveList(db, listId);
              onArchived(detail.list);
            }}
          />
        </div>
      }
    >
      {editing && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          className="flex flex-col gap-[var(--space-2)]"
        >
          <label className="card-sub" htmlFor="list-name">
            Name
          </label>
          <input id="list-name" value={name} onChange={(event) => setName(event.target.value)} className={INPUT} />
          <label className="card-sub" htmlFor="list-description">
            Description, optional
          </label>
          <input
            id="list-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className={INPUT}
          />
          {error && <p className="text-[length:var(--text-caption)] text-danger">{error}</p>}
          <div className="flex gap-[var(--space-2)]">
            <button type="submit" className="pill pill-action h-8">
              Save
            </button>
            <button type="button" onClick={() => setEditing(false)} className="pill pill-muted h-8">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-col gap-[var(--space-2)]">
        <label className="card-sub" htmlFor="list-add-search">
          Add words
        </label>
        <input
          id="list-add-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by word, reading or meaning"
          className={INPUT}
        />
        {suggestions.length > 0 && (
          <ul aria-label="Matching words" className="flex flex-col gap-[var(--space-1)]">
            {suggestions.map((row) => {
              const zh = row.entries.find((entry) => entry.language === "zh") ?? row.entries[0];
              return (
                <li key={row.concept.id}>
                  <button
                    type="button"
                    onClick={() => void addToList(db, listId, [row.concept.id])}
                    className="flex w-full items-center gap-[var(--space-3)] rounded-[var(--radius-inner)] px-[var(--space-3)] py-[var(--space-1)] text-left hover:bg-[var(--color-surface-inset)]"
                  >
                    <Icon name="plus" size={16} />
                    {zh && (
                      <span lang={LANGUAGE_TAG[zh.language]} className={`cjk-${zh.language} text-[length:var(--text-body)]`}>
                        {zh.writtenForm}
                      </span>
                    )}
                    <span className="card-sub truncate">{row.concept.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {debounced.trim() && suggestions.length === 0 && (
          <p className="card-sub">No other words match.</p>
        )}
        <PasteWords db={db} listId={listId} />
      </div>

      {detail.members.length === 0 ? (
        <p className="card-sub">
          This list is empty. Search or paste a word list above, or add a word from its panel on the Vocabulary screen.
        </p>
      ) : (
        <ol className="flex flex-col gap-[var(--space-2)]">
          {detail.members.map((member, index) => (
            <li
              key={member.concept.id}
              className="flex flex-wrap items-center gap-[var(--space-3)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] px-[var(--space-3)] py-[var(--space-2)]"
            >
              <span className="w-6 text-right text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">{index + 1}</span>
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-[var(--space-3)]">
                {member.entries.map((entry) => (
                  <span key={entry.id} lang={LANGUAGE_TAG[entry.language]} className={`cjk-${entry.language} text-[length:var(--text-body)]`}>
                    {entry.writtenForm}
                  </span>
                ))}
                <span className="card-sub">{member.concept.label}</span>
              </span>
              <span className="flex items-center gap-[var(--space-1)]">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => void moveInList(db, listId, member.membership.targetId, -1)}
                  aria-label={`Move ${member.concept.label} up`}
                  className="icon-button h-7 w-7 disabled:opacity-30"
                >
                  <Icon name="chevron-up" size={16} />
                </button>
                <button
                  type="button"
                  disabled={index === detail.members.length - 1}
                  onClick={() => void moveInList(db, listId, member.membership.targetId, 1)}
                  aria-label={`Move ${member.concept.label} down`}
                  className="icon-button h-7 w-7 disabled:opacity-30"
                >
                  <Icon name="chevron-down" size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => void removeFromList(db, listId, member.membership.targetId)}
                  aria-label={`Remove ${member.concept.label} from the list`}
                  className="icon-button h-7 w-7"
                >
                  <Icon name="close" size={16} />
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export function ListsScreen() {
  const { db, error: dbError } = useLexiDatabase();
  const { data: lists = [], loading } = useLiveQuery((database) => listLists(database), []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [archived, setArchived] = useState<List | null>(null);

  // A link such as /lists?list=lst_… opens that list.
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("list");
    if (requested) setSelectedId(requested);
  }, []);

  // Keep a live list selected. Wait for the first load, so a list asked for by link is not dropped.
  useEffect(() => {
    if (loading) return;
    if (lists.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (!lists.some((summary) => summary.list.id === selectedId)) setSelectedId(lists[0]!.list.id);
  }, [lists, loading, selectedId]);

  return (
    <>
      <h1 className="page-title">Lists</h1>
      <p className="card-sub">
        Group words however you study them, by textbook chapter, topic or trip, and review one list at a time.
      </p>

      {dbError && (
        <p className="rounded-[var(--radius-inner)] bg-[var(--color-icon-tile-warm)] p-[var(--space-3)] text-[length:var(--text-label)]">
          {dbError}
        </p>
      )}

      <div className="grid gap-[var(--gutter)] lg:grid-cols-[minmax(260px,1fr)_2fr]">
        <div className="flex min-w-0 flex-col gap-[var(--gutter)]">
        <Card title="Your lists" subtitle={loading ? "Loading" : `${lists.length} ${lists.length === 1 ? "list" : "lists"}`}>
          {db && <NewListForm db={db} onCreated={(list) => setSelectedId(list.id)} />}
          {archived && (
            <p role="status" className="card-sub flex items-center gap-[var(--space-2)]">
              Archived {archived.name}.
              <button
                type="button"
                className="underline"
                onClick={() => {
                  if (db) void restoreList(db, archived.id);
                  setSelectedId(archived.id);
                  setArchived(null);
                }}
              >
                Undo
              </button>
            </p>
          )}
          {lists.length > 0 ? (
            <ListPicker lists={lists} selectedId={selectedId} onSelect={setSelectedId} />
          ) : (
            !loading && <p className="card-sub">No lists yet. Name your first one above, or add an HSK level below.</p>
          )}
        </Card>
          {db && (
            <Card title="HSK 3.0 levels" subtitle="Ready-made lists, with pinyin and meanings">
              <WordPackPicker db={db} />
            </Card>
          )}
        </div>

        {db && selectedId && <ListDetailCard db={db} listId={selectedId} onArchived={setArchived} />}
      </div>
    </>
  );
}
