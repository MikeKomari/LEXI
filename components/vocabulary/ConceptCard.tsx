"use client";

import { memo, useEffect, useState } from "react";
import { motion } from "motion/react";
import { Chip } from "../ui/Chip";
import { Icon } from "../ui/Icon";
import { useLiveQuery } from "../useLiveQuery";
import {
  addExample,
  getConceptDetail,
  removeExample,
  restoreExample,
  updateConcept,
  updateEntry,
  type ConceptWithEntries,
} from "@/application/vocabulary";
import type { LexiDatabase } from "@/application/repositories";
import { LANGUAGE_LABELS, LANGUAGE_TAG, type LanguageCode } from "@/domain/language";
import type { Example, LanguageEntry } from "@/domain/entities";
import type { DomainIssue } from "@/domain/errors";

const LANGUAGE_ORDER: readonly LanguageCode[] = ["zh", "ja", "ko"];

type EditDraft = { writtenForm: string; reading: string; meaning: string };
type ExampleDraft = { entryId: string; text: string; translation: string };

const INPUT = "rounded-[var(--radius-pill)] px-[var(--space-3)] py-[var(--space-1)]";

/** Enter saves and Escape cancels, for the small inline forms on this card. */
function formKeys(save: () => void, cancel: () => void) {
  return (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      save();
    }
  };
}

type ConceptCardProps = {
  row: ConceptWithEntries;
  db: LexiDatabase;
};

