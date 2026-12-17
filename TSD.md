---
title: LEXI Technical Specification
doc_type: technical-specification
owner: project-maintainer
status: draft
version: 1.5
last_reviewed: 2026-10-12
review_due: 2026-11-11
systems:
  - Next.js
  - TypeScript
  - Tailwind CSS
  - IndexedDB
  - JSON backup/restore
  - 17-column CSV migration
---

## Document Information

| Field | Value |
|-------|-------|
| **Version** | 1.0 |
| **Status** | Draft |
| **Author** | Project maintainer and Codex |
| **Last Updated** | 2026-10-11 |
| **Audience** | Project maintainers, designers, and future implementers |

## 1. Executive Summary

LEXI is a local-first multilingual vocabulary workspace for building and reviewing a personal lexicon across Chinese, Japanese, and Korean. Its first workflow is deliberately practical: capture Chinese items quickly, enrich them in batches through an external prompt-and-paste workflow, then edit, relate, browse, and review the resulting entries. LEXI should remain useful without a server, account, or model API. Browser IndexedDB is the live store, while versioned JSON backup and restore keep the user's data portable and recoverable.

The product separates shared lexical structure from language-specific learning state. A lexical concept can connect Chinese, Japanese, and Korean entries, examples, lists, and typed relationships, while each language entry owns its own mastery and spaced-repetition schedule. This prevents progress in one language from incorrectly affecting another. Relationships are browsed in lists and tables first. Each word's detail panel adds a radial graph of that word and its direct links (D-022); a whole-network graph is still deferred.

This document defines the MVP boundary, domain model, browser architecture, migration contract for the existing 17-column CSV, copy/paste enrichment boundary, review behavior, reliability expectations, and verification strategy. Implementation is authorized as of version 1.1 (§11, D-001); the MVP still introduces no backend.

## 2. Scope

### 2.1 In Scope

- Next.js application structure with TypeScript and Tailwind CSS.
- A UI-library-neutral component boundary; the final library can be selected later from project conventions.
- A UI foundation derived from the approved reference screens: the token set in `tokens.css` and the component mapping in [DESIGN.md](DESIGN.md) §10. The visual language is adopted; the reference product's information architecture is not.
- Browser-local persistence using IndexedDB.
- Versioned JSON backup and restore, including vocabulary data, relationships, examples, lists, and review state.
- Import of the existing 17-column CSV with reviewable mapping and preservation of unmapped legacy values.
- Chinese-first capture inbox with status, notes, source text, and batch selection.
- Batch enrichment prompt generation and pasted JSON import; no direct AI API.
- Multilingual entries for Chinese, Japanese, and Korean.
- Multiple examples per entry and per language.
- Typed word relationships and word-family navigation in list/card views.
- Independent mastery and spaced repetition for every language entry.
- Personal-first privacy boundaries and a data model that can support future sharing without requiring it now.

### 2.2 Out of Scope

- Backend services, hosted databases, authentication, synchronization, or multi-device conflict resolution.
- Built-in AI chat, direct model calls, API key management, or automatic dictionary lookups as core behavior.
- Standalone kanji explorer, character detail pages, decomposition, or shared-character explorer.
- Social feeds, leaderboards, achievements, streak systems, or other gamification.
- Handwriting recognition, stroke-order animation, and full grammar courses.
- Graph visualization as a primary or required navigation surface.

## 3. Requirements

### 3.1 Functional Requirements

| ID | Requirement | Priority | Acceptance Criteria |
|----|-------------|----------|---------------------|
| FR-001 | Import the existing 17-column CSV through a reviewable migration flow. | Must | The user can inspect detected headers, map known fields, see unmapped columns, and complete the import without silent data loss. |
| FR-002 | Preserve legacy values that do not yet have a first-class field. | Must | Every unrecognized column/value is retained in a namespaced legacy-field area and included in JSON backup. |
| FR-003 | Capture Chinese vocabulary in an inbox before enrichment. | Must | A user can add, edit, tag, archive, and batch-select Chinese capture items without completing all multilingual fields. |
| FR-004 | Generate a batch enrichment prompt from selected capture items. | Must | The generated prompt contains stable item identifiers, requested output shape, supported languages, relationship guidance, and a warning not to invent uncertain data. |
| FR-005 | Accept pasted enrichment JSON through validation and preview. | Must | Invalid JSON, unsupported schema versions, duplicate identifiers, invalid language codes, and broken references are rejected with actionable errors before persistence. |
| FR-006 | Represent Chinese, Japanese, and Korean entries under a shared lexical concept. | Must | One concept may have one entry per supported language at first, with examples attached to the relevant language entry. |
| FR-007 | Support multiple examples for each language entry. | Must | Examples can be added, edited, reordered, archived, and restored independently for Chinese, Japanese, and Korean. |
| FR-008 | Store typed word relationships as first-class records. | Must | Relationships have a type, source, target, optional note, and directionality rule; the UI can browse them in lists/cards. |
| FR-009 | Provide list and card views for vocabulary, concepts, and relationships. | Must | Core navigation and editing work without a graph canvas or graph-only interaction. |
| FR-010 | Track mastery independently by language entry. | Must | Reviewing a Chinese entry changes only its Chinese review state; Japanese and Korean states remain unchanged. |
| FR-011 | Schedule reviews locally with deterministic spaced repetition behavior. | Must | Given the same entry state, rating, and timestamp, the scheduler returns the same next-due result across sessions. |
| FR-012 | Export and restore a complete JSON backup. | Must | A round trip preserves identifiers, examples, relationships, capture status, lists, metadata, and every language-specific review state. |
| FR-013 | Work without a network connection after the application is loaded. | Must | Reading, editing, capturing, browsing, and reviewing do not require a backend or external API. |
| FR-014 | Keep personal data boundaries explicit. | Should | The app labels local data and external enrichment as separate trust boundaries and never transmits data silently. |
| FR-015 | Support archive/restore semantics for user data. | Should | The user can recover archived capture items, entries, examples, and relationships without destructive database edits. |

### 3.2 Non-Functional Requirements

| ID | Requirement | Target | Measurement |
|----|-------------|--------|-------------|
| NFR-001 | Local responsiveness | Common list/card actions feel immediate for a personal collection of at least 10,000 concepts. | Manual acceptance plus browser performance measurements on representative fixtures. |
| NFR-002 | Offline operation | No server or AI API is required for core workflows. | Browser network-disabled acceptance run. |
| NFR-003 | Data durability | A normal edit is committed before the UI reports success. | IndexedDB integration tests with reload and reopen checks. |
| NFR-004 | Backup portability | JSON format is versioned and documented inside the file. | Restore fixtures from the current version and one supported prior version. |
| NFR-005 | Deterministic review scheduling | Identical inputs produce identical schedule outputs. | Pure domain tests across ratings, dates, lapses, and language entries. |
| NFR-006 | Accessibility | Keyboard navigation, visible focus, semantic labels, and readable CJK text are supported. | Automated accessibility checks plus keyboard-only UAT. |
| NFR-007 | Privacy | No silent outbound transfer of local vocabulary data. | Network inspection during all MVP workflows. |
| NFR-008 | Maintainability | Domain logic is independent of UI components and storage adapters. | Architecture review and unit-test boundaries. |

