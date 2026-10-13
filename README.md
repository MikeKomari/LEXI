# LEXI

LEXI is a local-first multilingual vocabulary workspace for Chinese, Japanese, and Korean. Live data belongs in IndexedDB, backups are versioned JSON, and enrichment happens through an explicit copy/paste boundary rather than a model API.

## Table of Contents

- [Overview](#overview)
- [Project Structure](#project-structure)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
- [Usage](#usage)
- [Status](#status)

## Overview

The application is scaffolded and runs. Two screens exist: the Dashboard and the Inbox. Both are built on the design system in [DESIGN.md](DESIGN.md), which takes its values from `tokens.css`.

Everything the screens display currently comes from `lib/placeholder-data.ts`, because the IndexedDB repository layer does not exist yet. No capture is saved between reloads and no review state is computed. The two workflows that need real input, the 17-column CSV migration and batch enrichment, are not built.

## Project Structure

```
lexi/
├── app/
│   ├── layout.tsx        # Fonts, metadata, theme bootstrap
│   ├── globals.css       # Tailwind import plus token-driven component classes
│   ├── page.tsx          # Dashboard
│   ├── inbox/page.tsx    # Inbox
│   └── enrich/page.tsx   # Enrichment: prompt, paste, preview, apply
├── components/
│   ├── DatabaseProvider.tsx  # Opens the IndexedDB connection for the client tree
│   ├── shell/            # AppShell, PillNav, IconRail, ThemeToggle
│   ├── dashboard/        # ReviewActivityCard, CoverageCard
│   ├── inbox/            # InboxScreen, CaptureRow, useCaptureInbox
│   ├── enrich/           # EnrichmentScreen
│   └── ui/               # Card, Icon, IconButton, Chip, ListCard, ProgressRow,
│                         # RankedRow, SegmentedPills, ReviewActivityChart
├── domain/               # Pure TypeScript, no UI or storage imports
│   ├── entities.ts       # Concept, LanguageEntry, Example, Relationship, ReviewState,
│   │                     # CaptureItem, List, ListMembership, LegacyFieldSet
│   ├── relationships.ts  # Type registry with symmetry and inverse rules
│   ├── review.ts         # Language-isolated review state and the status ladder
│   ├── enrichment.ts     # Enrichment prompt payload and response validator
│   ├── pinyin.ts         # Numbered-tone to diacritic conversion
│   ├── backup.ts         # Versioned JSON envelope and reference integrity
│   ├── errors.ts         # Error codes from TSD.md §7.2
│   ├── ids.ts
│   └── language.ts
├── application/
│   ├── repositories.ts   # Repository interfaces the domain and UI depend on
│   ├── capture.ts        # Capture use cases over the repository
│   ├── enrichment.ts     # Prompt building, preview and transactional apply
│   └── version.ts
├── infrastructure/
│   └── indexeddb/        # schema.ts, database.ts (the only IndexedDB code)
├── tests/
│   ├── fixtures/         # Vocabulary fixtures and the legacy CSV + SHAPE.md
│   └── unit/             # 184 tests: domain, storage, use cases, and the Inbox and Enrich UIs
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
| vitest | 5.0.4 | Domain and storage tests. |
| fake-indexeddb | 6.2.5 | Isolated IndexedDB databases in tests. |
| Noto Sans SC / JP / KR | via `next/font` | CJK text. Self-hosted, roughly 14 MB. |
| IndexedDB | browser-provided | Live data store. Repository boundary built; not yet wired to the screens. |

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
```

```bash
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

If it returns after a clean build, the font configuration itself is the problem rather than the cache. `app/layout.tsx` loads Urbanist plus three self-hosted CJK families; see TSD.md D-007 for why, and DESIGN.md §2 for the fallback stacks if you want to drop the webfonts.

## Usage

The MVP workflow the application is being built toward:

1. Capture Chinese vocabulary in the Inbox.
2. Select a batch and generate an enrichment prompt.
3. Run that prompt in an external tool if you want to, then paste the JSON back for validation.
4. Edit Chinese, Japanese, and Korean entries with multiple examples each.
5. Browse typed relationships in list and card views.
6. Review each language on its own schedule.
7. Export and restore a complete JSON backup.
8. Migrate the legacy 17-column CSV once the real file is available.

Steps 3, 4, 5, 6, 7 and 8 are not built. Step 1 works on screen but does not persist.

## Status

Read [BACKLOG.md](BACKLOG.md) for the ordered work and [TSD.md](TSD.md) §11 for the decisions behind it. The three decisions worth knowing before contributing:

- The Dashboard and the Inbox are separate screens (D-005).
- CSV migration is deferred until the real 17-column file exists, because its header mapping must not be invented (D-006).
- CJK text uses self-hosted Noto families, which is why the build carries about 14 MB of fonts (D-007).
