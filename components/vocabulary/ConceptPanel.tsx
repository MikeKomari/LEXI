"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Chip } from "../ui/Chip";
import { Pinyin } from "../Pinyin";
import { Icon } from "../ui/Icon";
import { SpeakButton } from "../ui/SpeakButton";
import { useLiveQuery } from "../useLiveQuery";
import { ConceptGraph, type GraphNode } from "./ConceptGraph";
import {
  addExample,
  archiveConcept,
  getConceptDetail,
  moveExample,
  restoreConcept,
  removeExample,
  restoreExample,
  updateConcept,
  updateEntry,
  type ConceptDetail,
} from "@/application/vocabulary";
import type { LexiDatabase } from "@/application/repositories";
import { addToList, listsForConcept, removeFromList } from "@/application/lists";
import { findDuplicatesOf, mergeConcepts, type MergeReceipt } from "@/application/merge";
import { LANGUAGE_LABELS, LANGUAGE_TAG, type LanguageCode } from "@/domain/language";
import type { Example, LanguageEntry } from "@/domain/entities";
import type { DomainIssue } from "@/domain/errors";

const LANGUAGE_ORDER: readonly LanguageCode[] = ["zh", "ja", "ko"];
const INPUT = "w-full rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-3)] py-[var(--space-2)]";

type EditDraft = { writtenForm: string; reading: string; meaning: string };
type ExampleDraft = { entryId: string; text: string; translation: string };

/** Enter saves and Escape cancels, for the small inline forms in the panel. */
function formKeys(save: () => void, cancel: () => void) {
  return (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      save();
    }
  };
}

/** One toggle per list. Lists themselves are made on the Lists screen. */
function ListToggles({ db, conceptId }: { db: LexiDatabase; conceptId: string }) {
  const { data: lists = [] } = useLiveQuery((database) => listsForConcept(database, conceptId), [conceptId]);

  if (lists.length === 0) {
    return (
      <p className="card-sub">
        No lists yet. <Link href="/lists" className="underline">Make one</Link> to study a group of words together.
      </p>
    );
  }

  return (
    <ul className="flex flex-wrap gap-[var(--space-2)]">
      {lists.map(({ list, member }) => (
        <li key={list.id}>
          <button
            type="button"
            aria-pressed={member}
            onClick={() => void (member ? removeFromList(db, list.id, conceptId) : addToList(db, list.id, [conceptId]))}
            className={`pill h-8 text-[length:var(--text-caption)] ${member ? "pill-action" : "pill-muted"}`}
          >
            <Icon name={member ? "check" : "plus"} size={16} />
            {list.name}
          </button>
        </li>
      ))}
    </ul>
  );
}

type DuplicatesProps = {
  db: LexiDatabase;
  conceptId: string;
  label: string;
  onMerged?: (receipt: MergeReceipt) => void;
};

/** Other words with the same written form, each foldable into this one. Hidden when there are none. */
function Duplicates({ db, conceptId, label, onMerged }: DuplicatesProps) {
  const { data: matches = [] } = useLiveQuery((database) => findDuplicatesOf(database, conceptId), [conceptId]);
  const [problem, setProblem] = useState("");
  if (matches.length === 0) return null;

  async function merge(otherId: string) {
    const result = await mergeConcepts(db, conceptId, otherId);
    if (!result.ok) {
      setProblem(result.issues[0]?.message ?? "The words could not be merged.");
      return;
    }
    setProblem("");
    onMerged?.(result.value);
  }

  return (
    <section className="flex flex-col gap-[var(--space-2)]">
      <h3 className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">Same word as</h3>
      <p className="card-sub">
        Merging moves the other word&apos;s languages, examples, links, lists and review progress here, then archives it.
      </p>
      <ul className="flex flex-col gap-[var(--space-2)]">
        {matches.map(({ concept: other, forms }) => (
          <li key={other.id} className="flex flex-wrap items-center gap-[var(--space-2)]">
            <span className="flex min-w-0 flex-1 items-baseline gap-[var(--space-2)]">
              {forms.map((form) => (
                <span key={form.language} lang={LANGUAGE_TAG[form.language]} className={`cjk-${form.language} text-[length:var(--text-body)]`}>
                  {form.writtenForm}
                </span>
              ))}
              <span className="card-sub truncate">{other.label}</span>
            </span>
            <button
              type="button"
              onClick={() => void merge(other.id)}
              aria-label={`Merge ${other.label} into ${label}`}
              className="pill h-8 text-[length:var(--text-caption)]"
            >
              Merge into this word
            </button>
          </li>
        ))}
      </ul>
      {problem && (
        <p role="alert" className="text-[length:var(--text-label)] text-danger">
          {problem}
        </p>
      )}
    </section>
  );
}