## 4. Technical Design

### 4.1 Architecture Overview

LEXI is a browser application built with Next.js, TypeScript, and Tailwind CSS. The application is organized into four boundaries: UI, application workflows, domain logic, and infrastructure adapters. UI components invoke application use cases; use cases operate on domain entities and policies; repository interfaces hide IndexedDB; import/export adapters handle CSV and JSON formats. The final UI component library is intentionally undecided and must remain replaceable behind accessible application-level components.

The MVP has no application server and no hosted database. IndexedDB is the source of live state in the browser. JSON backup/restore is the portability boundary. The only external enrichment integration is manual copy/paste: LEXI generates a prompt, the user runs it in an external AI tool if desired, and the user pastes the result back for validation. No API key, model client, or background network call belongs in the MVP.

### 4.2 Component Design

#### 4.2.1 Capture Inbox

**Purpose:** Make fast Chinese-first capture possible before the user has enough information to complete a full card.

**Responsibilities:**

- Create and edit capture items with source text, notes, tags, and timestamps.
- Track inbox state such as captured, selected, enriched, converted, archived, or needs-review.
- Select batches and produce enrichment input without mutating vocabulary records.

**Dependencies:** Capture repository, prompt serializer, validation messages, list/card UI.

#### 4.2.2 Enrichment Workspace

**Purpose:** Provide a controlled boundary between local data and external AI-assisted enrichment.

**Responsibilities:**

- Generate a versioned prompt payload from selected capture identifiers.
- Accept pasted JSON, validate it, show a diff/preview, and require confirmation before applying changes.
- Report row-level validation errors and leave the original capture batch recoverable.

**Dependencies:** Versioned JSON schema, domain validator, import transaction, local audit metadata.

#### 4.2.3 Vocabulary and Relationship Workspace

**Purpose:** Edit and browse concepts, language entries, examples, lists, and typed relationships.

**Responsibilities:**

- Present list and card views as the primary navigation model.
- Show relationships by type and direction without requiring a graph.
- Allow a single concept to hold multiple language entries and examples.

**Dependencies:** Concept, entry, example, list, and relationship repositories.

#### 4.2.4 Review Workspace

**Purpose:** Review due language entries and update only the selected language's learning state.

**Responsibilities:**

- Select due and new entries by language.
- Record a rating and scheduler result.
- Display examples, relationships, and optional cross-language context without combining mastery states.

**Dependencies:** Review-state repository, deterministic scheduler, entry/example queries.

#### 4.2.5 Storage and Portability Layer

**Purpose:** Keep persistence and portability independent of UI code.

**Responsibilities:**

- Persist versioned domain records in IndexedDB.
- Execute transaction-safe JSON export/import.
- Run CSV migration as a staged, reviewable process.
- Keep schema version and migration metadata with exported data.

**Dependencies:** IndexedDB adapter, JSON serializer, CSV parser, schema validators.

### 4.3 Data Model

The model uses stable opaque identifiers and ISO timestamps. Domain records should use explicit `createdAt`, `updatedAt`, and optional `archivedAt` fields. All persisted JSON is versioned so future migrations can be deterministic.

| Entity | Key Fields | Relationships and Rules |
|--------|------------|-------------------------|
| `Concept` | `id`, `label`, `notes`, `tags`, timestamps, archive state | Shared lexical grouping; may contain one entry per supported language in the MVP. |
| `LanguageEntry` | `id`, `conceptId`, `language`, `writtenForm`, `reading`, `meaning`, `notes`, timestamps | `language` is one of `zh`, `ja`, or `ko`; owns its own review state. |
| `Example` | `id`, `languageEntryId`, `text`, `translation`, `notes`, ordering, archive state | Multiple examples are allowed for every language entry. |
| `Relationship` | `id`, `sourceConceptId`, `targetConceptId`, `type`, `direction`, `note` | Typed link between concepts; relationship types are a controlled registry, not free-form graph edges. |
| `ReviewState` | `languageEntryId`, `status`, `mastery`, `dueAt`, `interval`, `repetitions`, `lapses`, `lastReviewedAt` | Exactly one independent state per language entry; never shared across languages. |
| `CaptureItem` | `id`, `sourceText`, `language`, `notes`, `tags`, `status`, `batchId`, optional `listIds`, timestamps | MVP capture language is Chinese; conversion to a concept remains traceable. `listIds` names the lists the word joins once enriched (D-035). |
| `List` | `id`, `name`, `description`, timestamps | User-curated grouping of concepts or entries; membership should be explicit and orderable. |
| `ListMembership` | `listId`, `targetId`, `targetType`, `position` | Keeps list organization separate from lexical relationships. |
| `LegacyFieldSet` | `recordId`, `source`, `fields` | Holds unmapped CSV columns and values so migration is loss-minimizing. |
| `BackupMetadata` | `format`, `schemaVersion`, `exportedAt`, `applicationVersion` | Describes the JSON envelope and migration path. |

#### 4.3.1 Relationship Type Registry

The first registry should cover the user's practical word-family needs without pretending every connection is equivalent. Candidate types are `synonym`, `antonym`, `related`, `word_family`, `collocation`, `formal_variant`, `informal_variant`, `compound`, and `contrast`. Each type must define whether it is symmetric, directed, or requires a paired inverse when persisted. The registry is domain data and can expand without changing the storage shape.

#### 4.3.2 17-Column CSV Migration Contract

The CSV importer must not assume that the 17 columns are already normalized. It should:

1. Detect and display the incoming headers and row count.
2. Offer a mapping from normalized headers to first-class fields such as written form, reading, meaning, language, example, tags, and notes.
3. Preserve every unmapped column under `LegacyFieldSet` with its original header and raw value.
4. Flag ambiguous headers, duplicate candidate matches, malformed rows, and unsupported language values for review.
5. Create a migration report with imported, skipped, repaired, and unresolved row counts.
6. Allow the user to commit the staged migration only after reviewing the report.

The 17-column header mapping is a migration fixture concern, not an invented product contract. The real headers have now been captured and are recorded in [`tests/fixtures/legacy-csv/SHAPE.md`](tests/fixtures/legacy-csv/SHAPE.md) alongside the fixture itself:

`汉字`, `Pinyin`, `Meaning (EN)`, `Part of Speech`, `Example Sentence (Mandarin)`, `English Translation`, `Grammar Notes`, `Register / Tone`, `Collocations`, `Japanese Equivalent`, `Japanese Reading`, `Korean Equivalent`, `Korean Reading`, `Cross-language Nuance Notes`, `Difficulty Rating (1-5)`, `Review Status`, `Tags`.

Measured shape: UTF-8 with no byte order mark, comma delimiter, CRLF line endings, no trailing newline, 13 lines (1 header plus 12 data rows), 17 fields on every row, two quoted fields in the whole file. One row becomes one `Concept` with up to three `LanguageEntry` records, not three rows.

