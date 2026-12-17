---
title: LEXI MVP Backlog
doc_type: product-backlog
owner: project-maintainer
status: draft
version: 1.4
last_reviewed: 2026-10-12
review_due: 2026-11-11
systems:
  - Next.js
  - TypeScript
  - Tailwind CSS
  - IndexedDB
---

# LEXI MVP Backlog

## Backlog Intent

This backlog turns the approved LEXI direction into an implementation sequence. It is intentionally limited to the local-first vocabulary workflow: import the existing 17-column CSV, capture Chinese items, enrich batches through an external prompt and pasted JSON, maintain multilingual cards and typed relationships, review each language independently, and preserve everything through JSON backup/restore.

Implementation is authorized as of version 1.1 ([TSD.md](TSD.md) §11, D-001); the planning-only gate no longer applies. The ordering below still holds, and Phase 7 is a prerequisite for any user-facing screen rather than a final phase. Items are ordered to reduce irreversible decisions: establish the domain contract first, then persistence and migration, then capture/enrichment, browsing, review, and finally hardening.

## Delivery Principles

- Build the smallest useful local workflow before adding public or social capabilities.
- Keep domain rules independent from Next.js pages and UI components.
- Treat IndexedDB as live storage and JSON as the portable source for recovery.
- Preserve unknown CSV data and never silently discard enrichment input.
- Keep Chinese-first capture fast while making Chinese, Japanese, and Korean entries equally real in the domain model.
- Keep review state per language entry, not per shared concept.
- Use list/table UI first; graph work is not a prerequisite for relationship value. A per-word graph lives in the detail panel (TSD D-022).
- Choose a UI library only after project conventions and accessibility needs are inspected.

## Definition of Done

An item is done when its acceptance criteria are met, relevant tests or manual checks are recorded, its data behavior is reflected in [TSD.md](TSD.md), and it does not violate the rules in [AGENTS.md](AGENTS.md). MVP is done when a user can complete the end-to-end local workflow and restore a complete backup without a backend or AI API.

## Progress

