# LEXI

LEXI is a local-first multilingual vocabulary workspace for Chinese, Japanese, and Korean. Live data lives in IndexedDB, backups are versioned JSON, and enrichment happens through an explicit copy/paste boundary rather than a model API.

A [Nanashi Inventions](https://nanashi-inventions.vercel.app) product. Story and screenshots: [LEXI on Nanashi Inventions](https://nanashi-inventions.vercel.app/inventions/lexi).

## Table of Contents

- [Overview](#overview)
- [Project Structure](#project-structure)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
- [Deployment](#deployment)
- [Usage](#usage)
- [Status](#status)

## Overview

Four screens exist and run: the Dashboard, the Inbox, Enrich, and Vocabulary.

| Screen | State |
|---|---|
| `/inbox` | Real. Capture, edit, archive, restore, filter and batch-select, all persisted to IndexedDB. |
| `/enrich` | Real. Builds a prose prompt from your captures, validates the pasted JSON, previews the change, applies it in one transaction. |
| `/vocabulary` | Real. Every concept with its Chinese, Japanese and Korean entries; filter by language, tag or text; edit concepts and entries. |
| `/relationships` | Real. Typed links with the registry's symmetry, direction and self-link rules enforced; add, filter, note, remove and restore. Paired types keep both sides in step. |
| `/` Dashboard | **Still invented numbers.** See below. |

The Dashboard reads `lib/placeholder-data.ts`, so its review chart, `+24%`, due count, coverage, review debt and list stack are all fabricated. They stay fabricated until the deterministic scheduler (BACKLOG LEXI-021) and user lists (LEXI-020) exist. Every other screen reads real local records.

Not built: the 17-column CSV importer, JSON backup and restore, the review queue, and user-curated lists. The rail still links to `/review`, `/lists` and `/transfer`, none of which exist yet.

## Project Structure

```
lexi/
├── app/
│   ├── layout.tsx        # Fonts, metadata, theme bootstrap
│   ├── globals.css       # Tailwind import plus token-driven component classes
│   ├── page.tsx          # Dashboard
│   ├── inbox/page.tsx    # Inbox
│   ├── enrich/page.tsx   # Enrichment: prompt, paste, preview, apply
│   ├── vocabulary/page.tsx  # Browsing and editing concepts and entries
│   └── relationships/page.tsx  # Browsing, adding and editing typed links
├── components/
│   ├── DatabaseProvider.tsx  # Opens the IndexedDB connection for the client tree
│   ├── shell/            # AppShell, PillNav, IconRail, ThemeToggle
│   ├── dashboard/        # ReviewActivityCard, CoverageCard
│   ├── inbox/            # InboxScreen, CaptureRow, useCaptureInbox
│   ├── enrich/           # EnrichmentScreen
│   ├── vocabulary/       # VocabularyScreen, ConceptCard
│   ├── relationships/    # RelationshipsScreen
│   └── ui/               # Card, Icon, IconButton, Chip, ListCard, ProgressRow,
│                         # RankedRow, SegmentedPills, ReviewActivityChart
├── domain/               # Pure TypeScript, no UI or storage imports
│   ├── entities.ts       # Concept, LanguageEntry, Example, Relationship, ReviewState,
│   │                     # CaptureItem, List, ListMembership, LegacyFieldSet
│   ├── relationships.ts  # Type registry with symmetry and inverse rules
│   ├── review.ts         # Language-isolated review state and the status ladder
│   ├── enrichment.ts     # Enrichment prompt text and response validator
│   ├── pinyin.ts         # Numbered-tone to diacritic conversion
│   ├── backup.ts         # Versioned JSON envelope and reference integrity
│   ├── errors.ts         # Error codes from TSD.md §7.2
│   ├── ids.ts
│   └── language.ts
├── application/          # Use cases over the repository interfaces
│   ├── repositories.ts
│   ├── capture.ts
│   ├── enrichment.ts
│   ├── vocabulary.ts
│   ├── relationships.ts
│   └── version.ts
├── infrastructure/
│   └── indexeddb/        # schema.ts, database.ts (the only IndexedDB code)
├── tests/
│   ├── fixtures/         # Vocabulary fixtures and the legacy CSV + SHAPE.md
│   └── unit/             # 239 tests: domain, storage, use cases, and the screen UIs
├── lib/
│   ├── profile.ts        # Languages, local display name, greeting
│   └── placeholder-data.ts
├── tokens.css            # Design tokens, light and dark
├── DESIGN.md             # Visual source of truth
├── TSD.md                # Technical specification and decision log
├── BACKLOG.md            # Ordered work items
└── AGENTS.md             # Project rules
```

## Tech Stack

| Technology | Version | Purpose |
|-----------|---------|---------|
| Next.js | 16.4.0 | Application framework, App Router. |
| React | 19.3.0 | UI runtime. |
| TypeScript | 5.9.3 | Implementation language, strict mode. |
| Tailwind CSS | 4.3.3 | Layout and spacing utilities. |
| motion | 14.1.0 | Micro-animations, driven by the motion tokens. |
| lucide-react | 1.55.0 | Icon set, wrapped in `components/ui/Icon.tsx`. |
| zod | 4.6.6 | Domain validation with field-level paths. |
| vitest | 5.0.4 | Domain, storage, use-case and component tests. |
| fake-indexeddb | 6.2.5 | Isolated IndexedDB databases in tests. |
| Bricolage Grotesque | via `next/font` | Display text (titles, figures), Latin only. |
| Hanken Grotesk | via `next/font` | Body text, Latin only. |
| System CJK fonts | browser-provided | Chinese, Japanese and Korean. No CJK webfonts are loaded (TSD.md D-015). |
| IndexedDB | browser-provided | Live data store, reached only through `application/repositories.ts`. |

## Getting Started

```bash
npm install
npm run dev        # http://localhost:3000
```

Other scripts:

```bash
npm run build      # production build
npm start          # serve the production build
npm run typecheck  # tsc --noEmit
npm test           # vitest run
npm run clean      # delete .next
npm run fresh      # clean, then build
```

The UI audit for this project lives outside the repository:

```bash
python3 ~/brain/skills/vibe-web-baseline/scripts/audit.py .
```

### Troubleshooting

**`Module not found: Can't resolve '@vercel/turbopack-next/internal/font/google/font'`**

Turbopack rewrites `next/font/google` to that internal module at compile time. The error means `.next` holds a font manifest from a different build than the code currently in `app/layout.tsx`, so the alias no longer resolves. It is a cache problem, not a missing dependency: nothing in `node_modules/next` refers to that path.

```bash
npm run clean
```

That clears it. It happens when `app/layout.tsx` changes its font configuration while a `.next` directory is reused, or when a build or dev run is interrupted. Next 16 shares `.next` between `next dev` and `next build`, so a stale directory can affect either.

## Deployment

Deploys to Vercel. Without environment variables LEXI runs entirely in the browser, as it always has. Optional accounts (TSD D-031) need Postgres; set these in the Vercel project (Settings → Environment Variables), using `.env.example` as the template:

| Variable | Value |
|---|---|
| `DATABASE_URL` | The pooled `lexi_app` URL with `sslmode=verify-full` and no `sslrootcert` path |
| `PGSSLROOTCERT` | The full PEM text of the database CA (a file path works locally) |
| `LEXI_SIGNUP_CODE` | When set, creating an account needs this code. Set it on any public URL: without it anyone can register and store up to 16 MB per account in your database |

Create or update the tables before deploying code that needs them. Migrations run as `lexi_owner` over the SSH tunnel, never through the pooler:

```bash
db-tunnel -d
npm run db:migrate   # applies server/migrations/*.sql once each, using DIRECT_URL from .env.local
```

Log in and sign-up check `lexi.auth_attempts` (migration `003_auth_attempts.sql`) on every request, so deploying that code before the migration has run makes them answer 503 until it does. The per-address limits read `x-real-ip` / `x-forwarded-for`; Vercel sets these, but a self-hosted container must sit behind a proxy that overwrites them.

The pooler port must be reachable from Vercel, which has no fixed egress IP, so the database host's firewall has to allow it from anywhere (the pooler only accepts the app roles).

`output: "standalone"` is deliberately **not** applied to Vercel builds. Vercel does its own output tracing, and enabling standalone output alongside it makes Next 16 fail during the post-build packaging step on Vercel's side even when the build itself succeeds. `next.config.ts` therefore enables standalone only when `DOCKER_BUILD=1`, which the Dockerfile sets for the container build.

### Docker

Build and run the containerized application using the multi-stage Dockerfile:

```bash
docker build -t lexi .
docker run -p 3000:3000 lexi
```

Then visit `http://localhost:3000`.

Two consequences worth understanding before pointing anyone at a URL:

1. **Every browser has its own database.** IndexedDB is per browser profile, so a deployed instance starts empty in each browser. To see the same words on several devices, log in to the same account on each (the cloud button in the header): signed-in devices sync through the server (TSD D-032). Signed out, nothing leaves the browser.
2. **There is no backup or restore yet** (BACKLOG LEXI-006 and LEXI-007). On one machine that is survivable, because the data stays put. On a deployment it means a visitor who clears site data, or switches browser, loses everything with no way to export it. Treat a public deployment as a demo until backup and restore exist.

`/` currently renders fabricated review figures. Deploying as-is shows a visitor invented numbers. Either build LEXI-021 and LEXI-020 first, or accept that the Dashboard is a mockup.

## Usage

The MVP workflow the application is being built toward:

| Step | State |
|---|---|
| 1. Capture Chinese vocabulary in the Inbox. | Works and persists. |
| 2. Generate an enrichment prompt for a batch. | Works. The prompt is plain prose, not JSON (TSD.md D-016). |
| 3. Run it externally, then paste the JSON back. | Works, with field-level validation before anything is written. |
| 4. Edit Chinese, Japanese and Korean entries with examples each. | Works. Multiple examples per language, ordered. |
| 5. Browse typed relationships in list and card views. | Works. `/relationships` filters by type, concept and text; links are added, noted, removed and restored, and a paired type can never drift out of step. |
| 6. Review each language on its own schedule. | Not built. Needs the scheduler, LEXI-021. |
| 7. Export and restore a complete JSON backup. | Not built. The envelope and validator exist in `domain/backup.ts`; no screen uses them. |
| 8. Migrate the legacy 17-column CSV. | Not built. Its shape and mapping decisions are settled in `tests/fixtures/legacy-csv/SHAPE.md`. |

## Status

Read [BACKLOG.md](BACKLOG.md) for the ordered work and its progress table, and [TSD.md](TSD.md) §11 for the decisions behind it. The ones worth knowing before contributing:

- The Dashboard and the Inbox are separate screens (D-005).
- CSV migration is deferred until the real 17-column file exists, because the header mapping must not be invented (D-006).
- CJK webfonts are not loaded; the system fonts are used instead, which took the build from 15 MB to 1 MB (D-015).
- The enrichment prompt is prose and only the response is JSON (D-016).

Update, in order to run pipeline