The fixture carries eleven documented edge cases, including two incompatible pinyin formats, a Kangxi radical (U+2F3C) standing in for 心, a raw CC-CEDICT entry in the meaning column, two different separators inside `Collocations`, and a `Review Status` enum (`Learning`, `Familiar`, `Mastered`) that does not match `ReviewState.status`. Mapping decisions remain open; the table in `SHAPE.md` is a proposal, not an approved mapping.

### 4.4 Capture and Enrichment Workflow

The capture flow is intentionally two-stage:

1. The user quickly adds Chinese source items to the inbox.
2. The user selects a batch and copies a generated prompt/payload.
3. An external AI tool may produce structured JSON using the supplied schema.
4. The user pastes the JSON into LEXI.
5. LEXI validates version, identifiers, language values, required fields, examples, relationships, and duplicate references.
6. LEXI shows a preview and field-level changes.
7. On confirmation, a transaction converts valid items into concepts and language entries while retaining the capture-to-concept link.

Uncertain or incomplete enrichment should be preserved as reviewable data, not silently discarded or presented as authoritative. The user remains the source of truth for accepting changes.

### 4.5 Review Scheduling

Review state is attached to `LanguageEntry`, so Chinese, Japanese, and Korean progress is independent even when entries share a concept. The MVP scheduler is deterministic and local. It exposes ratings such as `again`, `hard`, `good`, and `easy`, and records the input timestamp, previous state, next due time, interval, repetitions, and lapses.

The initial policy should be a small, testable interval policy rather than a cloud-dependent algorithm: `again` returns the item to a learning step and increments lapses; `hard` grows the interval conservatively; `good` advances the normal interval; `easy` advances more quickly with a bounded maximum. Exact interval constants belong in one domain policy and must be covered by fixtures. The policy may be tuned after real review data is available, but changing it must not rewrite historical review events or merge language states.

The current policy (D-033) lives in `SCHEDULER_POLICY` in `domain/review.ts`. Gaps are whole days, rounded, never below one day and never above 365:

| Rating | Next gap | Other effects |
|---|---|---|
| `again` | 25% of the previous gap | Lapses +1, repetitions reset, status `relearning`, mastery −20 |
| `hard` | Previous gap × 1.2, and at least one day more than before | Repetitions +1, mastery +10 |
| `good` | 1 day, then 3 days, then previous gap × growth, at least one day more | Repetitions +1, mastery +20 |
| `easy` | 3 days, then previous gap × growth × 1.25, at least two days more | Repetitions +1, mastery +30 |

Growth is 2.0 minus 0.15 for every lapse the card had before this review, never below 1.3, so words that are often forgotten come back sooner without a new stored field. A card is `mastered` at mastery 95 or more with at least 5 repetitions in a row. The review queue is not random: owed reviews come first, most overdue first, then new cards up to the daily new-card limit, alternating between your own words and word-pack words (D-042), with Chinese before Japanese before Korean on ties. A session can be narrowed to one language and to one list, one tag, or the tricky words.

### 4.6 JSON Backup and Restore

The JSON format is an envelope containing `format`, `schemaVersion`, `exportedAt`, `applicationVersion`, and collections for every persisted entity. Restore is staged before commit: validate the envelope, validate record shapes, detect identifier collisions, summarize additions/updates/archives, and require user confirmation. A restore must either commit as one transaction or leave the existing local database unchanged. The MVP does not synchronize two devices or resolve concurrent edits.

### 4.7 UI and Interaction Principles

- Use list and card layouts for the primary vocabulary, relationship, inbox, and review surfaces.
- Make CJK text readable with appropriate line height, wrapping, and visible language labels.
- Keep edit forms explicit about language and whether a field is shared or language-specific.
- Show relationship type and direction in every relationship row/card.
- Make batch operations previewable and reversible where possible.
- Keep the external AI boundary visible; never imply that pasted enrichment was generated or verified by LEXI.
- Choose any component library later only if it supports the above requirements and existing project conventions.

## 5. Integration Points

### 5.1 Internal Systems

| System | Integration Type | Purpose |
|--------|------------------|---------|
| IndexedDB adapter | Browser storage | Persist live local data and review state. |
| JSON serializer/validator | Local module | Export, validate, preview, and restore portable backups. |
| CSV migration adapter | Local module | Stage and import the existing 17-column CSV. |
| Scheduler policy | Pure domain module | Compute deterministic language-specific review state transitions. |

### 5.2 External Systems

| System | Integration Type | Purpose |
|--------|------------------|---------|
| External AI tool | Manual copy/paste | Optional batch enrichment from a generated prompt and pasted JSON. |
| Local file picker/download | Browser file APIs | Import/export CSV and JSON without a backend. |

No external system receives data automatically in the MVP.

## 6. Security Considerations

### 6.1 Authentication

Accounts are optional (D-031). Without one, the browser profile and the user's device are the security boundary, as before. With one, identity is a username and a password hashed with scrypt (`server/password.ts`); the session is a random 32-byte token in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` and named `__Host-lexi_session` over HTTPS) and only its SHA-256 is stored in `lexi.sessions`, so a leaked table cannot be replayed. Log out deletes the session row. Login gives one answer for a wrong password, an unknown username and a malformed body, and an unknown username spends the same hashing time. State-changing routes refuse requests whose `Origin` names another site. Sign-up can be gated with `LEXI_SIGNUP_CODE`. Log in and sign-up are rate-limited before any hashing, with fixed-window counters in `lexi.auth_attempts` keyed by a SHA-256 of the limit and value, so no raw address or username is stored (`server/rate-limit.ts`): log in allows 20 attempts per client address and 10 per username every 15 minutes, and sign-up 5 per address an hour, each answering 429 with `Retry-After`. The username limit counts every attempt whether or not the account exists, so it reveals nothing about which usernames are real; someone who knows a username can lock that person out one window at a time, which is accepted because LEXI keeps working signed out. The client address comes from `x-real-ip` or the first `x-forwarded-for` entry, which Vercel sets itself, and IPv6 clients are counted by their /64 so rotating addresses inside it gains nothing; a self-hosted container needs a proxy that does the same. Every response carries `X-Frame-Options: DENY` and a CSP limited to `frame-ancestors 'none'`, `base-uri`, `form-action` and `object-src` (`next.config.ts`); scripts are not restricted because the inline theme bootstrap would need a nonce. There is no password reset yet.

### 6.2 Authorization

All local records are controlled by the current user of the browser profile. The domain model should still keep ownership and sharing metadata extensible so future public features do not require a destructive data migration.

### 6.3 Data Protection

Vocabulary data may be private and must not be transmitted silently. It leaves the browser only when the person signs in to an account, which is what turns sync on (D-032); the account dialog says so, and logging out stops it. Backup files should be treated as sensitive user data. Pasted JSON must be treated as untrusted input and validated before persistence. The UI should distinguish local data from content copied to an external AI tool.

### 6.4 Audit Logging

The MVP does not require a server audit trail. It should retain local timestamps and migration/restore metadata sufficient to explain when a batch or backup was applied. Avoid storing external AI prompts or pasted payloads beyond what the user explicitly accepts unless a later privacy decision authorizes it.