| Item | Status | Evidence |
|------|--------|----------|
| LEXI-001 — Confirm the real 17-column CSV shape | Done | `tests/fixtures/legacy-csv/vocab-review.csv` + `SHAPE.md`; TSD.md §4.3.2 |
| LEXI-002 — Define versioned domain schemas | Done | `domain/entities.ts`, `domain/backup.ts`; `tests/unit/domain/entities.test.ts`, `tests/unit/domain/backup.test.ts` |
| LEXI-003 — Define the relationship type registry | Done | `domain/relationships.ts`; `tests/unit/domain/relationships.test.ts` |
| LEXI-004 — Define language-isolated review state | Done | `domain/review.ts`; `tests/unit/domain/review.test.ts` |
| LEXI-005 — Create the IndexedDB repository boundary | Done | `application/repositories.ts`, `infrastructure/indexeddb/`; `tests/unit/infrastructure/database.test.ts` |
| LEXI-012 — Implement Chinese-first capture inbox | Done | `application/capture.ts`, `components/inbox/`; `tests/unit/application/capture.test.ts`, `tests/unit/components/inbox.test.tsx`. Capture, edit, archive, restore, filter and batch selection all persist. Doubles are skipped with a reason, words already enriched sit under Added, and a Select all checkbox selects every word that can still be enriched (TSD D-026). |
| LEXI-013 — Generate a versioned batch enrichment prompt | Done | `domain/enrichment.ts` (`buildPromptText`), `application/enrichment.ts` (`buildEnrichmentPrompt`). Plain prose, not JSON (TSD.md D-016): stable capture ids, all three languages, per-language pronunciation rules, examples, relationship guidance, and explicit uncertainty handling. |
| LEXI-014 — Validate pasted enrichment JSON | Done | `domain/enrichment.ts` (`parseEnrichmentResponse`). Rejects malformed JSON, wrong format, unsupported versions, duplicate and unknown capture ids, invalid languages, unknown relationship types, and examples with no host entry. |
| LEXI-015 — Preview and apply enrichment transactionally | Done | `application/enrichment.ts` (`summarizeEnrichment`, `applyEnrichment`), `components/enrich/`, `/enrich`; `tests/unit/application/enrichment.test.ts`, `tests/unit/components/enrich.test.tsx`. Preview before write; one transaction; a single broken result writes nothing. |
| LEXI-016 — Build multilingual concept and entry editing | Done | `components/vocabulary/ConceptCard.tsx`, `updateConcept`, `updateEntry`; `tests/unit/application/vocabulary.test.ts`. Shared label and tags edit separately from each language entry, which carries its own written form, reading and meaning. |
| LEXI-017 — Add multiple examples per language | Partial | `addExample` and `removeExample` with per-entry ordering and archive/restore, listed in `ConceptCard`. Missing: manual reordering, and round-tripping through JSON backup, which needs LEXI-006. |
| LEXI-018 — Add typed relationship editing | Done | `/relationships` over `application/relationships.ts`. Browse and filter by type, concept or text; add by hand with the registry's symmetry, direction and self-link rules enforced by `validateRelationship`; a paired type writes both sides in one transaction and archives both together; editing the note or the type resyncs the pair. `tests/unit/application/relationships.test.ts` (22) and `tests/unit/components/relationships.test.tsx` (9). |
| LEXI-019 — Add list and card browsing | Partial | `/vocabulary` is a compact table (zh/ja/ko forms, meaning, review status, due dot) with a detail side panel, filters by language, tag and text, and grouping by tag, review status or shared character (`groupVocabulary`); tested with 1000 words. Typed relationships browse and filter on `/relationships`. Missing: archive-state and due-status filters. |
| LEXI-034 — Per-word link graph | Done | `components/vocabulary/ConceptGraph.tsx` in the word panel (TSD D-022); `tests/unit/components/vocabulary.test.tsx`. |
| LEXI-035 — Welcome, local profile and guide | Done | `lib/profile.ts` (localStorage only, TSD D-024), `components/profile/ProfileDialog.tsx`, `/guide` (`components/guide/GuideScreen.tsx`); `tests/unit/domain/profile.test.ts`, `tests/unit/components/profile.test.tsx`, `tests/unit/components/guide.test.tsx`. |
| LEXI-036 — LEXI's own visual identity | Done | TSD D-025, [DESIGN.md](DESIGN.md). Re-picked palette with a plum `--color-action`, Bricolage Grotesque display face, three-stroke logo, due count on the Review tab in place of the bell. Layout unchanged; 302 tests and the production build pass. |
| LEXI-037 — Backup reminder | Done | `lib/last-backup.ts` (TSD D-027), `components/dashboard/BackupReminderCard.tsx`, last-download line on `/transfer`; `tests/unit/domain/last-backup.test.ts`, `tests/unit/components/backup-reminder.test.tsx`. |
| LEXI-038 — Bulk edits in Vocabulary | Done | `application/bulk.ts` (TSD D-028), `components/vocabulary/BulkBar.tsx`, Select mode in `VocabularyScreen`; `tests/unit/application/bulk.test.ts`, bulk cases in `tests/unit/components/vocabulary.test.tsx`. |
| LEXI-039 — Merge duplicate words | Done | `domain/duplicates.ts`, `application/merge.ts` (TSD D-029), Possible duplicates view and the panel's Same word as section; `tests/unit/domain/duplicates.test.ts`, `tests/unit/application/merge.test.ts`, merge case in `tests/unit/components/vocabulary.test.tsx`. |
| LEXI-040 — Accounts | Done | Register, log in and log out (TSD D-031): `domain/account.ts`, `server/` (scrypt passwords, hashed session tokens, Postgres store), `app/api/auth/*`, `components/account/`; tables in `server/migrations/001_accounts.sql`. `tests/unit/domain/account.test.ts`, `tests/unit/server/*`, `tests/unit/components/account.test.tsx`. Not yet: rate limiting, password reset. |
| LEXI-041 — Sync across devices | Done | Snapshot sync with revision checks (TSD D-032): `application/sync.ts`, `server/sync-handlers.ts`, `app/api/sync/route.ts`, `lib/sync-mark.ts`, sync status in the account dialog; table in `server/migrations/002_snapshots.sql`. `tests/unit/application/sync.test.ts`, `tests/unit/server/sync-handlers.test.ts`, `tests/unit/components/account.test.tsx`. Known limit: removals that are not archives can return when two devices both changed before syncing. |
| LEXI-042 — Paste a word list into a list; review by tag | Done | `domain/pasted-words.ts`, `matchPastedWords` and `removeManyFromList` in `application/lists.ts`, Paste a word list on the Lists screen, tag choices in the Review picker via `conceptIdsWithTag` (TSD D-034); `tests/unit/domain/pasted-words.test.ts`, paste and tag cases in `tests/unit/application/lists.test.ts` and `tests/unit/components/lists.test.tsx`. |
| LEXI-043 — Send missing words to the Inbox; HSK 3.0 standard | Done | `sendMissingToInbox` in `application/lists.ts`, optional `CaptureItem.listIds`, list joins in `applyEnrichment`, Send to the Inbox on the Lists paste box, list chips and Select the first 100 in the Inbox, and a one-step Import a word list panel at the top of the Inbox (`importWordList`, one transaction: make or pick the list, add known words, send the rest) (TSD D-035); HSK 3.0 recorded as the standard (D-036, AGENTS.md); `tests/unit/application/list-inbox.test.ts`, cases in `tests/unit/components/lists.test.tsx` and `inbox.test.tsx`. Next, if used: built-in HSK 3.0 packs. |
| LEXI-044 — Bundled HSK 3.0 word packs | Done | `public/packs/hsk3/` built by `scripts/build-hsk-packs.mjs`; `domain/word-pack.ts`, `application/word-packs.ts` (install and undo in one transaction), `components/packs/WordPackPicker.tsx`, folded away by default behind `WordPackDisclosure` in Inbox → Import words and on Lists; due versus new counts (`isDueReview`, `isNewCard`, `newCardsLeftToday`); shared read cache `infrastructure/indexeddb/read-cache.ts` (TSD D-037); tests in `tests/unit/domain/word-pack.test.ts`, `tests/unit/application/word-packs.test.ts`, `tests/unit/infrastructure/read-cache.test.ts`, `tests/unit/components/lists.test.tsx`. Next: enrich existing words with Japanese and Korean. |
| LEXI-045 — Ask the browser to keep LEXI's data | Done | `lib/persistent-storage.ts`, called from `components/DatabaseProvider.tsx` once the database opens (TSD D-038); tests in `tests/unit/lib/persistent-storage.test.ts` |
| LEXI-046 — Pinyin for example sentences and linked words | Done | Example `reading` (`domain/entities.ts`), asked for in the enrichment prompt; `components/Pinyin.tsx` and `lib/generated-pinyin.ts` show it or generate it (TSD D-039); tests in `tests/unit/lib/generated-pinyin.test.ts`, `tests/unit/application/enrichment.test.ts` and `tests/unit/components/review.test.tsx` |
| LEXI-047 — Add Japanese & Korean to existing words | Done | `wordsMissingLanguages`, `buildFillInPrompt` and existing-word results in `applyEnrichment` (`application/enrichment.ts`); duplicate examples and links skipped for every enrichment; `components/lists/FillInLanguages.tsx` on each list, next 100 or all (TSD D-040); `tests/unit/application/fill-in.test.ts`, cases in `tests/unit/components/lists.test.tsx`. |
| LEXI-048 — Phone review, catch-up, recall rate, offline start | Done | Focus layout and sticky ratings in `components/review/FlashcardReview.tsx`, capture button hidden on Review (`components/shell/AppShell.tsx`); `isCatchingUp`, `newCardsAllowed`, `recallRate` in `domain/review.ts`, `recentRecallRate` in `application/review.ts`, `components/dashboard/RecallCard.tsx`; `public/sw.js` registered by `components/ServiceWorker.tsx`, no-cache header in `next.config.ts` (TSD D-041). Tests in `tests/unit/domain/catch-up-recall.test.ts`, `tests/unit/components/review.test.tsx`, `tests/unit/components/recall-card.test.tsx`; offline start and post-deploy refresh checked in a production build with Playwright. |
| LEXI-049 — Mix own and pack words; learn more today | Done | `interleaveNewCards` in `application/review.ts`, `isPackWord` in `domain/word-pack.ts`, "Learn 10 new words" in `components/review/FlashcardReview.tsx` (TSD D-042). Tests in `tests/unit/application/review-new-card-mix.test.ts`. |
| LEXI-028 — Implement the design token layer | Done | `tokens.css`, `app/globals.css` |
| LEXI-029 — Build the application shell | Done | `components/shell/` |
| LEXI-030 — Build the design component set | Done | `components/ui/`, `components/dashboard/` |
| LEXI-031 — Compose the LEXI surface screens | Partial | All five screens exist. The Dashboard reads local data (`application/dashboard.ts`, `reviewActivity`) instead of placeholders; its list card shows next steps until LEXI-020 lands. Lists and Import · Export stay in the rail as unbuilt placeholders. |
| LEXI-032 — Review log for activity history | Done | `reviewLog` store (TSD D-017), written by `recordReviewRating`; `tests/unit/application/review-session.test.ts`. Not yet in the backup envelope (LEXI-006). |
| LEXI-033 — Automatic word links | Partial | Derived shared-character links on concept cards (TSD D-018, `domain/characters.ts`); link placeholders adopted by later enrichments (D-019); prompt lists stored words (D-020). Next: show links on the back of review cards. |
| LEXI-009 to LEXI-011 — CSV migration | Not started | Unblocked by LEXI-001; mapping decisions still open |
| LEXI-021 — Deterministic scheduler policy | Done | `scheduleReview` and `SCHEDULER_POLICY` in `domain/review.ts`, recorded in TSD section 4.5 (D-033); rule fixtures in `tests/unit/domain/scheduler-policy.test.ts`. The queue holds due cards only, reviews before new cards, Chinese first on ties, with a daily new-card limit. |

