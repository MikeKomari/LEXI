---
title: LEXI Agent Instructions
doc_type: project-guidance
owner: project-maintainer
status: draft
version: 1.0
last_reviewed: 2026-10-11
review_due: 2026-11-11
systems:
  - Next.js
  - TypeScript
  - Tailwind CSS
  - IndexedDB
---

# LEXI Agent Instructions

## Purpose

LEXI is a local-first multilingual vocabulary workspace. It is designed for personal use first, while keeping its data model and boundaries suitable for a future public product. The technical specification in [TSD.md](TSD.md) is the architectural source of truth, and [BACKLOG.md](BACKLOG.md) is the ordered delivery plan.

## Approved Product Decisions

- Use Next.js, TypeScript, and Tailwind CSS.
- Keep the UI library flexible. Choose one later only after checking project conventions and accessibility needs; do not introduce a UI framework by assumption.
- Store live application data in browser IndexedDB.
- Support JSON backup and restore as a first-class portability feature.
- Do not add an AI API or a third-party authentication service. Optional username/password accounts on the owner's self-hosted Postgres are approved (TSD D-031); signed out, the app must keep working from IndexedDB alone.
- Use a Chinese-first capture inbox. Enrichment is a batch workflow: export a prompt, run it in an external AI tool if desired, then paste and validate the returned JSON.
- Support multiple examples for each language entry across Chinese, Japanese, and Korean.
- Track mastery and spaced repetition independently for every language entry. A strong Chinese result must not mark the Japanese or Korean entry mastered.
- Model word relationships as typed, first-class data. Lists and tables stay the primary way to browse. A per-word radial graph in the word detail panel is approved (TSD D-022); a whole-network graph is still deferred.
- Use HSK 3.0 (nine levels, GF 0025-2021) as the reference standard for Chinese levels; HSK 2.0 is not supported. Name lists `HSK 3.0 Level N` and tags `hsk3-N`, holding the words new at that level (TSD D-036). LEXI is personal, so word-list licensing is not a constraint until a public release. LEXI ships the HSK 3.0 levels as bundled word packs (TSD D-037); rebuild them with `scripts/build-hsk-packs.mjs`, never fetch word data at runtime.
- Show pinyin for Chinese example sentences and linked words. Use the pinyin enrichment supplied; where there is none, LEXI generates it offline with the bundled `pinyin-pro` library (TSD D-039). This is pronunciation only, not the deferred dictionary lookup.
- Treat the existing 17-column CSV as a migration source. Preserve unknown legacy values instead of silently discarding them.
- Keep the architecture personal-first and public-ready: domain logic must not depend on a particular user interface, while privacy and sharing boundaries remain explicit.

## Explicitly Deferred

Do not implement these in the MVP unless a new decision is recorded in the TSD and backlog:

- Standalone kanji explorer, character detail pages, decomposition views, or shared-character explorer.
- Built-in AI chat tutor or direct model integration.
- Automatic dictionary lookup as a core workflow.
- Social features, leaderboards, gamification, handwriting recognition, stroke-order animation, or full grammar courses.

## Working Rules

1. Inspect the current directory and relevant documentation before changing files. Preserve unrelated work and avoid broad rewrites.
2. Keep the three planning documents synchronized when a product or architecture decision changes.
3. Do not start application coding, scaffolding, dependency installation, or infrastructure work while the task is still limited to planning documents.
4. Keep domain concepts and persistence rules explicit. Prefer stable identifiers, versioned import/export formats, and migrations that can be tested deterministically.
5. Keep language-specific review state separate from shared lexical relationships and shared concept metadata.
6. Treat pasted enrichment JSON as untrusted input. Validate its version, shape, supported languages, relationship types, and references before it changes IndexedDB.
7. Make destructive operations recoverable where practical. Prefer archive/soft-delete semantics and require confirmation for bulk replacement or restore operations.
8. Do not add network calls to the MVP data path. External AI use must remain an explicit copy/paste boundary controlled by the user.
9. Use accessible, keyboard-friendly list, card, form, and review interactions. Do not make a graph the primary navigation model.
10. When a requirement is ambiguous, record the smallest reversible decision in the backlog and keep implementation details out of the product contract until validated.

## Expected MVP Boundaries

The MVP is complete when a user can import the legacy CSV, capture Chinese items, enrich a batch through the copy/paste JSON workflow, review and edit multilingual entries, browse typed relationships in lists or cards, review each language independently, and export/import a complete JSON backup without a server.

## Verification Expectations

- Test domain behavior independently from browser components.
- Test IndexedDB persistence and restore using isolated databases.
- Test CSV migration with representative 17-column fixtures, including unknown columns and malformed rows.
- Test enrichment validation with valid, invalid, duplicate, partial, and version-mismatched JSON.
- Test scheduler behavior for each language independently, including first review, success, lapse, and restore scenarios.
- Confirm that backup/restore preserves stable identifiers, relationships, examples, and per-language review state.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