## 7. Error Handling

### 7.1 Error Categories

| Category | Handling Strategy |
|----------|-------------------|
| Input validation | Keep the source intact, identify the field and row, and offer correction before commit. |
| Migration ambiguity | Stage the import, show mapping conflicts, and require user resolution. |
| Enrichment mismatch | Reject unsupported versions, IDs, languages, and references without partially applying the batch. |
| Storage failure | Surface a recoverable error, do not report success, and preserve the user's current input where possible. |
| Restore conflict | Show a summary of collisions and require an explicit merge/replace decision. |
| Scheduler failure | Keep the previous review state and report the affected entry; never silently mark it reviewed. |

### 7.2 Error Codes

| Code | Message | Resolution |
|------|---------|------------|
| `LEXI-CSV-001` | CSV headers are ambiguous or incomplete. | Review mappings and preserve unresolved columns as legacy fields. |
| `LEXI-JSON-001` | Backup or enrichment JSON is invalid. | Correct the JSON or re-export from the known schema. |
| `LEXI-JSON-002` | JSON schema version is unsupported. | Use a supported export or add an explicit migration. |
| `LEXI-REF-001` | A relationship references an unknown concept. | Remove/fix the reference or import the target concept first. |
| `LEXI-DB-001` | Local storage could not commit the change. | Retry, export available data, and inspect browser storage capacity. |
| `LEXI-REVIEW-001` | Review state could not be updated. | Keep the previous state and retry the review. |

## 8. Testing Strategy

### 8.1 Unit Testing

- Test entity validation, relationship registry rules, language isolation, archive behavior, and scheduler transitions as pure TypeScript domain logic.
- Test JSON envelope validation and CSV header normalization with deterministic fixtures.
- Test prompt serialization so identifiers and schema version cannot drift silently.

### 8.2 Integration Testing

- Use an isolated IndexedDB database for repository tests.
- Verify transaction rollback when one enrichment row or restore record is invalid.
- Verify JSON round trips for concepts, entries, examples, relationships, lists, capture items, legacy fields, and review states.
- Verify migration reports for valid, malformed, duplicated, and partially mapped 17-column CSV rows.

### 8.3 User Acceptance Testing

- Capture Chinese items rapidly, enrich a batch, review the preview, and confirm the resulting cards.
- Add multiple Chinese, Japanese, and Korean examples and verify they remain attached to the correct language entry.
- Review the same concept in two languages and verify mastery and due dates remain independent.
- Create typed relationships and browse them in lists/cards without a graph.
- Export, clear or replace a test database, restore JSON, and verify the collection is equivalent.
- Run the core workflows with the browser network disabled.

## 9. Deployment

### 9.1 Prerequisites

- A browser with IndexedDB and file upload/download support.
- A Next.js project configured for TypeScript and Tailwind CSS.
- No server-side database, model API, or account service is required for local-only use.
- Accounts (D-031) need Postgres: `DATABASE_URL` (the pooled `lexi_app` URL), `PGSSLROOTCERT` (the CA as PEM text or a file path), optionally `LEXI_SIGNUP_CODE`, and the tables from `npm run db:migrate`, which runs `server/migrations/*.sql` as `lexi_owner` over `DIRECT_URL`.

### 9.2 Deployment Steps

1. Build the client application using the approved Next.js, TypeScript, and Tailwind conventions.
2. Run domain, storage, migration, and browser acceptance tests against representative vocabulary fixtures.
3. Publish the browser bundle to the chosen static or compatible Next.js host, or run locally for personal use.
4. Provide an initial JSON backup/export path before users begin substantial capture work.

### 9.3 Rollback Procedure

1. Preserve the user's latest JSON backup before changing the application version.
2. Revert the deployed client bundle to the last known-good version.
3. Do not run an irreversible database migration without a tested reverse or backup-restore path.
4. If a schema migration is defective, restore the last valid JSON backup into the known-good version and retain the failed migration report.

## 10. References

- [AGENTS.md](AGENTS.md) — project operating rules and approved decisions.
- [BACKLOG.md](BACKLOG.md) — ordered delivery plan and acceptance criteria.
- Referenced conversation: “Design Multilingual Flashcards” — source of the approved LEXI direction, local-first storage, capture/enrichment workflow, relationships, and independent review decisions.
- Existing 17-column CSV — migration input to be inspected and fixture-tested before automatic field mappings are finalized.

## 11. Decision Log