## Ordered Work

### Phase 0 — Domain and Fixtures

#### LEXI-001 — Confirm the real 17-column CSV shape

- **Priority:** Must
- **Depends on:** None
- **Acceptance criteria:** The actual CSV headers, encoding, delimiter, row count, and representative edge cases are documented in a migration fixture; no automatic mapping is finalized from assumption alone.

#### LEXI-002 — Define versioned domain schemas

- **Priority:** Must
- **Depends on:** LEXI-001
- **Acceptance criteria:** Schemas exist for concepts, language entries, examples, typed relationships, lists, capture items, review states, legacy fields, and JSON backup envelopes; each has stable identifiers and timestamps.

#### LEXI-003 — Define the relationship type registry

- **Priority:** Must
- **Depends on:** LEXI-002
- **Acceptance criteria:** The initial registry documents supported types, symmetry/direction rules, display labels, and validation behavior for word families and related words.

#### LEXI-004 — Define language-isolated review state

- **Priority:** Must
- **Depends on:** LEXI-002
- **Acceptance criteria:** A concept with Chinese, Japanese, and Korean entries can hold three independent review states; domain fixtures prove that one rating changes only one language.

### Phase 1 — Local Persistence and Portability

#### LEXI-005 — Create the IndexedDB repository boundary

- **Priority:** Must
- **Depends on:** LEXI-002
- **Acceptance criteria:** Domain code depends on repository interfaces; the IndexedDB adapter supports transactions, stable keys, archive flags, timestamps, and isolated test databases.

