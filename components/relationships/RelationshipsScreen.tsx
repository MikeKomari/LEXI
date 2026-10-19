"use client";

import { useEffect, useState } from "react";
import { Card } from "../ui/Card";
import { Chip } from "../ui/Chip";
import { Icon } from "../ui/Icon";
import { IconButton } from "../ui/IconButton";
import { useLexiDatabase } from "../DatabaseProvider";
import { useLiveQuery } from "../useLiveQuery";
import type { LexiDatabase } from "@/application/repositories";
import {
  archiveRelationship,
  autoDetectRelationships,
  conceptOptions,
  createRelationship,
  listRelationships,
  relationshipCounts,
  relationshipTypeOptions,
  restoreRelationship,
  updateRelationship,
  type ConceptOption,
  type RelationshipRow,
} from "@/application/relationships";
import { relationshipDescription } from "@/domain/relationships";
import type { RelationshipType } from "@/domain/relationships";
import type { DomainIssue } from "@/domain/errors";

const TYPE_OPTIONS = relationshipTypeOptions();

function messagesOf(issues: readonly DomainIssue[]): string {
  return issues.map((entry) => entry.message).join(" ");
}

function optionLabel(option: ConceptOption): string {
  if (option.writtenForms.length === 0) return option.label;
  return `${option.writtenForms.join(" / ")} (${option.label})`;
}

/** The arrow tells you which way the link reads, so a directed type is not mistaken for a symmetric one. */
function Connector({ row }: { row: RelationshipRow }) {
  if (row.symmetry === "symmetric") {
    return (
      <span aria-label="links" className="text-[color:var(--color-ink-muted,currentColor)]">
        ↔
      </span>
    );
  }

  if (row.symmetry === "paired") {
    return (
      <span aria-label="pairs with" className="text-[color:var(--color-ink-muted,currentColor)]">
        ⇄
      </span>
    );
  }

  return <Icon name="arrow-right" size={16} />;
}