| ID | Date | Decision | Rationale | Status |
|----|------|----------|-----------|--------|
| D-001 | 2026-10-11 | Application implementation is authorized. | The planning contract (domain model, persistence, migration, enrichment, review) is complete enough to implement, and the remaining risk sits in the UI mapping, which is cheaper to validate in code than in prose. AGENTS.md rule 3 is satisfied by this record. | Accepted |
| D-002 | 2026-10-11 | The visual language of the three reference screens is adopted verbatim; their information architecture is not. | The reference screens depict a generic English-learning product. Leaderboards, courses, video lessons, and collaborative play are out of scope (§2.2) and deferred in [BACKLOG.md](BACKLOG.md). [DESIGN.md](DESIGN.md) §10 is the binding component-by-component mapping. | Superseded by D-025 |
| D-003 | 2026-10-11 | Dark mode uses derived tokens; the previous "about 20% less lightness" rule is withdrawn. | Applied literally to these ~98%-lightness pastels, that rule yields neon accents (`#ffc5d8` → `#ff3d7d`) and contradicts the project's own no-saturation constraint. Derived values preserve hue and cap saturation instead. | Accepted |
| D-004 | 2026-10-11 | Micro-animations use the `motion` library, driven by the motion tokens and gated on `prefers-reduced-motion`. | One animation dependency, token-driven durations, and an accessibility requirement that transforms are cancelled for reduced-motion users. | Accepted |
| D-005 | 2026-10-11 | The Dashboard is a separate screen from the Inbox. The pill nav is Dashboard, Inbox, Vocabulary, Review; Relationships is reached from the left rail. | The dashboard cards summarise review activity across languages, which is a different job from capturing Chinese text. Keeping the nav at four items also preserves the reference layout. [DESIGN.md](DESIGN.md) §10.1 records the mapping. | Accepted |
| D-006 | 2026-10-11 | CSV migration (LEXI-001, LEXI-009, LEXI-010, LEXI-011) is deferred until the real 17-column file is available. | §4.3.2 already forbids finalising automatic mappings from assumption. Deferring is the only option that does not invent the migration contract. | Accepted |
| D-007 | 2026-10-11 | Chinese, Japanese, and Korean text uses self-hosted Noto Sans SC/JP/KR alongside Urbanist. | Urbanist has no CJK glyphs, and NFR-006 requires readable CJK. `next/font` does not expose the CJK subsets for these families, so the full families are self-hosted at roughly 14 MB, which is acceptable for a local-first app that must work offline. | Accepted |
| D-008 | 2026-10-11 | Icons come from Lucide React, behind one wrapper that holds size and stroke defaults. | A single icon library keeps stroke logic consistent, and centralising the defaults stops size and stroke values spreading through components. | Accepted |
| D-009 | 2026-10-11 | The domain layer validates with `zod` and is tested with `vitest`. | §7.1 requires field-level validation errors and §8.1 requires domain behaviour tested as pure TypeScript. Zod supplies the field paths the error contract in §7.2 needs, and both tools stay outside the UI and storage layers. | Accepted |
| D-010 | 2026-10-12 | The real 17-column CSV shape is captured; LEXI-001 is complete and Phase 2 is unblocked. | §4.3.2 required the real headers and representative edge cases before any automatic mapping. Both now exist in `tests/fixtures/legacy-csv/`. The mapping itself is still open, so LEXI-009 must not finalise field mappings from the fixture alone. | Accepted |
| D-011 | 2026-10-12 | `ReviewState.status` is extended to `new`, `learning`, `familiar`, `review`, `relearning`, `mastered`. | The legacy CSV uses `Learning`, `Familiar` and `Mastered`, and the owner wants those values to map directly rather than be folded into `review`. The ladder runs new to mastered, with `relearning` sitting at the learning step after a lapse. | Accepted |
| D-012 | 2026-10-12 | Pinyin is stored and displayed with diacritics; numbered tones are converted on import. | Two CSV rows use numbered tones (`a1n jia3n`, `ba4 le`) and ten use diacritics. The owner wants tone marks visible in the app, so one reading field cannot hold both formats. `domain/pinyin.ts` converts, and the raw string is preserved in `LegacyFieldSet`. | Accepted |
| D-013 | 2026-10-12 | CSV `Collocations` becomes `collocation` relationships, with a concept created for each fragment. | The owner needs the collocations as relationships rather than as notes. Because fragments such as `解决问题` are not concepts in the CSV, the importer must create them, which is a deliberate expansion of the imported concept set. | Accepted |
| D-014 | 2026-10-12 | The importer repairs nothing in the source data. | The legacy file contains a Kangxi radical standing in for 心, five spellings of two parts of speech, and several misclassifications. The owner asked that the CSV not be fixed. Unmapped columns still go to `LegacyFieldSet` per FR-002, but the importer applies no heuristics and judges no values. | Accepted |
| D-015 | 2026-10-13 | D-007 is superseded: CJK webfonts are no longer loaded. CJK text uses the system fonts named by `--font-cjk-*`. | Measured on the build, the three self-hosted Noto families produced 351 woff2 files totalling about 14 MB, against 904 KB of JavaScript, and roughly 360 `@font-face` rules. That was the dominant cause of the reported sluggishness. Every target operating system ships a usable CJK face, so the system chain renders natively, works offline and removes the cost. Build output fell from 15 MB to 1 MB, CSS from 296 KB to 32 KB, and `@font-face` rules from 361 to 9. | Accepted |
| D-016 | 2026-10-13 | The enrichment prompt is plain prose. Only the response is JSON. | The owner asked for this. A model reads a described task and a word list more reliably than a serialised payload, and pasting JSON into a chat box is awkward. The prompt names every required field, the script for each language's pronunciation, the allowed relationship types, and the response shape. The response stays JSON because it has to parse. | Accepted |
| D-017 | 2026-10-19 | IndexedDB schema version 2 adds a `reviewLog` store with one row per rating (`id`, `languageEntryId`, `language`, `rating`, `reviewedAt`). | `ReviewState` keeps only the latest schedule, so the dashboard had no history to chart and showed invented figures. The upgrade only creates the missing store, so version 1 data is kept. The log is not yet part of the backup envelope; LEXI-006 must add it. | Accepted |
| D-018 | 2026-10-19 | Shared-character links are derived on the fly from Chinese and Japanese written forms and are never stored. Characters owned by more than 40 concepts are ignored. | The owner wants relationships to appear without adding them by hand. Deriving them cannot go stale or flood the relationships store with guesses, and needs no clean-up when a word is edited. Typed relationships stay first-class, stored data. | Accepted |
| D-019 | 2026-10-19 | A concept with no live entry is a link placeholder. It is hidden from the vocabulary list and counts, and enrichment adopts it (matched by label or written form) when that word is enriched later. Enrichment never adds a second entry in a language a concept already has. | Enrichment creates a concept for every relationship target, so an earlier link resolves on its own once the target word arrives. Previously these showed as empty "0 of 3 languages" cards, and re-enriching a word duplicated its entries and review state. | Accepted |
| D-020 | 2026-10-19 | The enrichment prompt lists up to 300 Chinese words already stored and asks for two to five relationships per word, preferring words in the batch, then stored words. | Relationships only link usefully when the model knows which words exist. The prompt stays plain prose (D-016) and the response schema is unchanged. | Accepted |
| D-021 | 2026-10-19 | Below the md breakpoint the pill nav also shows Enrich and Links, and a floating New capture button replaces the rail's `+`. D-005 still holds on wider screens. | The rail is hidden on phones, which left Enrich, Relationships and New capture unreachable there. | Accepted |
| D-022 | 2026-10-19 | The vocabulary screen is a compact table with a detail side panel, groupable by tag, review status or shared character. The panel shows the selected word as the centre of a radial graph of its direct links: stored relationships solid, shared-character links dashed. | The owner found the card list hard to navigate at around 1000 words and asked for a graph view. A one-hop graph per word stays readable and keeps the table as the primary navigation (AGENTS.md rule 9); the same links are listed under the graph for keyboard and screen-reader use. | Accepted |
| D-023 | 2026-10-19 | Body text uses Hanken Grotesk; Urbanist stays for page titles, card titles and figures. From the md breakpoint the app window is pinned to the viewport and content scrolls inside it. | The owner found Urbanist hard to read at small sizes, and asked for the dashboard not to move with overflowing content scrolling in place. | Accepted |
| D-024 | 2026-10-19 | A local profile (a name and, optionally, what the person does) is asked for on the first visit and edited from the avatar. It lives in localStorage under `lexi-profile`, not in IndexedDB, and is not part of the backup envelope. A `/guide` page explains the four-step workflow with static demos. | The profile only personalises greetings, so it should not travel with vocabulary data or need a schema migration. It is not an account and has no security meaning (see Security and Privacy). | Accepted |
| D-025 | 2026-10-19 | D-002 is superseded: LEXI has its own visual identity. The soft pastel mood, glass window, pill tabs and icon rail stay. The palette is re-picked (lilac, rose, peach glow, plum-tinted ink), a deep plum `--color-action` replaces every black fill, Bricolage Grotesque replaces Urbanist for display text, the logo is a three-stroke mark after 三, and the notification bell is replaced by a due count on the Review tab. [DESIGN.md](DESIGN.md) is rewritten as LEXI's own design language. | The owner wants LEXI to be original rather than a copy of the inspiration shots, while keeping the feel they like. The black active pill, the sampled colours, the Urbanist face and the logo tile were the most recognisable borrowed traits, so those changed and the layout did not. The bell only linked to Review and a local-only app has nothing else to notify about. | Accepted |
| D-026 | 2026-10-19 | Capturing never saves a word twice. A word already waiting in the inbox, already added to the vocabulary by enrichment, archived, already a live Chinese entry, or repeated in the same paste is skipped, and the inbox says which words were skipped and why. Words enrichment has added (status `converted`) get their own **Added** filter and cannot be selected for another batch. | The owner was re-capturing words they had already enriched. Skipping is reversible (nothing is written) and keeps one capture per word, so the Added list doubles as a record of what is already in the vocabulary. An archived word is skipped rather than silently restored, so the owner decides whether to bring it back. | Accepted |
| D-027 | 2026-10-21 | The dashboard asks for a backup when there are words and none has been downloaded on this device, or the last one is at least seven days old, with a one-click download. The time of the last download lives in localStorage under `lexi-last-backup`, like the profile (D-024), and is not part of the backup envelope. Only the Back up download counts; saving the pre-restore copy does not. | All data lives in one browser's IndexedDB, so a cleared site cache loses everything not exported. A reminder is the smallest reversible step: it writes nothing to IndexedDB and adds no automatic file writes. A fixed seven days stays until a setting is asked for. | Accepted |
| D-028 | 2026-10-21 | The vocabulary table has a **Select** mode for bulk edits. Clicking a row picks it instead of opening the panel, shift-click picks a range, and Escape or Done leaves the mode. Picked words can be tagged, untagged, added to a list, or archived (restored when viewing Archived). Each action runs in one transaction over only the picked words the current filters still show, and one Undo reverses exactly what it changed. | Editing an imported vocabulary one word at a time is slow. Acting only on visible picks means a filter change cannot edit hidden words by surprise, and recording precisely what changed (previous tags, newly added list members, newly archived words) keeps the undo from touching words that were already in that state (AGENTS.md rule 7). | Accepted |
| D-029 | 2026-10-21 | Two live words are possible duplicates when they hold the same written form in the same language. Vocabulary lists them under **Show: Possible duplicates**, and the word panel offers to merge each one into the open word. A merge moves a language only the dropped word has whole (examples, schedule and review log follow the entry id). Where both have the language, the kept entry stays, its empty reading, meaning and notes are filled from the other, the other's examples move across (an identical sentence is not copied), and the schedule with more repetitions wins. Links, list places, tags and notes move to the kept word; a link that would repeat one it has or join the word to itself is archived. The dropped word and any replaced entry are archived, never deleted, and one Undo restores every changed record. | CSV imports and captures produce doubles, and archiving one lost its history. Matching on written form per language is deterministic and avoids pairing near-synonyms, which are separate words with a link. Archiving instead of deleting keeps the merge recoverable (AGENTS.md rule 7), and choosing the schedule with more repetitions per language keeps review state independent (rule 5). | Accepted |
| D-030 | 2026-10-23 | The three-stroke 三 mark from D-025 is replaced by the Nanashi product logo: the 宀 roof of 字 over a Star Gold four-point sparkle, cut out of a Nanashi Indigo tile, with a custom lowercase wordmark whose i-dot is a gold sparkle. The logo keeps its own colours (`--color-logo-*`) instead of the plum action colour, with a violet keyline in dark mode. Master files and usage rules live in `brand/`; the browser icon and Apple touch icon come from there. | The owner chose this mark from the Nanashi logo exploration so LEXI reads as a Nanashi product. Gold on indigo is the brand's contrast pair, so the mark is not recoloured per theme. The rest of the palette (D-025) is unchanged. | Accepted |
| D-031 | 2026-10-28 | Optional accounts: register and log in with a username and password, stored in the owner's self-hosted Postgres (schema `lexi`, reached through PgBouncer as `lexi_app`). Passwords are scrypt hashes from Node's crypto; a session is a random token in an HttpOnly, SameSite=Lax cookie whose SHA-256 is stored, valid 30 days and deleted on log out. Route handlers under `/api/auth` refuse cross-site posts by Origin. Sign-up is open unless `LEXI_SIGNUP_CODE` is set. Signed out, LEXI works exactly as before. | The owner wants to add words on one device and see them on another. A username and password is the smallest identity that allows that, with no email provider or third-party auth service. IndexedDB stays the live store (local-first is kept), so the account is an addition, not a dependency, and an unreachable server never blocks local use. Supersedes the "no backend, hosted database, authentication service" line of the MVP decisions for accounts only; AI APIs remain excluded. | Accepted |
| D-032 | 2026-10-28 | Signed-in devices sync through one server-side snapshot per account: the lexi-backup JSON (`lexi.snapshots`, validated by `parseBackup` before it is stored) and a revision number. IndexedDB stays the live store. Each device keeps a SyncMark (last revision and a fingerprint of its data then) in localStorage under `lexi-sync`. If only this device changed it uploads; if only the server changed it replaces local data, so removals travel; if both changed, or on a device's first sync, it merges with the restore merge rule (newer `updatedAt` wins, nothing deleted) and uploads. Uploads name their base revision and the server refuses a stale one (409), so the client retries from a fresh download. Sync runs on sign-in, three seconds after local edits, when the tab becomes visible or comes back online, and every minute while visible. Uploads and downloads are gzipped and capped at 4 MB compressed. A download is sent as an `application/gzip` file that the browser unzips itself (it asks with `x-lexi-accept-gzip: 1` where `DecompressionStream` exists, and gets plain JSON otherwise), never with `Content-Encoding: gzip`: Next.js and hosts compress JSON replies again, and the browser undoes only one layer. Log out keeps the words in the browser and forgets the SyncMark, but the browser remembers which account its words belong to (`lexi-sync-account`); if a different account signs in while words are present, sync pauses and asks whether to bring them into that account or replace them with its words, with a pointer to download a backup first. Only one tab syncs at a time (Web Locks), and the download that replaces local data re-checks, in the same IndexedDB transaction, that nothing changed locally. | Reusing the backup envelope means sync needs no new data model, migrations or per-record API, and the validator that already guards restore guards the server. Whole-snapshot sync is simple and deterministic for one person on a few devices at around a thousand words. Its limits are accepted for now: when two devices both change before syncing, a removal that is not an archive (taking a word off a list, undoing a rating) can come back from the other side, and every sync downloads the whole copy when the server has changed. Per-record sync with tombstones is the upgrade path if either becomes a problem. | Accepted |
| D-033 | 2026-11-25 | Scheduler policy revised and recorded in section 4.5. `again` keeps 25% of the previous gap instead of resetting to one day; `good` and `easy` grow more slowly for each past lapse (2.0 − 0.15 per lapse, floor 1.3); `hard` always adds at least one day; every gap is capped at 365 days. The Leitner box system was considered and not adopted. | A single miss on a long-known card erased months of progress, every card grew at the same rate however often it was forgotten, `hard` on a one-day card never moved, and `easy` had no maximum although this section required one. Leitner is a coarser version of the same rules (fail to box 1, pass to the next box) and would drop the `hard`/`easy` distinction. Deriving growth from the existing lapse count needs no schema or backup change. Existing states are not rewritten; they follow the new rules from their next rating. A data-trained scheduler such as FSRS stays an option once enough review log exists. | Accepted |
| D-034 | 2026-11-25 | Words can be grouped in bulk by pasting a word list (HSK, JLPT, TOPIK, a glossary) into a list on the Lists screen. Each token is matched exactly against the written forms of live words in any language; readings, meanings and numbers in the paste never match and are ignored; Chinese, Japanese or Korean tokens that match nothing are reported as missing. One Undo removes exactly the words the paste added. Review sessions can also be narrowed to one tag. | The owner wanted to review only HSK 4 words without tagging them one by one. A user-supplied paste keeps level data out of the app (no bundled dictionary, which AGENTS.md defers) and works for any exam or textbook list. Exact matching avoids pulling 爱 in for 爱好. Simplified and traditional forms are not converted, so a paste must use the same script as the vocabulary. | Accepted |
| D-035 | 2026-11-25 | Words in a pasted list that are not in the vocabulary can be sent to the Inbox in one click. Each capture stores the list in an optional `listIds` field, and applying an enrichment adds the new word to that list after the words already there, in the same transaction; an archived list is skipped. A word already waiting in the Inbox is linked to the list instead of captured twice, so sending the same paste again changes nothing. Only Han-script words are sent, since the Inbox captures Chinese. The Inbox also has an Import a word list panel that does all of this in one transaction: pick or name a list, paste, and import. The Inbox offers to select the first 100 words when it holds more, because AI tools cut off very long replies; a cut-off reply fails validation and changes nothing. | The owner wanted to start from a whole HSK level instead of typing words one at a time. Reusing the Inbox and the copy/paste enrichment keeps the data path free of network calls and of a bundled dictionary (AGENTS.md rule 8 and the deferred dictionary lookup), and the owner accepts large AI batches. An optional field keeps older backups valid and needs no migration. The 100-word batch is a starting figure, to be tuned from how often replies are cut off. Built-in word packs remain a later option (see D-036). | Accepted |
| D-036 | 2026-11-25 | **HSK 3.0 is LEXI's reference standard for Chinese levels.** HSK 3.0 is the nine-level scheme defined by the *Chinese Proficiency Grading Standards for International Chinese Language Education* (GF 0025-2021). New words per level: 1: 500, 2: 772, 3: 973, 4: 1,000, 5: 1,071, 6: 1,140, 7 to 9 together: 5,636; cumulative 11,092. Name lists `HSK 3.0 Level N` and tags `hsk3-N`, holding the words new at that level rather than the cumulative total. Any future built-in word pack, level badge or level-based feature uses HSK 3.0; HSK 2.0 (six levels, 5,000 words) is not supported. LEXI is a personal tool, so the licence of third-party word lists and definitions is not a constraint for now; revisit before any public release. | The current exam follows HSK 3.0, and one standard avoids mixing level numbers that mean different things in 2.0 and 3.0 (HSK 2.0 Level 4 is 1,200 words in total; HSK 3.0 Level 4 is 3,245). Per-level lists of new words keep each list near 1,000 words, which the daily new-card limit introduces in about 50 days at 20 a day. | Accepted |
| D-037 | 2026-11-25 | **LEXI ships ready-made HSK 3.0 word packs.** One static file per level (1 to 6, and 7–9) lives in `public/packs/hsk3/`, built by `scripts/build-hsk-packs.mjs` from the `new-N` levels of complete-hsk-vocabulary (MIT; definitions from CC-CEDICT; downloaded 2026-11-25). Each word has simplified form, pinyin with tone marks (joined, at most two readings, surnames and variant pointers dropped), an English meaning and label, and its measure word as a note; words are ordered most frequent first. The levels are folded away by default and nothing about them is loaded until opened (Lists → Add an HSK 3.0 level, or Inbox → Import words → Or add a ready-made HSK 3.0 level), since many people keep only their own words. Adding a level runs one transaction: words you do not have become Chinese entries tagged `hsk3-N` and listed in `HSK 3.0 Level N`; words you have keep everything and only gain the tag and list place. Repeating it changes nothing; one Undo archives what it added and is refused once any new word has been reviewed. New cards are dated back by level (Level 1 seven days, Level 7–9 one day) and then by frequency, so lower levels and common words come first under the daily new-card limit. "Due" now means studied cards whose review has come round; never-reviewed cards are counted as "new", and the Review tab badge shows due cards plus only the new cards today's limit lets in. Read-only queries share one read of the four large stores until the next write (`infrastructure/indexeddb/read-cache.ts`). | The owner wanted to start learning from a level without pasting anything. Bundled static files keep the data path local: no lookup service and no third-party call (AGENTS.md rule 8; the deferred dictionary lookup is about looking words up, not shipping a list). Level sizes differ from GF 0025-2021 by up to 3% because the dataset merges some entries. Counting 7,000 new pack words as due made the badge read 6,578; the daily limit is what you will actually see. At 7,000 words the Dashboard's eight whole-store queries took 6 s in production because the browser serves them one after another; sharing one read brought it to 1.4 s. Japanese and Korean are not in the packs; enriching existing words with them is a later step. | Accepted |
| D-038 | 2026-12-04 | **LEXI asks the browser to keep its data.** Once the IndexedDB database opens, `requestPersistentStorage` (`lib/persistent-storage.ts`) calls `navigator.storage.persist()` unless the data is already persistent. It never blocks opening, and a refusal changes nothing else. | Without it the words are best-effort storage: Safari can delete them after about seven days without a visit unless LEXI is on the home screen, and other browsers when the disk runs low. The browser decides whether to grant it (Chrome silently from engagement, Safari mostly for home-screen web apps, Firefox with a one-time prompt), so sync and JSON backups stay the recovery path. | Accepted |
| D-039 | 2026-12-14 | **Chinese example sentences and linked words show pinyin.** An example has an optional `reading`; the enrichment prompt asks for the whole Chinese sentence in pinyin and the import keeps it for zh examples only. Where no reading is stored (older examples, link placeholders), the screen generates pinyin in the browser with `pinyin-pro` 3.29.5 (MIT, no dependencies), loaded on first use as its own chunk (about 143 KB gzipped), and marks it as worked out by LEXI. Sentence pinyin appears only once a card is flipped. | The owner reads with pinyin, and the 30+ words already enriched have examples without it, so stored-only pinyin would have left them bare; generated-only would get some characters with several readings wrong. Stored first, generated second, covers both. Generating pinyin is pronunciation only and makes no network call, so it is not the deferred dictionary lookup. Japanese and Korean sentences get no generated reading. | Accepted |
| D-040 | 2026-12-14 | **Fill in Japanese and Korean for words you already have.** Each list has an "Add Japanese & Korean" panel that finds its live words with a Chinese entry but no Japanese or no Korean one, and builds the usual enrichment prompt for the next 100 or for all of them, at the user's choice. Each word goes out under its own concept id with a note of what it already has and lacks; the reply is checked as any enrichment and accepted only for the words in that prompt. Applying it adds only what the word lacks: existing entries in any language and their review state are never changed, new entries start as new cards on their own schedule, and an example sentence the entry already has (ignoring spacing), or a link the two words already have in either direction, is skipped. The same skipping now applies to every enrichment, so re-enriching a word from the Inbox no longer repeats its examples or links. | Bundled HSK packs are Chinese-only, and no open dataset maps HSK words to the Japanese and Korean a speaker would use; the copy/paste AI step does that with judgement and keeps AI out of the app (AGENTS.md rule 8). Reusing the existing check and apply path keeps one validated route into the vocabulary. The owner asked for no duplicates and for a choice between one large batch and pages of 100. Treating a link as the same in either direction may skip a genuinely reversed directional link; that case is rare and the cost of a duplicate link was judged higher. | Accepted |
| D-041 | 2026-12-16 | **Phone review, catch-up mode, recall rate and offline start.** (1) On phones, a review session shows only the card: the title, filters, study progress and settings fold behind an Options button, Undo sits by the card counter, the answer and rating buttons stay pinned to the bottom of the screen while the card is on it, and the floating capture button is hidden on Review. Desktop is unchanged. (2) While 100 or more studied cards are due in a session's scope, its new cards are paused, with a notice and an "Add new cards anyway" button; the Review badge leaves paused new cards out. (3) The Dashboard shows the recall rate over the last 30 days: the share of reviews not rated "again" among cards first reviewed at least 21 days earlier, read from the review log, shown once there are 50 such reviews, with a hint below 80%. (4) `public/sw.js` lets LEXI open with no internet: pages network first with a 3.5 s wait before the saved copy, hashed `/_next/static/` files cache first, other same-origin files saved and refreshed in the background, `/api/` never touched; every page and the files it references are saved on first visit and refreshed at most twice a day. Registered in production builds only. | The owner reviews on a phone in bed: the card sat below the first screen and each rating needed a scroll. A backlog after missed days is when people give up, so new cards stop until it shrinks; a single threshold is simpler than a separate stop and restart level. The recall rate is the measure the guide tells you to watch, derived from the log so it does not depend on how a schedule was set. The earlier choice of no service worker was about always loading the latest deployment; network-first pages keep that whenever online (checked with a simulated deploy), while meeting NFR-002 offline operation. The owner declined same-session repeats of missed cards, a separate writing schedule, shortened pack meanings, tap-anywhere flipping and any streaks or gamification. | Accepted |
| D-042 | 2026-12-17 | **New cards alternate between your own words and word-pack words, and you can learn more today.** (1) Among new cards, one of your own words is followed by one from a word pack (a word tagged `hsk3-N` or `hsk3-7-9`), each side keeping its own order; when one side runs out the other continues. Owed reviews still come first. (2) Review offers "Learn 10 new words" when a session ends or nothing is due: each press adds 10 new cards on top of today's limit for that visit and lets new cards in during catch-up mode. The daily setting is unchanged. | Ordering new cards by date alone let words captured before a pack was installed fill every day's allowance, so the owner, with 50 own words and 1,000+ pack words, saw only their own words. Alternating keeps both flowing without a setting. A one-off extra suits days with spare time better than raising the daily limit, which would raise every later day's reviews too. The extra is not saved, so reloading the page returns to the daily limit; words already learned today still count against it. | Accepted |