type LinksListProps = {
  detail: ConceptDetail;
  onSelect: (conceptId: string) => void;
};

const LINK_PINYIN = "shrink-0 text-[length:var(--text-caption)] text-[var(--color-ink-muted)]";

/** Typed relationships and shared-character words, as a list under the graph. */
function LinksList({ detail, onSelect }: LinksListProps) {
  if (detail.relationships.length === 0 && detail.characterLinks.length === 0) {
    return (
      <p className="card-sub">
        No links yet. They appear automatically when an enrichment adds them or when another word
        shares a character with this one.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-[var(--space-1)]">
      {detail.relationships.map((view) => {
        const selectable = !!view.other && (view.otherForms?.length ?? 0) > 0;
        const form = view.otherForms?.[0] ?? view.other?.label ?? "?";
        return (
          <li key={view.relationship.id}>
            <button
              type="button"
              disabled={!selectable}
              onClick={() => view.other && onSelect(view.other.id)}
              className="flex w-full items-center gap-[var(--space-3)] rounded-[var(--radius-inner)] px-[var(--space-2)] py-[var(--space-1)] text-left hover:bg-[var(--color-surface-inset)] disabled:cursor-default disabled:opacity-60"
              title={selectable ? undefined : "Not in your vocabulary yet"}
            >
              <span lang="zh-Hans" className="cjk text-[length:var(--text-body)] font-[number:var(--weight-medium)]">
                {form}
              </span>
              <Pinyin text={form} stored={view.otherReading} language="zh" kind="word" className={LINK_PINYIN} />
              <span className="min-w-0 flex-1 truncate text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                {view.other?.label}
              </span>
              <Chip>{view.typeLabel}</Chip>
            </button>
          </li>
        );
      })}
      {detail.characterLinks.map((link) => (
        <li key={link.conceptId}>
          <button
            type="button"
            onClick={() => onSelect(link.conceptId)}
            className="flex w-full items-center gap-[var(--space-3)] rounded-[var(--radius-inner)] px-[var(--space-2)] py-[var(--space-1)] text-left hover:bg-[var(--color-surface-inset)]"
          >
            <span lang="zh-Hans" className="cjk text-[length:var(--text-body)] font-[number:var(--weight-medium)]">
              {link.forms[0] ?? link.other.label}
            </span>
            <Pinyin text={link.forms[0] ?? link.other.label} language="zh" kind="word" className={LINK_PINYIN} />
            <span className="min-w-0 flex-1 truncate text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
              {link.other.label}
            </span>
            <span className="chip">Shares {link.shared.join(" ")}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Stored relationships first, then shared-character words, each concept once. */
function graphNodes(detail: ConceptDetail): GraphNode[] {
  const nodes = new Map<string, GraphNode>();
  for (const view of detail.relationships) {
    const id = view.other?.id ?? view.relationship.id;
    if (nodes.has(id)) continue;
    const forms = view.otherForms ?? [];
    nodes.set(id, {
      id,
      form: forms[0] ?? view.other?.label ?? "?",
      label: view.other?.label ?? "",
      relation: view.typeLabel,
      kind: "typed",
      selectable: !!view.other && forms.length > 0,
    });
  }
  for (const link of detail.characterLinks) {
    if (nodes.has(link.conceptId)) continue;
    nodes.set(link.conceptId, {
      id: link.conceptId,
      form: link.forms[0] ?? link.other.label,
      label: link.other.label,
      relation: `Shares ${link.shared.join(" ")}`,
      kind: "character",
      selectable: true,
    });
  }
  return [...nodes.values()];
}

type ConceptPanelProps = {
  conceptId: string;
  db: LexiDatabase;
  onClose: () => void;
  onSelect: (conceptId: string) => void;
  /** Move focus to the heading whenever the word changes, as an overlay should. */
  focusOnChange?: boolean;
  /** Called after the word is archived from the panel, so the screen can offer an undo. */
  onArchived?: (conceptId: string, label: string) => void;
  /** Called after another word is merged into this one, so the screen can offer an undo. */
  onMerged?: (receipt: MergeReceipt) => void;
};

/**
 * Everything about one concept: its three entries, links and examples, with
 * inline editing. Shown beside the vocabulary table, or over it on narrow screens.
 */
export function ConceptPanel({
  conceptId,
  db,
  onClose,
  onSelect,
  focusOnChange = true,
  onArchived,
  onMerged,
}: ConceptPanelProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { data: detail, loading } = useLiveQuery((database) => getConceptDetail(database, conceptId), [conceptId]);

  const [editingConcept, setEditingConcept] = useState(false);
  const [labelDraft, setLabelDraft] = useState("");
  const [tagDraft, setTagDraft] = useState("");
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft>({ writtenForm: "", reading: "", meaning: "" });
  const [exampleDraft, setExampleDraft] = useState<ExampleDraft | null>(null);
  const [removed, setRemoved] = useState<Example | null>(null);
  const [problems, setProblems] = useState<readonly string[]>([]);

  // A new word resets every open form.
  useEffect(() => {
    setEditingConcept(false);
    setEditingEntryId(null);
    setExampleDraft(null);
    setRemoved(null);
    setProblems([]);
  }, [conceptId]);

  const loaded = detail?.concept.id === conceptId;
  useEffect(() => {
    if (focusOnChange && loaded) headingRef.current?.focus();
  }, [conceptId, focusOnChange, loaded]);

  function report(result: { ok: true } | { ok: false; issues: readonly DomainIssue[] }): boolean {
    if (!result.ok) {
      setProblems(result.issues.map((entry) => entry.message));
      return false;
    }
    setProblems([]);
    return true;
  }

  if (!detail) {
    return (
      <div className="flex flex-col gap-[var(--space-3)] p-[var(--card-padding)]">
        <p className="card-sub">{loading ? "Loading" : "This word no longer exists."}</p>
        <button type="button" onClick={onClose} className="pill h-8 self-start">
          Close
        </button>
      </div>
    );
  }

  const { concept } = detail;
  const entryFor = (language: LanguageCode) => detail.entries.find((entry) => entry.language === language);
  const hosts = LANGUAGE_ORDER.map(entryFor).filter((entry): entry is LanguageEntry => !!entry);
  const headline = hosts[0];

  async function saveConcept() {
    const result = await updateConcept(db, conceptId, {
      label: labelDraft,
      tags: tagDraft.split(",").map((tag) => tag.trim()),
    });
    if (report(result)) setEditingConcept(false);
  }

  async function saveEntry(entry: LanguageEntry) {
    if (report(await updateEntry(db, entry.id, draft))) setEditingEntryId(null);
  }

  async function saveExample() {
    if (!exampleDraft) return;
    const result = await addExample(db, exampleDraft.entryId, {
      text: exampleDraft.text,
      translation: exampleDraft.translation,
    });
    if (report(result)) setExampleDraft(null);
  }

  return (
    <div className="flex flex-col gap-[var(--space-5)] p-[var(--card-padding)]">
      <header className="flex items-start justify-between gap-[var(--space-3)]">
        <div className="flex min-w-0 flex-col gap-[var(--space-1)]">
          {headline && (
            <span
              lang={LANGUAGE_TAG[headline.language]}
              className={`cjk-${headline.language} text-[40px] font-[number:var(--weight-medium)] leading-none`}
            >
              {headline.writtenForm}
            </span>
          )}
          <h2 ref={headingRef} tabIndex={-1} className="card-title outline-none">
            {concept.label}
          </h2>
          <div className="flex flex-wrap items-center gap-[var(--space-2)]">
            {concept.tags.map((tag) => (
              <Chip key={tag}>{tag}</Chip>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 gap-[var(--space-2)]">
          <button
            type="button"
            onClick={() => {
              setLabelDraft(concept.label);
              setTagDraft(concept.tags.join(", "));
              setEditingConcept(true);
            }}
            className="icon-button h-8 w-8"
            aria-label={`Edit the label and tags of ${concept.label}`}
            title="Edit label and tags"
          >
            <Icon name="edit" size={16} />
          </button>
          {concept.archivedAt ? (
            <button
              type="button"
              onClick={() => void restoreConcept(db, conceptId)}
              className="icon-button h-8 w-8"
              aria-label={`Restore ${concept.label}`}
              title="Restore"
            >
              <Icon name="restore" size={16} />
            </button>
          ) : (
            <button
              type="button"
              onClick={async () => {
                await archiveConcept(db, conceptId);
                onArchived?.(conceptId, concept.label);
              }}
              className="icon-button h-8 w-8"
              aria-label={`Archive ${concept.label}`}
              title="Archive"
            >
              <Icon name="archive" size={16} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="icon-button h-8 w-8"
            aria-label="Close details"
            title="Close (Esc)"
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      </header>

      {editingConcept && (
        <div className="flex flex-col gap-[var(--space-2)]" onKeyDown={formKeys(() => void saveConcept(), () => setEditingConcept(false))}>
          <label className="card-sub" htmlFor="panel-label">
            Label
          </label>
          <input id="panel-label" autoFocus value={labelDraft} onChange={(event) => setLabelDraft(event.target.value)} className={INPUT} />
          <label className="card-sub" htmlFor="panel-tags">
            Tags, separated by commas
          </label>
          <input id="panel-tags" value={tagDraft} onChange={(event) => setTagDraft(event.target.value)} placeholder="home, hsk3-4" className={INPUT} />
          <div className="flex gap-[var(--space-2)]">
            <button type="button" onClick={() => void saveConcept()} className="pill pill-action h-8">
              Save
            </button>
            <button type="button" onClick={() => setEditingConcept(false)} className="pill h-8">
              Cancel
            </button>
          </div>
        </div>
      )}

      <section className="flex flex-col gap-[var(--space-2)]" aria-label="Languages">
        {LANGUAGE_ORDER.map((language) => {
          const entry = entryFor(language);
          const name = LANGUAGE_LABELS[language].label;
          const editing = entry && editingEntryId === entry.id;

          return (
            <div key={language} className="rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] px-[var(--space-3)] py-[var(--space-2)]">
              <div className="flex items-center justify-between gap-[var(--space-2)]">
                <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                  {name} {LANGUAGE_LABELS[language].nativeLabel}
                </span>
                {entry && !editing && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEntryId(entry.id);
                      setDraft({ writtenForm: entry.writtenForm, reading: entry.reading, meaning: entry.meaning });
                    }}
                    className="icon-button h-6 w-6"
                    aria-label={`Edit the ${name} entry`}
                    title={`Edit the ${name} entry`}
                  >
                    <Icon name="edit" size={16} />
                  </button>
                )}
              </div>

              {!entry ? (
                <p className="card-sub">No {name} entry yet</p>
              ) : editing ? (
                <div
                  className="mt-[var(--space-2)] flex flex-col gap-[var(--space-2)]"
                  onKeyDown={formKeys(() => void saveEntry(entry), () => setEditingEntryId(null))}
                >
                  <label className="sr-only" htmlFor={`panel-written-${entry.id}`}>
                    {name} written form
                  </label>
                  <input
                    id={`panel-written-${entry.id}`}
                    lang={LANGUAGE_TAG[language]}
                    autoFocus
                    value={draft.writtenForm}
                    onChange={(event) => setDraft({ ...draft, writtenForm: event.target.value })}
                    className={`cjk ${INPUT} bg-[var(--color-surface)]`}
                  />
                  <label className="sr-only" htmlFor={`panel-reading-${entry.id}`}>
                    Reading
                  </label>
                  <input
                    id={`panel-reading-${entry.id}`}
                    value={draft.reading}
                    onChange={(event) => setDraft({ ...draft, reading: event.target.value })}
                    placeholder="Reading"
                    className={`${INPUT} bg-[var(--color-surface)]`}
                  />
                  <label className="sr-only" htmlFor={`panel-meaning-${entry.id}`}>
                    Meaning
                  </label>
                  <input
                    id={`panel-meaning-${entry.id}`}
                    value={draft.meaning}
                    onChange={(event) => setDraft({ ...draft, meaning: event.target.value })}
                    placeholder="Meaning"
                    className={`${INPUT} bg-[var(--color-surface)]`}
                  />
                  <div className="flex gap-[var(--space-2)]">
                    <button type="button" onClick={() => void saveEntry(entry)} className="pill pill-action h-8">
                      Save
                    </button>
                    <button type="button" onClick={() => setEditingEntryId(null)} className="pill h-8">
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-x-[var(--space-3)]">
                  <span lang={LANGUAGE_TAG[language]} className={`cjk-${language} text-[length:var(--text-card-title)] font-[number:var(--weight-medium)] leading-snug`}>
                    {entry.writtenForm}
                  </span>
                  <SpeakButton text={entry.writtenForm} language={language} />
                  <span className="text-[length:var(--text-label)] text-[var(--color-ink-muted)]">{entry.reading}</span>
                  {entry.meaning && entry.meaning !== concept.label && (
                    <span className="text-[length:var(--text-label)]">{entry.meaning}</span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {problems.length > 0 && (
        <ul role="alert" className="flex flex-col gap-[var(--space-1)]">
          {problems.map((line) => (
            <li key={line} className="text-danger text-[length:var(--text-caption)]">
              {line}
            </li>
          ))}
        </ul>
      )}

      <Duplicates db={db} conceptId={conceptId} label={concept.label} onMerged={onMerged} />

      <section className="flex flex-col gap-[var(--space-2)]">
        <h3 className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">Lists</h3>
        <ListToggles db={db} conceptId={conceptId} />
      </section>

      <section className="flex flex-col gap-[var(--space-2)]">
        <h3 className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">Links</h3>
        {(detail.relationships.length > 0 || detail.characterLinks.length > 0) && (
          <>
            <ConceptGraph
              center={{ form: headline?.writtenForm ?? concept.label, label: concept.label }}
              nodes={graphNodes(detail)}
              onSelect={onSelect}
            />
            <p className="flex flex-wrap items-center gap-[var(--space-3)] text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
              <span className="flex items-center gap-[var(--space-1)]">
                <span aria-hidden="true" className="inline-block h-0.5 w-4 bg-[var(--color-accent-lavender-strong)]" />
                Stored relationship
              </span>
              <span className="flex items-center gap-[var(--space-1)]">
                <span aria-hidden="true" className="inline-block w-4 border-t-2 border-dashed border-[var(--color-accent-pink-strong)]" />
                Shares a character
              </span>
            </p>
          </>
        )}
        <LinksList detail={detail} onSelect={onSelect} />
      </section>

      <section className="flex flex-col gap-[var(--space-2)]">
        <h3 className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">Examples</h3>
        {detail.examples.length === 0 ? (
          <p className="card-sub">No examples yet. Add one so the word has context to review against.</p>
        ) : (
          <ul className="flex flex-col gap-[var(--space-2)]">
            {detail.examples.map((example) => {
              const host = detail.entries.find((entry) => entry.id === example.languageEntryId);
              // Order only means something among one entry's examples: the first is the one cards show.
              const peers = detail.examples.filter((item) => item.languageEntryId === example.languageEntryId);
              const rank = peers.indexOf(example);
              return (
                <li key={example.id} className="flex items-start gap-[var(--space-3)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)]">
                  <div className="min-w-0 flex-1">
                    <p lang={host ? LANGUAGE_TAG[host.language] : undefined} className="cjk text-[length:var(--text-body)]">
                      {example.text}
                    </p>
                    {host && (
                      <Pinyin
                        text={example.text}
                        stored={example.reading}
                        language={host.language}
                        kind="sentence"
                        className="block text-[length:var(--text-caption)] text-[var(--color-ink-muted)]"
                      />
                    )}
                    {example.translation && <p className="card-sub">{example.translation}</p>}
                  </div>
                  {host && <SpeakButton text={example.text} language={host.language} />}
                  {peers.length > 1 && (
                    <>
                      <button
                        type="button"
                        disabled={rank === 0}
                        onClick={() => void moveExample(db, example.id, -1)}
                        className="icon-button h-7 w-7 shrink-0 disabled:opacity-30"
                        aria-label={`Move the example "${example.text}" up`}
                        title="Move up"
                      >
                        <Icon name="chevron-up" size={16} />
                      </button>
                      <button
                        type="button"
                        disabled={rank === peers.length - 1}
                        onClick={() => void moveExample(db, example.id, 1)}
                        className="icon-button h-7 w-7 shrink-0 disabled:opacity-30"
                        aria-label={`Move the example "${example.text}" down`}
                        title="Move down"
                      >
                        <Icon name="chevron-down" size={16} />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await removeExample(db, example.id);
                      setRemoved(example);
                    }}
                    className="icon-button h-7 w-7 shrink-0"
                    aria-label={`Remove the example "${example.text}"`}
                    title="Remove example"
                  >
                    <Icon name="archive" size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {removed && (
          <p role="status" className="card-sub flex items-center gap-[var(--space-2)]">
            Example removed.
            <button
              type="button"
              className="underline"
              onClick={async () => {
                await restoreExample(db, removed.id);
                setRemoved(null);
              }}
            >
              Undo
            </button>
          </p>
        )}

        {exampleDraft ? (
          <div className="flex flex-col gap-[var(--space-2)]" onKeyDown={formKeys(() => void saveExample(), () => setExampleDraft(null))}>
            {hosts.length > 1 && (
              <>
                <label className="sr-only" htmlFor="panel-example-lang">
                  Example language
                </label>
                <select
                  id="panel-example-lang"
                  value={exampleDraft.entryId}
                  onChange={(event) => setExampleDraft({ ...exampleDraft, entryId: event.target.value })}
                  className={`${INPUT} self-start`}
                >
                  {hosts.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {LANGUAGE_LABELS[entry.language].label} · {entry.writtenForm}
                    </option>
                  ))}
                </select>
              </>
            )}
            <label className="sr-only" htmlFor="panel-example">
              New example sentence
            </label>
            <input
              id="panel-example"
              autoFocus
              lang={LANGUAGE_TAG[hosts.find((entry) => entry.id === exampleDraft.entryId)?.language ?? "zh"]}
              value={exampleDraft.text}
              onChange={(event) => setExampleDraft({ ...exampleDraft, text: event.target.value })}
              placeholder="New example sentence"
              className={`cjk ${INPUT}`}
            />
            <label className="sr-only" htmlFor="panel-example-tr">
              Translation
            </label>
            <input
              id="panel-example-tr"
              value={exampleDraft.translation}
              onChange={(event) => setExampleDraft({ ...exampleDraft, translation: event.target.value })}
              placeholder="English translation"
              className={INPUT}
            />
            <div className="flex gap-[var(--space-2)]">
              <button type="button" onClick={() => void saveExample()} className="pill pill-action h-8">
                Add example
              </button>
              <button type="button" onClick={() => setExampleDraft(null)} className="pill h-8">
                Cancel
              </button>
            </div>
          </div>
        ) : (
          hosts[0] && (
            <button
              type="button"
              onClick={() => setExampleDraft({ entryId: hosts[0]!.id, text: "", translation: "" })}
              className="pill h-8 self-start"
            >
              Add an example
              <Icon name="plus" size={16} />
            </button>
          )
        )}
      </section>
    </div>
  );
}