#### LEXI-006 — Implement versioned JSON export

- **Priority:** Must
- **Depends on:** LEXI-005
- **Acceptance criteria:** Export includes all persisted entities, legacy fields, schema metadata, and every language-specific review state; exported JSON is deterministic enough for fixture comparison.

#### LEXI-007 — Implement staged JSON restore

- **Priority:** Must
- **Depends on:** LEXI-006
- **Acceptance criteria:** Restore validates before commit, reports collisions and changes, supports an explicit confirmation step, and rolls back the entire transaction on failure.

#### LEXI-008 — Add backup and restore recovery checks

- **Priority:** Should
- **Depends on:** LEXI-007
- **Acceptance criteria:** A populated fixture can be exported, restored into an isolated database, and compared for equivalent concepts, examples, relationships, lists, captures, legacy fields, and review states.

### Phase 2 — CSV Migration

> **Unblocked.** LEXI-001 is complete and the fixture is in `tests/fixtures/legacy-csv/`. LEXI-009 still must not finalise field mappings until the open questions in `SHAPE.md` are answered (TSD.md D-010).

#### LEXI-009 — Build reviewable CSV mapping

- **Priority:** Must
- **Depends on:** LEXI-001, LEXI-002, LEXI-005
- **Acceptance criteria:** The importer displays detected headers and row counts, proposes mappings, allows correction, and keeps unresolved values in `LegacyFieldSet`.