## Appendix

### A. Glossary

| Term | Definition |
|------|------------|
| Concept | Shared lexical grouping that can connect language-specific entries. |
| Language entry | A Chinese, Japanese, or Korean representation with its own learning state. |
| Capture item | An inbox record captured before it becomes a fully edited concept. |
| Typed relationship | A domain link with a declared meaning such as synonym, antonym, or word family. |
| Mastery | Language-specific learning status derived from review history and current state. |
| Enrichment | Optional batch completion of structured vocabulary data through the external prompt/paste workflow. |
| Legacy field | A CSV value preserved because it has not yet been mapped to a first-class field. |

### B. Change History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-10-11 | Project maintainer and Codex | Initial approved planning specification for LEXI. |
| 1.1 | 2026-10-11 | Project maintainer and Hermes | Authorized implementation (D-001); adopted the reference visual language without its information architecture (D-002); corrected the dark-mode derivation rule (D-003); adopted `motion` for micro-animations (D-004). |
| 1.2 | 2026-10-11 | Project maintainer and Hermes | Split the Dashboard from the Inbox and fixed the navigation (D-005); deferred CSV migration until the real file is available (D-006); adopted self-hosted Noto CJK families (D-007); adopted Lucide React for icons (D-008). |
| 1.3 | 2026-10-11 | Project maintainer and Hermes | Added the domain layer: versioned entity schemas, the relationship type registry, language-isolated review state and the backup envelope with reference integrity checks; adopted zod and vitest (D-009). |
| 1.4 | 2026-10-12 | Project maintainer and Hermes | Captured the real 17-column CSV shape and edge cases; LEXI-001 complete and Phase 2 unblocked (D-010). |
| 1.5 | 2026-10-12 | Project maintainer and Hermes | Resolved the four CSV mapping questions: extended the review status ladder (D-011), adopted diacritic pinyin with conversion on import (D-012), collocations become relationships with generated concepts (D-013), and the importer repairs nothing (D-014). |
| 1.6 | 2026-10-19 | Project maintainer and Claude | Audit fixes: review log store and schema version 2 (D-017), derived shared-character links (D-018), link placeholders and duplicate-entry guard in enrichment (D-019), enrichment prompt lists stored words (D-020), small-screen navigation (D-021). |
| 1.7 | 2026-10-19 | Project maintainer and Claude | Vocabulary table with side panel, grouping and per-word link graph (D-022); Hanken Grotesk body text and a viewport-pinned window (D-023). |
| 1.8 | 2026-10-19 | Project maintainer and Claude | Local profile and first-visit welcome, and the How LEXI works guide (D-024). |
| 1.9 | 2026-10-28 | Project maintainer and Claude | Optional accounts on self-hosted Postgres (D-031) and snapshot sync across devices (D-032). |
| 1.10 | 2026-11-25 | Project maintainer and Claude | Recorded the scheduler policy and revised it (D-033); paste a word list into a list, and review by tag (D-034). |
| 1.11 | 2026-11-25 | Project maintainer and Claude | Missing words from a pasted list go to the Inbox and join the list once enriched (D-035); HSK 3.0 is the reference standard (D-036). |
| 1.12 | 2026-11-25 | Project maintainer and Claude | Bundled HSK 3.0 word packs, due versus new counts, and a shared read cache (D-037). |
| 1.13 | 2026-12-04 | Project maintainer and Claude | Sync downloads go out as a gzip file so they are not compressed twice (D-032); LEXI asks the browser to keep its data (D-038). |
| 1.14 | 2026-12-14 | Project maintainer and Claude | Pinyin for Chinese example sentences and linked words, stored or generated (D-039). |
| 1.15 | 2026-12-14 | Project maintainer and Claude | Fill in Japanese and Korean for existing words, all or 100 at a time, with no duplicate examples or links (D-040). |
| 1.16 | 2026-12-16 | Project maintainer and Claude | Phone review focus mode, catch-up mode, recall rate on the Dashboard, and offline start with a service worker (D-041). |
| 1.17 | 2026-12-17 | Project maintainer and Claude | New cards alternate between own and word-pack words; "Learn 10 new words" adds to today's limit (D-042). |
