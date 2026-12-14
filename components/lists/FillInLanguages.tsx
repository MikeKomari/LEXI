"use client";

import { useId, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import { useLiveQuery } from "../useLiveQuery";
import {
  applyEnrichment,
  buildFillInPrompt,
  wordsMissingLanguages,
  type EnrichmentApplied,
} from "@/application/enrichment";
import { listConceptIds } from "@/application/lists";
import type { LexiDatabase } from "@/application/repositories";
import {
  extractJsonText,
  formatEnrichmentIssues,
  parseEnrichmentResponse,
  type EnrichmentResponse,
} from "@/domain/enrichment";

/** Words per batch when not doing them all: about what one AI reply can hold (TSD D-035). */
export const FILL_IN_BATCH = 100;

type Scope = "batch" | "all";

/**
 * Adds Japanese and Korean to words a list already has (TSD D-040): copy a
 * prompt for the words still missing them, all at once or the next 100, run
 * it in any AI tool, paste the reply back. Your Chinese entries and their
 * review history are kept, and nothing already there is added twice.
 */
export function FillInLanguages({ db, listId }: { db: LexiDatabase; listId: string }) {
  const { data: missing = [] } = useLiveQuery(
    async (database) => wordsMissingLanguages(database, await listConceptIds(database, listId)),
    [listId],
  );
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope>("batch");
  const [prompt, setPrompt] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  // The words the copied prompt asked about; only replies for these are accepted.
  const [batchIds, setBatchIds] = useState<ReadonlySet<string>>(new Set());
  const [pasted, setPasted] = useState("");
  const [checked, setChecked] = useState<EnrichmentResponse | null>(null);
  const [issues, setIssues] = useState<readonly string[]>([]);
  const [applied, setApplied] = useState<EnrichmentApplied | null>(null);
  const applying = useRef(false);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const ids = useId();

  if (missing.length === 0 && !applied && !open) return null;

  const batchSize = scope === "all" ? missing.length : Math.min(FILL_IN_BATCH, missing.length);

  const copy = async () => {
    setApplied(null);
    setIssues([]);
    setChecked(null);
    const words = missing.slice(0, batchSize);
    const result = await buildFillInPrompt(db, words);
    if (!result.ok) {
      setIssues(formatEnrichmentIssues(result.issues));
      return;
    }
    setBatchIds(new Set(result.value.captureIds));
    setPrompt(result.value.text);
    try {
      await navigator.clipboard.writeText(result.value.text);
      setMessage(`Copied a prompt for ${result.value.itemCount} words. Paste it into any AI tool, then paste its reply below.`);
    } catch {
      setMessage("Your browser blocked the clipboard. Select the text below and copy it.");
      window.setTimeout(() => promptRef.current?.select(), 0);
    }
  };

  const check = () => {
    setApplied(null);
    setChecked(null);
    let raw: unknown;
    try {
      raw = JSON.parse(extractJsonText(pasted));
    } catch (cause) {
      setIssues([`That is not valid JSON. ${cause instanceof Error ? cause.message : ""}`.trim()]);
      return;
    }
    const result = parseEnrichmentResponse(raw, batchIds);
    if (!result.ok) {
      setIssues(formatEnrichmentIssues(result.issues));
      return;
    }
    setIssues([]);
    setChecked(result.value);
  };

  const apply = async () => {
    if (!checked || applying.current) return;
    applying.current = true;
    try {
      const result = await applyEnrichment(db, checked);
      if (!result.ok) {
        setIssues(formatEnrichmentIssues(result.issues));
        return;
      }
      setApplied(result.value);
      setChecked(null);
      setPasted("");
      setPrompt(null);
      setMessage("");
      setBatchIds(new Set());
    } finally {
      applying.current = false;
    }
  };

  const added = checked
    ? checked.results.reduce(
        (sum, result) => sum + result.entries.filter((entry) => entry.language === "ja" || entry.language === "ko").length,
        0,
      )
    : 0;

  return (
    <section aria-labelledby={`${ids}-title`} className="flex flex-col gap-[var(--space-2)]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="pill pill-muted h-8 self-start text-[length:var(--text-caption)]"
      >
        <Icon name={open ? "chevron-up" : "chevron-down"} size={16} />
        <span id={`${ids}-title`}>
          Add Japanese &amp; Korean{missing.length > 0 ? ` (${missing.length} ${missing.length === 1 ? "word" : "words"} missing)` : ""}
        </span>
      </button>

      {open && (
        <div className="flex flex-col gap-[var(--space-3)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)]">
          {missing.length === 0 ? (
            <p className="card-sub">Every word in this list has Japanese and Korean.</p>
          ) : (
            <>
              <p className="card-sub">
                {missing.length} {missing.length === 1 ? "word in this list has" : "words in this list have"} no Japanese or
                no Korean yet. Your Chinese entries and progress are kept, and nothing already there is added twice.
              </p>
              {missing.length > FILL_IN_BATCH && (
                <fieldset className="flex flex-wrap gap-[var(--space-3)]">
                  <legend className="sr-only">How many words to send</legend>
                  <label className="flex items-center gap-[var(--space-2)] text-[length:var(--text-label)]">
                    <input type="radio" name={`${ids}-scope`} checked={scope === "batch"} onChange={() => setScope("batch")} />
                    Next {FILL_IN_BATCH}
                  </label>
                  <label className="flex items-center gap-[var(--space-2)] text-[length:var(--text-label)]">
                    <input type="radio" name={`${ids}-scope`} checked={scope === "all"} onChange={() => setScope("all")} />
                    All {missing.length}
                  </label>
                </fieldset>
              )}
              {scope === "all" && missing.length > FILL_IN_BATCH && (
                <p className="card-sub">
                  A long reply can be cut off by the AI tool. If that happens, the check below rejects it and nothing changes;
                  switch to {FILL_IN_BATCH} at a time.
                </p>
              )}
              <button type="button" onClick={() => void copy()} className="pill pill-action h-8 self-start">
                <Icon name="enrich" size={16} />
                Copy the prompt for {batchSize} {batchSize === 1 ? "word" : "words"}
              </button>
            </>
          )}

          {message && <p className="card-sub">{message}</p>}
          {prompt && (
            <textarea
              ref={promptRef}
              readOnly
              aria-label="Prompt for the AI tool"
              value={prompt}
              rows={4}
              className="w-full rounded-[var(--radius-inner)] bg-[var(--color-surface)] p-[var(--space-3)] text-[length:var(--text-caption)]"
            />
          )}

          {prompt && (
            <>
              <label className="card-sub" htmlFor={`${ids}-reply`}>
                The AI&apos;s reply
              </label>
              <textarea
                id={`${ids}-reply`}
                value={pasted}
                onChange={(event) => {
                  setPasted(event.target.value);
                  setChecked(null);
                }}
                rows={5}
                placeholder='{"format": "lexi-enrichment", ...}'
                className="w-full rounded-[var(--radius-inner)] bg-[var(--color-surface)] p-[var(--space-3)] text-[length:var(--text-caption)]"
              />
              <div className="flex flex-wrap gap-[var(--space-2)]">
                <button type="button" disabled={!pasted.trim()} onClick={check} className="pill pill-muted h-8 disabled:opacity-50">
                  Check
                </button>
                {checked && (
                  <button type="button" onClick={() => void apply()} className="pill pill-action h-8">
                    Add {added} Japanese and Korean {added === 1 ? "entry" : "entries"}
                  </button>
                )}
              </div>
              {checked && (
                <p className="card-sub">
                  {checked.results.length} of {batchIds.size} words answered. Checked and ready; nothing has changed yet.
                </p>
              )}
            </>
          )}

          {issues.length > 0 && (
            <ul role="alert" className="flex flex-col gap-[var(--space-1)] text-[length:var(--text-caption)] text-danger">
              {issues.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}

          {applied && (
            <p role="status" className="card-sub">
              Filled in {applied.wordsCompleted} {applied.wordsCompleted === 1 ? "word" : "words"}: {applied.entries} new
              entries, {applied.examples} examples, {applied.relationships} links.
              {applied.examplesSkipped + applied.linksSkipped > 0
                ? ` Skipped ${applied.examplesSkipped} examples and ${applied.linksSkipped} links already there.`
                : ""}
              {missing.length > 0 ? ` ${missing.length} still to go.` : " This list is complete."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
