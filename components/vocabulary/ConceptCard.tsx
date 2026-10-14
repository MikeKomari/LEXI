"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import { Chip } from "../ui/Chip";
import { Icon } from "../ui/Icon";
import {
  addExample,
  getConceptDetail,
  updateConcept,
  updateEntry,
  type ConceptDetail,
  type ConceptWithEntries,
} from "@/application/vocabulary";
import type { LexiDatabase } from "@/application/repositories";
import { LANGUAGE_LABELS, type LanguageCode } from "@/domain/language";
import type { LanguageEntry } from "@/domain/entities";

const LANGUAGE_ORDER: readonly LanguageCode[] = ["zh", "ja", "ko"];

type EditDraft = { writtenForm: string; reading: string; meaning: string };

type ConceptCardProps = {
  row: ConceptWithEntries;
  db: LexiDatabase;
  onChanged: () => void;
};

export function ConceptCard({ row, db, onChanged }: ConceptCardProps) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<ConceptDetail | null>(null);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft>({ writtenForm: "", reading: "", meaning: "" });
  const [editingConcept, setEditingConcept] = useState(false);
  const [labelDraft, setLabelDraft] = useState(row.concept.label);
  const [tagDraft, setTagDraft] = useState(row.concept.tags.join(", "));
  const [exampleDraft, setExampleDraft] = useState<{ entryId: string; text: string; translation: string } | null>(null);
  const [problems, setProblems] = useState<readonly string[]>([]);

  const load = useCallback(async () => {
    const next = await getConceptDetail(db, row.concept.id);
    setDetail(next ?? null);
  }, [db, row.concept.id]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  async function saveEntry(entry: LanguageEntry) {
    const result = await updateEntry(db, entry.id, draft);
    if (!result.ok) {
      setProblems(result.issues.map((entryIssue) => entryIssue.message));
      return;
    }
    setProblems([]);
    setEditingEntryId(null);
    await load();
    onChanged();
  }

  async function saveConcept() {
    const result = await updateConcept(db, row.concept.id, {
      label: labelDraft,
      tags: tagDraft.split(",").map((tag) => tag.trim()),
    });
    if (!result.ok) {
      setProblems(result.issues.map((entryIssue) => entryIssue.message));
      return;
    }
    setProblems([]);
    setEditingConcept(false);
    await load();
    onChanged();
  }

  async function saveExample() {
    if (!exampleDraft) return;
    const result = await addExample(db, exampleDraft.entryId, {
      text: exampleDraft.text,
      translation: exampleDraft.translation,
    });
    if (!result.ok) {
      setProblems(result.issues.map((entryIssue) => entryIssue.message));
      return;
    }
    setProblems([]);
    setExampleDraft(null);
    await load();
    onChanged();
  }

  const entryFor = (language: LanguageCode): LanguageEntry | undefined =>
    row.entries.find((entry) => entry.language === language);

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
            <div className="flex flex-col gap-[var(--space-2)]">
              <label className="sr-only" htmlFor={`label-${row.concept.id}`}>
                Concept label
              </label>
              <input
                id={`label-${row.concept.id}`}
                value={labelDraft}
                onChange={(event) => setLabelDraft(event.target.value)}
                className="rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-3)] py-[var(--space-1)] text-[length:var(--text-card-title)]"
              />
              <label className="sr-only" htmlFor={`tags-${row.concept.id}`}>
                Tags
              </label>
              <input
                id={`tags-${row.concept.id}`}
                value={tagDraft}
                onChange={(event) => setTagDraft(event.target.value)}
                placeholder="home, hsk4"
                className="rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-3)] py-[var(--space-1)] text-[length:var(--text-caption)]"
              />
              <div className="flex gap-[var(--space-2)]">
                <button type="button" onClick={saveConcept} className="pill pill-ink h-8">
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingConcept(false);
                    setLabelDraft(row.concept.label);
                    setTagDraft(row.concept.tags.join(", "));
                  }}
                  className="pill h-8"
                >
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

          return (
            <li
              key={language}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-[var(--space-3)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)]"
            >
              <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                {LANGUAGE_LABELS[language].label}
              </span>

              {!entry ? (
                <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                  No {LANGUAGE_LABELS[language].label} entry yet
                </span>
              ) : isEditing ? (
                <span className="flex flex-col gap-[var(--space-2)]">
                  <label className="sr-only" htmlFor={`written-${entry.id}`}>
                    {LANGUAGE_LABELS[language].label} written form
                  </label>
                  <input
                    id={`written-${entry.id}`}
                    value={draft.writtenForm}
                    onChange={(event) => setDraft({ ...draft, writtenForm: event.target.value })}
                    className="cjk rounded-[var(--radius-pill)] bg-[var(--color-surface)] px-[var(--space-3)] py-[var(--space-1)]"
                  />
                  <label className="sr-only" htmlFor={`reading-${entry.id}`}>
                    Reading
                  </label>
                  <input
                    id={`reading-${entry.id}`}
                    value={draft.reading}
                    onChange={(event) => setDraft({ ...draft, reading: event.target.value })}
                    className="rounded-[var(--radius-pill)] bg-[var(--color-surface)] px-[var(--space-3)] py-[var(--space-1)] text-[length:var(--text-caption)]"
                  />
                  <label className="sr-only" htmlFor={`meaning-${entry.id}`}>
                    Meaning
                  </label>
                  <input
                    id={`meaning-${entry.id}`}
                    value={draft.meaning}
                    onChange={(event) => setDraft({ ...draft, meaning: event.target.value })}
                    className="rounded-[var(--radius-pill)] bg-[var(--color-surface)] px-[var(--space-3)] py-[var(--space-1)] text-[length:var(--text-caption)]"
                  />
                </span>
              ) : (
                <span className="flex min-w-0 flex-wrap items-baseline gap-[var(--space-3)]">
                  <span className={`cjk-${language} text-[length:var(--text-course-title)] font-[number:var(--weight-medium)]`}>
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
                      <button type="button" onClick={() => saveEntry(entry)} className="pill pill-ink h-8">
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingEntryId(null)}
                        className="pill h-8"
                      >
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
                      aria-label={`Edit the ${LANGUAGE_LABELS[language].label} entry for ${row.concept.label}`}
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
            <li key={line} className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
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
                      const host = detail.entries.find(
                        (entry) => entry.id === example.languageEntryId,
                      );
                      return (
                        <li
                          key={example.id}
                          className="rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)]"
                        >
                          <p className="cjk text-[length:var(--text-body)]">{example.text}</p>
                          {example.translation && (
                            <p className="card-sub">{example.translation}</p>
                          )}
                          <p className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                            {host ? LANGUAGE_LABELS[host.language].label : "Unknown language"}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {exampleDraft ? (
                  <div className="flex flex-col gap-[var(--space-2)]">
                    <label className="sr-only" htmlFor={`example-${row.concept.id}`}>
                      New example sentence
                    </label>
                    <input
                      id={`example-${row.concept.id}`}
                      value={exampleDraft.text}
                      onChange={(event) =>
                        setExampleDraft({ ...exampleDraft, text: event.target.value })
                      }
                      placeholder="New example sentence"
                      className="cjk rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-3)] py-[var(--space-2)]"
                    />
                    <label className="sr-only" htmlFor={`example-tr-${row.concept.id}`}>
                      Translation
                    </label>
                    <input
                      id={`example-tr-${row.concept.id}`}
                      value={exampleDraft.translation}
                      onChange={(event) =>
                        setExampleDraft({ ...exampleDraft, translation: event.target.value })
                      }
                      placeholder="English translation"
                      className="rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-3)] py-[var(--space-2)] text-[length:var(--text-caption)]"
                    />
                    <div className="flex gap-[var(--space-2)]">
                      <button type="button" onClick={saveExample} className="pill pill-ink h-8">
                        Add example
                      </button>
                      <button
                        type="button"
                        onClick={() => setExampleDraft(null)}
                        className="pill h-8"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  detail.entries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const first = detail.entries[0];
                        if (first) setExampleDraft({ entryId: first.id, text: "", translation: "" });
                      }}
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
                {detail.relationships.length === 0 ? (
                  <p className="card-sub">
                    No typed relationships yet. Enrichment can add them, or you can add them from the
                    Relationships screen.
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
              </div>
            </>
          )}
        </div>
      )}
    </motion.div>
  );
}