// Memoised: typing in the search box re-renders the list, not every card.
export const ConceptCard = memo(function ConceptCard({ row, db }: ConceptCardProps) {
  const [open, setOpen] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft>({ writtenForm: "", reading: "", meaning: "" });
  const [editingConcept, setEditingConcept] = useState(false);
  const [labelDraft, setLabelDraft] = useState(row.concept.label);
  const [tagDraft, setTagDraft] = useState(row.concept.tags.join(", "));
  const [exampleDraft, setExampleDraft] = useState<ExampleDraft | null>(null);
  const [removed, setRemoved] = useState<Example | null>(null);
  const [problems, setProblems] = useState<readonly string[]>([]);

  // Keep the concept form in step with saves made elsewhere while it is closed.
  useEffect(() => {
    if (editingConcept) return;
    setLabelDraft(row.concept.label);
    setTagDraft(row.concept.tags.join(", "));
  }, [row.concept.label, row.concept.tags, editingConcept]);

  // Closed cards do not query at all, so a write does not wake every card on the page.
  const { data: detail } = useLiveQuery(
    (database) => getConceptDetail(database, row.concept.id),
    [row.concept.id],
    { enabled: open },
  );

  function report(result: { ok: true } | { ok: false; issues: readonly DomainIssue[] }): boolean {
    if (!result.ok) {
      setProblems(result.issues.map((entry) => entry.message));
      return false;
    }
    setProblems([]);
    return true;
  }

  async function saveEntry(entry: LanguageEntry) {
    if (report(await updateEntry(db, entry.id, draft))) setEditingEntryId(null);
  }

  async function saveConcept() {
    const result = await updateConcept(db, row.concept.id, {
      label: labelDraft,
      tags: tagDraft.split(",").map((tag) => tag.trim()),
    });
    if (report(result)) setEditingConcept(false);
  }

  function cancelConcept() {
    setEditingConcept(false);
    setLabelDraft(row.concept.label);
    setTagDraft(row.concept.tags.join(", "));
  }

  async function saveExample() {
    if (!exampleDraft) return;
    const result = await addExample(db, exampleDraft.entryId, {
      text: exampleDraft.text,
      translation: exampleDraft.translation,
    });
    if (report(result)) setExampleDraft(null);
  }

  async function dropExample(example: Example) {
    await removeExample(db, example.id);
    setRemoved(example);
  }

  async function undoRemove() {
    if (!removed) return;
    await restoreExample(db, removed.id);
    setRemoved(null);
  }

  const entryFor = (language: LanguageCode): LanguageEntry | undefined =>
    row.entries.find((entry) => entry.language === language);

  // Chinese is the main language, so new examples default to it.
  const exampleHosts = LANGUAGE_ORDER.map(entryFor).filter((entry): entry is LanguageEntry => !!entry);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="card flex flex-col gap-[var(--space-3)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-[var(--space-3)]">
        <div className="flex min-w-0 flex-col gap-[var(--space-1)]">
          {editingConcept ? (
            <div className="flex flex-col gap-[var(--space-2)]" onKeyDown={formKeys(() => void saveConcept(), cancelConcept)}>
              <label className="sr-only" htmlFor={`label-${row.concept.id}`}>
                Concept label
              </label>
              <input
                id={`label-${row.concept.id}`}
                autoFocus
                value={labelDraft}
                onChange={(event) => setLabelDraft(event.target.value)}
                className={`${INPUT} bg-[var(--color-surface-inset)] text-[length:var(--text-card-title)]`}
              />
              <label className="sr-only" htmlFor={`tags-${row.concept.id}`}>
                Tags
              </label>
              <input
                id={`tags-${row.concept.id}`}
                value={tagDraft}
                onChange={(event) => setTagDraft(event.target.value)}
                placeholder="home, hsk4"
                className={`${INPUT} bg-[var(--color-surface-inset)] text-[length:var(--text-caption)]`}
              />
              <div className="flex gap-[var(--space-2)]">
                <button type="button" onClick={() => void saveConcept()} className="pill pill-ink h-8">
                  Save
                </button>
                <button type="button" onClick={cancelConcept} className="pill h-8">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <h2 className="card-title">{row.concept.label}</h2>
          )}

          <div className="flex flex-wrap items-center gap-[var(--space-2)]">
            {row.concept.tags.map((tag) => (
              <Chip key={tag}>{tag}</Chip>
            ))}
            <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
              {row.entries.length} of 3 languages
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-[var(--space-2)]">
          {!editingConcept && (
            <button
              type="button"
              onClick={() => setEditingConcept(true)}
              className="icon-button h-8 w-8"
              aria-label={`Edit ${row.concept.label}`}
              title="Edit label and tags"
            >
              <Icon name="edit" size={16} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((current) => !current)}
            aria-expanded={open}
            className="pill h-8"
          >
            {open ? "Hide" : "Details"}
            <Icon name={open ? "chevron-down" : "chevron-right"} size={16} />
          </button>
        </div>
      </div>

      <ul className="flex flex-col gap-[var(--space-2)]">
        {LANGUAGE_ORDER.map((language) => {
          const entry = entryFor(language);
          const isEditing = entry && editingEntryId === entry.id;
          const name = LANGUAGE_LABELS[language].label;

          return (
            <li
              key={language}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-[var(--space-3)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)]"
            >
              <span className="w-16 text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">{name}</span>

              {!entry ? (
                <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                  No {name} entry yet
                </span>
              ) : isEditing ? (
                <span
                  className="flex flex-col gap-[var(--space-2)]"
                  onKeyDown={formKeys(() => void saveEntry(entry), () => setEditingEntryId(null))}
                >
                  <label className="sr-only" htmlFor={`written-${entry.id}`}>
                    {name} written form
                  </label>
                  <input
                    id={`written-${entry.id}`}
                    lang={LANGUAGE_TAG[language]}
                    autoFocus
                    value={draft.writtenForm}
                    onChange={(event) => setDraft({ ...draft, writtenForm: event.target.value })}
                    className={`cjk ${INPUT} bg-[var(--color-surface)]`}
                  />
                  <label className="sr-only" htmlFor={`reading-${entry.id}`}>
                    Reading
                  </label>
                  <input
                    id={`reading-${entry.id}`}
                    value={draft.reading}
                    onChange={(event) => setDraft({ ...draft, reading: event.target.value })}
                    placeholder="Reading"
                    className={`${INPUT} bg-[var(--color-surface)] text-[length:var(--text-caption)]`}
                  />
                  <label className="sr-only" htmlFor={`meaning-${entry.id}`}>
                    Meaning
                  </label>
                  <input
                    id={`meaning-${entry.id}`}
                    value={draft.meaning}
                    onChange={(event) => setDraft({ ...draft, meaning: event.target.value })}
                    placeholder="Meaning"
                    className={`${INPUT} bg-[var(--color-surface)] text-[length:var(--text-caption)]`}
                  />
                </span>
              ) : (
                <span className="flex min-w-0 flex-wrap items-baseline gap-[var(--space-3)]">
                  <span
                    lang={LANGUAGE_TAG[language]}
                    className={`cjk-${language} text-[length:var(--text-course-title)] font-[number:var(--weight-medium)]`}
                  >
                    {entry.writtenForm}
                  </span>
                  <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                    {entry.reading}
                  </span>
                  <span className="text-[length:var(--text-caption)]">{entry.meaning}</span>
                </span>
              )}

              {entry && (
                <span className="flex shrink-0 gap-[var(--space-2)]">
                  {isEditing ? (
                    <>
                      <button type="button" onClick={() => void saveEntry(entry)} className="pill pill-ink h-8">
                        Save
                      </button>
                      <button type="button" onClick={() => setEditingEntryId(null)} className="pill h-8">
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEntryId(entry.id);
                        setDraft({
                          writtenForm: entry.writtenForm,
                          reading: entry.reading,
                          meaning: entry.meaning,
                        });
                      }}
                      className="icon-button h-8 w-8"
                      aria-label={`Edit the ${name} entry for ${row.concept.label}`}
                      title={`Edit the ${name} entry`}
                    >
                      <Icon name="edit" size={16} />
                    </button>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {problems.length > 0 && (
        <ul role="alert" className="flex flex-col gap-[var(--space-1)]">
          {problems.map((line) => (
            <li key={line} className="text-danger text-[length:var(--text-caption)]">
              {line}
            </li>
          ))}
        </ul>
      )}

      {open && (
        <div className="flex flex-col gap-[var(--space-4)]">
          {!detail ? (
            <p className="card-sub">Loading the full entry</p>
          ) : (
            <>
              <div className="flex flex-col gap-[var(--space-3)]">
                <h3 className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">
                  Examples
                </h3>
                {detail.examples.length === 0 ? (
                  <p className="card-sub">
                    No examples yet. Add one so the word has context to review against.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-[var(--space-2)]">
                    {detail.examples.map((example) => {
                      const host = detail.entries.find((entry) => entry.id === example.languageEntryId);
                      return (
                        <li
                          key={example.id}
                          className="flex items-start gap-[var(--space-3)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)]"
                        >
                          <div className="min-w-0 flex-1">
                            <p lang={host ? LANGUAGE_TAG[host.language] : undefined} className="cjk text-[length:var(--text-body)]">
                              {example.text}
                            </p>
                            {example.translation && <p className="card-sub">{example.translation}</p>}
                            <p className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                              {host ? LANGUAGE_LABELS[host.language].label : "Unknown language"}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void dropExample(example)}
                            className="icon-button h-8 w-8 shrink-0"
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
                    <button type="button" onClick={() => void undoRemove()} className="underline">
                      Undo
                    </button>
                  </p>
                )}

                {exampleDraft ? (
                  <div
                    className="flex flex-col gap-[var(--space-2)]"
                    onKeyDown={formKeys(() => void saveExample(), () => setExampleDraft(null))}
                  >
                    {exampleHosts.length > 1 && (
                      <>
                        <label className="sr-only" htmlFor={`example-lang-${row.concept.id}`}>
                          Example language
                        </label>
                        <select
                          id={`example-lang-${row.concept.id}`}
                          value={exampleDraft.entryId}
                          onChange={(event) => setExampleDraft({ ...exampleDraft, entryId: event.target.value })}
                          className={`${INPUT} self-start bg-[var(--color-surface-inset)] py-[var(--space-2)] text-[length:var(--text-label)]`}
                        >
                          {exampleHosts.map((entry) => (
                            <option key={entry.id} value={entry.id}>
                              {LANGUAGE_LABELS[entry.language].label} · {entry.writtenForm}
                            </option>
                          ))}
                        </select>
                      </>
                    )}
                    <label className="sr-only" htmlFor={`example-${row.concept.id}`}>
                      New example sentence
                    </label>
                    <input
                      id={`example-${row.concept.id}`}
                      autoFocus
                      lang={LANGUAGE_TAG[exampleHosts.find((entry) => entry.id === exampleDraft.entryId)?.language ?? "zh"]}
                      value={exampleDraft.text}
                      onChange={(event) => setExampleDraft({ ...exampleDraft, text: event.target.value })}
                      placeholder="New example sentence"
                      className={`cjk ${INPUT} bg-[var(--color-surface-inset)] py-[var(--space-2)]`}
                    />
                    <label className="sr-only" htmlFor={`example-tr-${row.concept.id}`}>
                      Translation
                    </label>
                    <input
                      id={`example-tr-${row.concept.id}`}
                      value={exampleDraft.translation}
                      onChange={(event) => setExampleDraft({ ...exampleDraft, translation: event.target.value })}
                      placeholder="English translation"
                      className={`${INPUT} bg-[var(--color-surface-inset)] py-[var(--space-2)] text-[length:var(--text-caption)]`}
                    />
                    <div className="flex gap-[var(--space-2)]">
                      <button type="button" onClick={() => void saveExample()} className="pill pill-ink h-8">
                        Add example
                      </button>
                      <button type="button" onClick={() => setExampleDraft(null)} className="pill h-8">
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  exampleHosts[0] && (
                    <button
                      type="button"
                      onClick={() => setExampleDraft({ entryId: exampleHosts[0]!.id, text: "", translation: "" })}
                      className="pill h-8 self-start"
                    >
                      Add an example
                      <Icon name="plus" size={16} />
                    </button>
                  )
                )}
              </div>

              <div className="flex flex-col gap-[var(--space-2)]">
                <h3 className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">
                  Relationships
                </h3>
                {detail.relationships.length === 0 && detail.characterLinks.length === 0 ? (
                  <p className="card-sub">
                    No links yet. They appear here automatically when an enrichment adds them or when
                    another word shares a character with this one.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-[var(--space-2)]">
                    {detail.relationships.map((view) => (
                      <li
                        key={view.relationship.id}
                        className="flex flex-wrap items-center gap-[var(--space-3)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)]"
                      >
                        <Chip>{view.typeLabel}</Chip>
                        <span className="flex flex-wrap items-baseline gap-[var(--space-2)]">
                          {view.otherForms && view.otherForms.length > 0 && (
                            <span className="cjk text-[length:var(--text-course-title)] font-[number:var(--weight-medium)]">
                              {view.otherForms.join(" · ")}
                            </span>
                          )}
                          <span className="text-[length:var(--text-label)] text-[var(--color-ink-muted)]">
                            {view.other ? view.other.label : "Unknown concept"}
                          </span>
                        </span>
                        <span className="ml-auto text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                          {view.outgoing ? "outgoing" : "incoming"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {detail.characterLinks.length > 0 && (
                  <div className="flex flex-col gap-[var(--space-2)]">
                    <p className="card-sub">Shares characters with</p>
                    <ul className="flex flex-wrap gap-[var(--space-2)]">
                      {detail.characterLinks.map((link) => (
                        <li
                          key={link.conceptId}
                          className="flex items-baseline gap-[var(--space-2)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] px-[var(--space-3)] py-[var(--space-2)]"
                          title={`Shares ${link.shared.join(", ")}`}
                        >
                          <span lang="zh-Hans" className="cjk text-[length:var(--text-body)] font-[number:var(--weight-medium)]">
                            {link.forms[0] ?? link.other.label}
                          </span>
                          <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                            {link.other.label}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </motion.div>
  );
});
