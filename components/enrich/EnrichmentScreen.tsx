"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Card } from "../ui/Card";
import { Icon } from "../ui/Icon";
import { useLexiDatabase } from "../DatabaseProvider";
import { useLiveQuery } from "../useLiveQuery";
import { isEnrichable } from "@/application/enrichment";
import {
  applyEnrichment,
  buildEnrichmentPrompt,
  describeEnrichmentPreview,
  summarizeEnrichment,
  type EnrichmentApplied,
  type EnrichmentPreview,
} from "@/application/enrichment";
import { listCaptureItems } from "@/application/capture";
import {
  formatEnrichmentIssues,
  parseEnrichmentResponse,
  type EnrichmentResponse,
} from "@/domain/enrichment";

function extractJson(value: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(value);
  return (fenced?.[1] ?? value).trim();
}

export function EnrichmentScreen() {
  const { db, status, error } = useLexiDatabase();
  const promptAreaRef = useRef<HTMLTextAreaElement>(null);

  const [promptText, setPromptText] = useState<string | null>(null);
  const [promptMessage, setPromptMessage] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const [validated, setValidated] = useState<EnrichmentResponse | null>(null);
  const [preview, setPreview] = useState<EnrichmentPreview | null>(null);
  const [issues, setIssues] = useState<readonly string[]>([]);
  const [applied, setApplied] = useState<EnrichmentApplied | null>(null);
  const [applying, setApplying] = useState(false);
  const applyingRef = useRef(false);

  const { data: enrichable = [] } = useLiveQuery(
    async (database) => (await listCaptureItems(database, { includeArchived: true })).filter(isEnrichable),
    [],
  );

  async function copyPrompt() {
    if (!db || enrichable.length === 0) return;
    setApplied(null);
    setIssues([]);

    const result = await buildEnrichmentPrompt(
      db,
      enrichable.map((item) => item.id),
    );

    if (!result.ok) {
      setIssues(formatEnrichmentIssues(result.issues));
      return;
    }

    setPromptText(result.value.text);
    try {
      await navigator.clipboard.writeText(result.value.text);
      setPromptMessage(`Copied a prompt for ${result.value.itemCount} captures. Paste it into any AI tool.`);
    } catch {
      setPromptMessage("Your browser blocked the clipboard. Select the text below and copy it.");
      window.setTimeout(() => promptAreaRef.current?.select(), 0);
    }
  }

  function checkResponse() {
    setApplied(null);
    setValidated(null);
    setPreview(null);

    if (!pasted.trim()) {
      setIssues(["Paste the JSON the AI returned before checking it."]);
      return;
    }

    let raw: unknown;
    try {
      raw = JSON.parse(extractJson(pasted));
    } catch (parseError) {
      setIssues([
        `LEXI-JSON-001: that is not valid JSON. ${
          parseError instanceof Error ? parseError.message : ""
        }`.trim(),
      ]);
      return;
    }

    const known = new Set(enrichable.map((item) => item.id));
    const result = parseEnrichmentResponse(raw, known);

    if (!result.ok) {
      setIssues(formatEnrichmentIssues(result.issues));
      return;
    }

    setIssues([]);
    setValidated(result.value);
    setPreview(summarizeEnrichment(result.value, known));
  }

  async function apply() {
    // Applying twice would write every concept twice; a ref blocks the second click.
    if (!db || !validated || applyingRef.current) return;
    applyingRef.current = true;
    setApplying(true);
    setIssues([]);

    const result = await applyEnrichment(db, validated).finally(() => {
      applyingRef.current = false;
      setApplying(false);
    });
    if (!result.ok) {
      setIssues(formatEnrichmentIssues(result.issues));
      return;
    }

    setApplied(result.value);
    setValidated(null);
    setPreview(null);
    setPasted("");
    setPromptText(null);
    setPromptMessage(null);
  }

  const canCheck = pasted.trim().length > 0;

  return (
    <>
      <h1 className="page-title">Enrich</h1>
      <p className="card-sub">
        Turn captured words into full Chinese, Japanese and Korean entries without leaving your
        data in someone else&apos;s account.
      </p>

      {error && (
        <p className="rounded-[var(--radius-inner)] bg-[var(--color-icon-tile-warm)] p-[var(--space-3)] text-[length:var(--text-label)]">
          {error}
        </p>
      )}

      {applied && (
        <div
          role="status"
          className="card tint-cool flex flex-col gap-[var(--space-2)]"
        >
          <h2 className="card-title">Applied</h2>
          <p className="card-sub">
            {applied.concepts} concepts, {applied.entries} language entries, {applied.examples}{" "}
            examples, {applied.relationships} relationships. {applied.capturesConverted} captures
            became entries and left the inbox.
            {applied.listMemberships > 0 &&
              ` ${applied.listMemberships} ${applied.listMemberships === 1 ? "word joined" : "words joined"} the lists they were sent from.`}
          </p>
          <div className="flex flex-wrap gap-[var(--space-2)]">
            <Link href="/review" className="pill pill-action h-9">
              Start reviewing
              <Icon name="arrow-right" size={16} />
            </Link>
            <Link href="/inbox" className="pill h-9">
              Back to the inbox
            </Link>
          </div>
        </div>
      )}

      <Card title="1. Get a prompt" subtitle="This step never sends anything anywhere">
        <div className="flex flex-col gap-[var(--space-3)]">
          <p className="card-sub">
            {status === "opening" && enrichable.length === 0
              ? "Opening your local database"
              : enrichable.length === 0
                ? "Nothing to enrich yet. Capture some words in the inbox first."
                : `${enrichable.length} captures are waiting to be enriched.`}
          </p>

          <button
            type="button"
            onClick={copyPrompt}
            disabled={enrichable.length === 0}
            aria-disabled={enrichable.length === 0}
            className="pill pill-action h-9 self-start"
          >
            Copy the prompt
            <Icon name="arrow-right" size={16} />
          </button>

          {promptMessage && (
            <p role="status" className="card-sub">
              {promptMessage}
            </p>
          )}

          {promptText && (
            <details>
              <summary className="card-sub cursor-pointer">Show the prompt</summary>
              <label className="sr-only" htmlFor="prompt-output">
                Enrichment prompt
              </label>
              <textarea
                id="prompt-output"
                ref={promptAreaRef}
                readOnly
                value={promptText}
                rows={12}
                onFocus={(event) => event.currentTarget.select()}
                className="mt-[var(--space-2)] w-full rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)] font-mono text-[length:var(--text-caption)]"
              />
            </details>
          )}
        </div>
      </Card>

      <Card title="2. Paste the answer" subtitle="Validated here before anything is written">
        <div className="flex flex-col gap-[var(--space-3)]">
          <label className="sr-only" htmlFor="enrichment-input">
            Pasted enrichment JSON
          </label>
          <textarea
            id="enrichment-input"
            value={pasted}
            onChange={(event) => {
              setPasted(event.target.value);
              // A changed paste invalidates the preview that was checked earlier.
              setValidated(null);
              setPreview(null);
            }}
            rows={10}
            spellCheck={false}
            placeholder='{"format":"lexi-enrichment","schemaVersion":1,"results":[…]}'
            className="w-full rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)] font-mono text-[length:var(--text-caption)]"
          />

          <div className="flex flex-wrap gap-[var(--space-2)]">
            <button
              type="button"
              onClick={checkResponse}
              disabled={!canCheck}
              aria-disabled={!canCheck}
              className="pill pill-action h-9"
            >
              Check the response
              <Icon name="check" size={16} />
            </button>
            {pasted && (
              <button
                type="button"
                onClick={() => {
                  setPasted("");
                  setValidated(null);
                  setPreview(null);
                  setIssues([]);
                }}
                className="pill h-9"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </Card>

      {issues.length > 0 && (
        <Card title="Problems found" subtitle="Nothing was written">
          <ul role="alert" className="flex flex-col gap-[var(--space-1)]">
            {issues.map((line) => (
              <li key={line} className="text-danger text-[length:var(--text-caption)]">
                {line}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {preview && (
        <Card title="3. Review and apply" subtitle="This writes to your local database">
          <div className="flex flex-col gap-[var(--space-4)]">
            <ul className="flex flex-col gap-[var(--space-1)]">
              {describeEnrichmentPreview(preview).map((line) => (
                <li key={line} className="text-[length:var(--text-label)]">
                  {line}
                </li>
              ))}
            </ul>

            {preview.labels.length > 0 && (
              <div className="card-inset flex flex-col gap-[var(--space-2)]">
                <p className="card-sub">Concepts this will create or match</p>
                <p className="cjk-zh text-[length:var(--text-label)]">
                  {preview.labels.join(" · ")}
                </p>
              </div>
            )}

            {preview.uncertain.length > 0 && (
              <div className="card-inset flex flex-col gap-[var(--space-2)]">
                <p className="card-sub">The AI flagged these as uncertain</p>
                <ul className="flex flex-col gap-[var(--space-1)]">
                  {preview.uncertain.map((line) => (
                    <li key={line} className="text-[length:var(--text-caption)]">
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={() => void apply()}
              disabled={applying}
              className="pill pill-action h-9 self-start"
            >
              {applying ? "Applying" : "Apply to my vocabulary"}
              <Icon name="check" size={16} />
            </button>
          </div>
        </Card>
      )}
    </>
  );
}