#### LEXI-010 — Add staged migration report and commit

- **Priority:** Must
- **Depends on:** LEXI-009
- **Acceptance criteria:** The user sees imported, skipped, repaired, unresolved, and duplicate counts; data is not committed until the report is reviewed; failed commits leave the prior database unchanged.

#### LEXI-011 — Add migration fixtures for difficult rows

- **Priority:** Should
- **Depends on:** LEXI-009
- **Acceptance criteria:** Fixtures cover blank fields, duplicate records, unknown languages, embedded delimiters, encoding issues, multiple examples, and unmapped columns.

### Phase 3 — Capture and Enrichment

#### LEXI-012 — Implement Chinese-first capture inbox

- **Priority:** Must
- **Depends on:** LEXI-005
- **Acceptance criteria:** A user can capture Chinese text with notes and tags, edit it, archive it, filter it, and select a batch without completing a multilingual card.

#### LEXI-013 — Generate a versioned batch enrichment prompt

- **Priority:** Must
- **Depends on:** LEXI-002, LEXI-012
- **Acceptance criteria:** The prompt includes stable capture IDs, requested Chinese/Japanese/Korean fields, multiple-example guidance, relationship guidance, schema version, and explicit uncertainty handling.

#### LEXI-014 — Validate pasted enrichment JSON

- **Priority:** Must
- **Depends on:** LEXI-002, LEXI-013
- **Acceptance criteria:** The validator rejects malformed JSON, unsupported versions, duplicate IDs, invalid languages, unknown references, and shape errors with row/field-level messages.

#### LEXI-015 — Preview and apply enrichment transactionally

- **Priority:** Must
- **Depends on:** LEXI-014, LEXI-005
- **Acceptance criteria:** The user can review proposed additions/updates, accept valid changes, preserve unresolved items in the inbox, and recover from a failed transaction without partial application.

### Phase 4 — Vocabulary, Examples, and Relationships

#### LEXI-016 — Build multilingual concept and entry editing

- **Priority:** Must
- **Depends on:** LEXI-002, LEXI-005
- **Acceptance criteria:** The user can edit shared concept fields and separately edit Chinese, Japanese, and Korean fields with clear language labels.

#### LEXI-017 — Add multiple examples per language

- **Priority:** Must
- **Depends on:** LEXI-016
- **Acceptance criteria:** Each language entry supports multiple ordered examples with optional translations/notes, archive/restore, and persistence through JSON backup.

#### LEXI-018 — Add typed relationship editing

- **Priority:** Must
- **Depends on:** LEXI-003, LEXI-016
- **Acceptance criteria:** The user can add, edit, remove, and browse typed relationships; symmetry and direction rules are enforced; broken references cannot be committed.

#### LEXI-019 — Add list and card browsing