function RelationshipRowItem({
  row,
  db,
  onRemoved,
}: {
  row: RelationshipRow;
  db: LexiDatabase;
  onRemoved: (row: RelationshipRow) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(row.relationship.note);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const result = await updateRelationship(db, row.relationship.id, { note });
    setBusy(false);
    if (!result.ok) {
      setError(messagesOf(result.issues));
      return;
    }
    setEditing(false);
    setError("");
  };

  const remove = async () => {
    setBusy(true);
    await archiveRelationship(db, row.relationship.id);
    setBusy(false);
    onRemoved(row);
  };

  return (
    <div className="flex flex-col gap-[var(--space-2)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)] transition-colors">
      <div className="flex flex-wrap items-center gap-[var(--space-3)]">
        <div className="flex flex-wrap items-baseline gap-[var(--space-2)]">
          {row.sourceForms && row.sourceForms.length > 0 && (
            <span className="cjk text-[length:var(--text-course-title)] font-[number:var(--weight-medium)]">
              {row.sourceForms.join(" · ")}
            </span>
          )}
          <span className="text-[length:var(--text-label)] font-[number:var(--weight-medium)] text-[var(--color-ink-muted)]">
            {row.source?.label ?? "missing concept"}
          </span>
        </div>
        <Connector row={row} />
        <div className="flex flex-wrap items-baseline gap-[var(--space-2)]">
          {row.targetForms && row.targetForms.length > 0 && (
            <span className="cjk text-[length:var(--text-course-title)] font-[number:var(--weight-medium)]">
              {row.targetForms.join(" · ")}
            </span>
          )}
          <span className="text-[length:var(--text-label)] font-[number:var(--weight-medium)] text-[var(--color-ink-muted)]">
            {row.target?.label ?? "missing concept"}
          </span>
        </div>
        <Chip icon="relationships">{row.typeLabel}</Chip>
        {row.missingInverse && (
          <span className="text-[length:var(--text-caption)] text-danger">
            Its {row.missingInverse} counterpart is missing.
          </span>
        )}
        <span className="ml-auto flex items-center gap-[var(--space-1)]">
          <IconButton
            icon="edit"
            label={editing ? "Cancel editing the note" : "Edit the note"}
            iconSize={16}
            square
            onClick={() => {
              setNote(row.relationship.note);
              setError("");
              setEditing(!editing);
            }}
          />
          <IconButton
            icon="archive"
            label="Remove this relationship"
            iconSize={16}
            square
            onClick={() => void remove()}
          />
        </span>
      </div>

      {row.relationship.note && !editing && (
        <p className="card-sub">{row.relationship.note}</p>
      )}

      {editing && (
        <div className="flex flex-col gap-[var(--space-2)]">
          <label className="sr-only" htmlFor={`note-${row.relationship.id}`}>
            Note for this relationship
          </label>
          <input
            id={`note-${row.relationship.id}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Why are these two linked?"
            className="w-full rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)]"
          />
          <div className="flex items-center gap-[var(--space-2)]">
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy}
              className="pill pill-action text-[length:var(--text-caption)]"
            >
              Save note
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="pill pill-muted text-[length:var(--text-caption)]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="text-[length:var(--text-caption)] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function RelationshipsScreen() {
  const { db, status, error: dbError } = useLexiDatabase();

  const [typeFilter, setTypeFilter] = useState<RelationshipType | "all">("all");
  const [conceptFilter, setConceptFilter] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [removed, setRemoved] = useState<RelationshipRow | null>(null);

  const [sourceId, setSourceId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [newType, setNewType] = useState<RelationshipType>("synonym");
  const [newNote, setNewNote] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [autoDetecting, setAutoDetecting] = useState(false);
  const [autoDetectMsg, setAutoDetectMsg] = useState("");

  const handleAutoDetect = async () => {
    if (!db) return;
    setAutoDetecting(true);
    setAutoDetectMsg("");
    try {
      const res = await autoDetectRelationships(db);
      if (res.createdCount > 0) {
        setAutoDetectMsg(`Successfully auto-detected and linked ${res.createdCount} relationships!`);
      } else {
        setAutoDetectMsg("No new word relationships detected among current vocabulary.");
      }
    } catch {
      setAutoDetectMsg("Failed to auto-detect relationships.");
    } finally {
      setAutoDetecting(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 140);
    return () => clearTimeout(timer);
  }, [query]);

  const { data: rows = [], loading } = useLiveQuery(
    (database) => listRelationships(database, { type: typeFilter, conceptId: conceptFilter, query: debounced }),
    [typeFilter, conceptFilter, debounced],
  );
  const { data: counts } = useLiveQuery((database) => relationshipCounts(database), []);
  const { data: concepts = [] } = useLiveQuery((database) => conceptOptions(database), []);

  // Keep the pickers pointing at concepts that exist.
  useEffect(() => {
    if (concepts.length === 0) return;
    if (!concepts.some((option) => option.id === sourceId)) setSourceId(concepts[0]!.id);
    if (!concepts.some((option) => option.id === targetId)) {
      const fallback = concepts.find((option) => option.id !== sourceId) ?? concepts[0]!;
      setTargetId(fallback.id);
    }
  }, [concepts, sourceId, targetId]);

  const submit = async () => {
    if (!db) return;
    setSaving(true);
    const result = await createRelationship(db, {
      sourceConceptId: sourceId,
      targetConceptId: targetId,
      type: newType,
      note: newNote,
    });
    setSaving(false);

    if (!result.ok) {
      setFormError(messagesOf(result.issues));
      return;
    }

    setFormError("");
    setNewNote("");
  };

  const notEnoughConcepts = !loading && concepts.length < 2;

  return (
    <>
      <h1 className="page-title">Relationships</h1>
      <p className="card-sub">
        Typed links between concepts. Every link is stored separately from the concepts it joins.
      </p>

      {dbError && (
        <p className="rounded-[var(--radius-inner)] bg-[var(--color-icon-tile-warm)] p-[var(--space-3)] text-[length:var(--text-label)]">
          {dbError}
        </p>
      )}

      {counts && (
        <Card
          title="Your link graph"
          subtitle="Counts across everything stored locally"
          control={
            <button
              type="button"
              onClick={handleAutoDetect}
              disabled={autoDetecting || concepts.length < 2}
              className="pill pill-action h-8 text-[length:var(--text-caption)]"
            >
              <Icon name="relationships" size={16} />
              {autoDetecting ? "Detecting..." : "Auto-detect relationships"}
            </button>
          }
        >
          <div className="flex flex-wrap items-center gap-[var(--space-3)]">
            <span className="stat-value">{counts.total}</span>
            <span className="card-sub">relationships</span>
            {counts.byType.map((entry) => (
              <Chip key={entry.type} icon="relationships">
                {entry.label} {entry.count}
              </Chip>
            ))}
          </div>
          {autoDetectMsg && (
            <p className="rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-2)] text-[length:var(--text-caption)] text-[var(--color-ink)]">
              {autoDetectMsg}
            </p>
          )}
          {counts.missingInverse > 0 && (
            <p className="text-[length:var(--text-caption)] text-danger">
              {counts.missingInverse} paired relationships have no counterpart yet.
            </p>
          )}
        </Card>
      )}

      <Card
        title="Add a relationship"
        subtitle="Pick both concepts, choose how they relate, then describe why"
      >
        {loading ? (
          <p className="card-sub">Opening your local database</p>
        ) : notEnoughConcepts ? (
          <p className="card-sub">
            You need at least two concepts before a link can exist. Capture and enrich some words
            first.
          </p>
        ) : (
          <div className="flex flex-col gap-[var(--space-3)]">
            <div className="grid gap-[var(--space-3)] md:grid-cols-3">
              <div className="flex flex-col gap-[var(--space-1)]">
                <label className="card-sub" htmlFor="relationship-source">
                  From
                </label>
                <select
                  id="relationship-source"
                  value={sourceId}
                  onChange={(event) => setSourceId(event.target.value)}
                  className="rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)]"
                >
                  {concepts.map((option) => (
                    <option key={option.id} value={option.id}>
                      {optionLabel(option)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-[var(--space-1)]">
                <label className="card-sub" htmlFor="relationship-type">
                  How they relate
                </label>
                <select
                  id="relationship-type"
                  value={newType}
                  onChange={(event) => setNewType(event.target.value as RelationshipType)}
                  className="rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)]"
                >
                  {TYPE_OPTIONS.map((option) => (
                    <option key={option.type} value={option.type}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-[var(--space-1)]">
                <label className="card-sub" htmlFor="relationship-target">
                  To
                </label>
                <select
                  id="relationship-target"
                  value={targetId}
                  onChange={(event) => setTargetId(event.target.value)}
                  className="rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)]"
                >
                  {concepts.map((option) => (
                    <option key={option.id} value={option.id}>
                      {optionLabel(option)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <p className="card-sub">{relationshipDescription(newType)}</p>

            <div className="flex flex-col gap-[var(--space-1)]">
              <label className="card-sub" htmlFor="relationship-note">
                Note, optional
              </label>
              <input
                id="relationship-note"
                value={newNote}
                onChange={(event) => setNewNote(event.target.value)}
                placeholder="Why does this link matter?"
                className="w-full rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)]"
              />
            </div>

            {formError && (
              <p className="text-[length:var(--text-caption)] text-danger">
                {formError}
              </p>
            )}

            <div>
              <button
                type="button"
                onClick={() => void submit()}
                disabled={saving}
                className="pill pill-action"
              >
                <Icon name="plus" size={16} />
                Add the relationship
              </button>
            </div>
          </div>
        )}
      </Card>

      <Card
        title={rows.length === 1 ? "1 relationship" : `${rows.length} relationships`}
        subtitle="Filter by type, concept or text"
        control={
          <div className="flex flex-col gap-[var(--space-1)]">
            <label className="sr-only" htmlFor="relationship-search">
              Search relationships
            </label>
            <input
              id="relationship-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search text and labels"
              className="w-full rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)] md:w-[240px]"
            />
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-[var(--space-3)]">
          <div className="flex flex-col gap-[var(--space-1)]">
            <label className="sr-only" htmlFor="relationship-type-filter">
              Filter by type
            </label>
            <select
              id="relationship-type-filter"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as RelationshipType | "all")}
              className="rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)]"
            >
              <option value="all">Every type</option>
              {TYPE_OPTIONS.map((option) => (
                <option key={option.type} value={option.type}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-[var(--space-1)]">
            <label className="sr-only" htmlFor="relationship-concept-filter">
              Filter by concept
            </label>
            <select
              id="relationship-concept-filter"
              value={conceptFilter}
              onChange={(event) => setConceptFilter(event.target.value)}
              className="rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-label)]"
            >
              <option value="all">Every concept</option>
              {concepts.map((option) => (
                <option key={option.id} value={option.id}>
                  {optionLabel(option)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {removed && (
          <p role="status" className="card-sub flex items-center gap-[var(--space-2)]">
            Removed {removed.typeLabel.toLowerCase()} link.
            <button
              type="button"
              className="underline"
              onClick={() => {
                if (db) void restoreRelationship(db, removed.relationship.id);
                setRemoved(null);
              }}
            >
              Undo
            </button>
          </p>
        )}

        {loading && status === "opening" ? (
          <p className="card-sub">Opening your local database</p>
        ) : rows.length === 0 ? (
          <p className="card-sub">
            {counts && counts.total > 0
              ? "No relationships match these filters."
              : "No links yet. Add the first one above, or import some from an enrichment response."}
          </p>
        ) : (
          <div className="flex flex-col gap-[var(--space-3)]">
            {rows.map((row) => (
              <RelationshipRowItem
                key={row.relationship.id}
                row={row}
                db={db!}
                onRemoved={setRemoved}
              />
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