- **Priority:** Must
- **Depends on:** LEXI-016, LEXI-018
- **Acceptance criteria:** Vocabulary, concepts, and relationships are usable in list/card views with filtering by language, tag, relationship type, archive state, and due status; no graph is required.

#### LEXI-020 — Add user-curated lists

- **Priority:** Should
- **Depends on:** LEXI-019
- **Acceptance criteria:** The user can create lists, add concepts or entries, reorder membership, and preserve list membership in JSON backup/restore.

### Phase 5 — Independent Review

#### LEXI-021 — Implement deterministic scheduler policy

- **Priority:** Must
- **Depends on:** LEXI-004, LEXI-005
- **Acceptance criteria:** `again`, `hard`, `good`, and `easy` produce documented deterministic state transitions; lapses, intervals, due timestamps, and repetitions are stored per language entry.

#### LEXI-022 — Build due-review queue

- **Priority:** Must
- **Depends on:** LEXI-021, LEXI-019
- **Acceptance criteria:** The queue shows due/new entries for a selected language, supports examples and relationship context, records ratings, and never mutates another language's state.

#### LEXI-023 — Add review recovery and history safeguards

- **Priority:** Should
- **Depends on:** LEXI-021
- **Acceptance criteria:** A failed review write leaves the prior state intact; review metadata survives reload and backup/restore; changing scheduler constants does not rewrite prior events.

### Phase 6 — Usability, Privacy, and Release Readiness

#### LEXI-024 — Add offline workflow verification

- **Priority:** Must
- **Depends on:** LEXI-012, LEXI-015, LEXI-019, LEXI-022
- **Acceptance criteria:** Capture, edit, browse, relationship, review, export, and restore workflows pass with network access disabled after the app is loaded.

#### LEXI-025 — Add accessibility and CJK typography pass

- **Priority:** Must
- **Depends on:** LEXI-019, LEXI-022
- **Acceptance criteria:** Core workflows support keyboard navigation, visible focus, semantic labels, readable Chinese/Japanese/Korean text, and accessible error feedback.

#### LEXI-026 — Add privacy boundary copy and safe file handling

- **Priority:** Must
- **Depends on:** LEXI-013, LEXI-015, LEXI-006
- **Acceptance criteria:** The UI clearly distinguishes local data from data copied to external AI tools; no silent network call exists; backup files are described as sensitive user data.

#### LEXI-027 — End-to-end MVP acceptance run

- **Priority:** Must
- **Depends on:** LEXI-008, LEXI-010, LEXI-015, LEXI-020, LEXI-022, LEXI-024, LEXI-025, LEXI-026
- **Acceptance criteria:** A tester completes CSV import, Chinese capture, batch enrichment, multilingual editing, multiple examples, typed relationships, independent review in at least two languages, JSON round trip, and offline verification.

### Phase 7 — Interface Foundation

The visual language is fixed by [DESIGN.md](DESIGN.md) and `tokens.css`. These items are a prerequisite for any user-facing screen, but they do not replace the domain-first order: the shell and component set can be built in parallel with Phase 1–3 because they depend on neither.

#### LEXI-028 — Implement the design token layer

- **Priority:** Must
- **Depends on:** None
- **Acceptance criteria:** `tokens.css` is the single source of color, type, spacing, radius, shadow, and duration values; no component contains a hardcoded hex value, font-size in px, or raw millisecond duration; both light and `[data-theme="dark"]` render from the same token names.

#### LEXI-029 — Build the application shell

- **Priority:** Must
- **Depends on:** LEXI-028
- **Acceptance criteria:** Rounded application window on the gradient backdrop, pill navigation, left icon rail with the theme toggle, and the mobile restack behave per DESIGN.md §3 and §10.1. The pill navigation carries Dashboard, Inbox, Vocabulary and Review; Relationships is reached from the rail. Every control is keyboard reachable with visible focus.

#### LEXI-030 — Build the design component set

- **Priority:** Must
- **Depends on:** LEXI-029
- **Acceptance criteria:** Card, pill navigation, period toggle, icon button, course-style card, progress bar row, ranked row, accordion, and rating control exist as reusable components mapped per DESIGN.md §10.2, animated with `motion` and gated on `prefers-reduced-motion`.

#### LEXI-031 — Compose the LEXI surface screens

- **Priority:** Must
- **Depends on:** LEXI-030, LEXI-012, LEXI-016, LEXI-018, LEXI-022
- **Acceptance criteria:** Dashboard, Inbox, Vocabulary, Relationships, and Review screens are composed only from LEXI-030 components, and contain none of the deferred reference features (leaderboard, courses, video playback, collaborative cursors). The Dashboard holds the review activity chart, language coverage, review debt, and the list stack; the Inbox is a plain capture list (TSD.md D-005).

## Explicitly Deferred Backlog

These items are deliberately excluded from the MVP and should not be pulled into a phase without a product decision update:

- CSV migration (LEXI-009, LEXI-010, LEXI-011) is unblocked and its mapping questions are answered in `tests/fixtures/legacy-csv/SHAPE.md` (TSD.md D-011 to D-014). It is sequenced behind LEXI-005 because the importer needs a repository to write into.
- Standalone kanji explorer, character details, decomposition, and shared-character explorer.
- Built-in AI tutor, direct model integration, API keys, and automatic dictionary lookup.
- Social sharing, public feeds, leaderboards, followers, and collaborative editing.
- Streaks, achievements, points, and other gamification.
- Handwriting recognition, stroke-order animation, and full grammar courses.
- Graph visualization as a required interface.
- Per-record sync with tombstones and real-time push between devices. (Accounts and snapshot sync are built: TSD D-031, D-032, LEXI-040, LEXI-041.)

## Change History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-10-11 | Project maintainer and Codex | Initial approved MVP backlog for LEXI. |
| 1.1 | 2026-10-11 | Project maintainer and Hermes | Implementation authorized; added Phase 7 interface foundation items (LEXI-028 to LEXI-031) as a prerequisite for user-facing screens. |
| 1.2 | 2026-10-11 | Project maintainer and Hermes | Deferred Phase 2 and LEXI-001 pending the real CSV (D-006); split the Dashboard from the Inbox and fixed the navigation (D-005). |
| 1.3 | 2026-10-11 | Project maintainer and Hermes | Added a progress table; LEXI-002, LEXI-003, LEXI-004, LEXI-028, LEXI-029 and LEXI-030 are done and LEXI-031 is partial. |
| 1.4 | 2026-10-12 | Project maintainer and Hermes | LEXI-001 complete against the real fixture; Phase 2 unblocked but mapping decisions still open. |
| 1.5 | 2026-11-25 | Project maintainer and Claude | LEXI-021 done with the revised scheduler policy (TSD D-033); added LEXI-042, pasting a word list into a list and reviewing by tag (D-034). |
| 1.6 | 2026-11-25 | Project maintainer and Claude | Added LEXI-043: missing words from a pasted list go to the Inbox and join the list once enriched (D-035); HSK 3.0 is the reference standard (D-036). |
| 1.7 | 2026-11-25 | Project maintainer and Claude | Added LEXI-044: bundled HSK 3.0 word packs, due versus new counts, shared read cache (TSD D-037). |
| 1.8 | 2026-12-04 | Project maintainer and Claude | Added LEXI-045: LEXI asks the browser to keep its data (TSD D-038). |
| 1.9 | 2026-12-14 | Project maintainer and Claude | Added LEXI-046: pinyin for example sentences and linked words (TSD D-039). |
| 1.10 | 2026-12-14 | Project maintainer and Claude | Added LEXI-047: fill in Japanese and Korean for existing words without duplicates (TSD D-040). |
| 1.11 | 2026-12-16 | Project maintainer and Claude | Added LEXI-048: phone review focus mode, catch-up mode, recall rate, offline start (TSD D-041). |
| 1.12 | 2026-12-17 | Project maintainer and Claude | Added LEXI-049: new cards alternate between own and pack words; learn more new words today (TSD D-042). |
