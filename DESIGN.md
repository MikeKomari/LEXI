# DESIGN.md

LEXI's design language. The values below are LEXI's own and live in `tokens.css`. Use the tokens everywhere; never hardcode hex values, font names, sizes or durations in components.

---

## 1. Visual Theme & Feel

- **Mood:** soft, friendly, calm. A frosted-glass notebook, not a corporate dashboard.
- **Personality:** personal and multilingual. The dashboard greets the reader by name, in Chinese, Japanese, Korean or English, and every count is broken down per language.
- **Density:** medium-airy. Generous padding inside cards, clear gaps between cards, never cramped.
- **Overall look:** a large rounded app window floating on a lilac-to-rose backdrop with a warm peach glow low on the left. Everything inside is made of rounded, softly translucent cards.
- **One strong colour:** nearly all UI is pastel. A single deep plum (`--color-action`) is reserved for the *active* or *primary* thing in each area: the current tab, the current rail item and primary buttons. The logo is the one exception to the palette: it keeps Nanashi Indigo and Star Gold (see Logo below).

## 2. Design Tokens

### Colors

| Token | Role | Light |
|---|---|---|
| `--color-bg-gradient-start` | Backdrop gradient, top-left (lilac) | `#dcd0f6` |
| `--color-bg-gradient-end` | Backdrop gradient, bottom-right (rose) | `#fad3dd` |
| `--color-bg-glow` | Warm radial glow, bottom-left of the backdrop | `#fde0d0` |
| `--color-app-shell` | App window surface (translucent) | `#f6f2f7` |
| `--color-surface` | Card surface | `#fbf8fa` |
| `--color-surface-inset` | Inset panels inside cards | `#f4eff5` |
| `--color-surface-pill` | Inactive pills, icon buttons, chips | `#ffffff` |
| `--color-surface-pill-muted` | Neutral tracks, muted pills | `#ebe5ec` |
| `--color-ink` | Primary text (plum-black) | `#1e1424` |
| `--color-ink-muted` | Secondary and helper text; 6.2:1 on the inset surface | `#605566` |
| `--color-action` | Active tab and rail item, primary buttons, ranked bars | `#46285a` (plum) |
| `--color-logo-mark` / `-star` / `-keyline` | The logo only: Nanashi Indigo tile, Star Gold sparkle, violet keyline in dark mode (transparent in light) | `#4b0082` / `#ffc857` / `transparent` |
| `--color-on-action` | Text and icons on `--color-action` | `#ffffff` |
| `--color-on-accent` | Text on a pastel accent fill (the Review tab's due count) | `#1e1424` |
| `--color-track` | Neutral progress track | `#e2dbe3` |
| `--color-accent-lavender` | Chinese series, cool progress fill, avatar | `#d5cbfa` |
| `--color-accent-lavender-strong` | Check badge tint, stronger cool fills | `#c3b6f5` |
| `--color-accent-lavender-soft` | Cool progress track, soft cool surfaces | `#f7f3ff` |
| `--color-accent-pink` | Japanese series, warm progress fill, due-count badge | `#fbc4d2` |
| `--color-accent-pink-strong` | Korean series | `#f3a9c0` |
| `--color-accent-pink-soft` | Warm progress track | `#fff4f7` |
| `--color-slot` | Empty slot or placeholder tile | `#fdd0dc` |
| `--color-icon-tile-warm` | `again` rating, warning tiles | `#fdd2d6` |
| `--color-success` | Completed-check badge tint | `#d5cbfa` |
| `--color-card-warm-a-from` / `-to` | Card tint A (rose) | `#fff2f8` to `#fcc9d8` |
| `--color-card-cool-from` / `-to` | Card tint B (lilac) | `#ece6fd` to `#dcd2fb` |
| `--color-card-warm-b-from` / `-to` | Card tint C (peach) | `#fff0ea` to `#fdd3c7` |
| `--color-card-violet-from` / `-to` | Card tint D (mauve) | `#c3a5d6` to `#dcbde3` |
| `--color-stat-bubble-from` / `-to` | Floating stat bubble on the review chart | `#fff0f6` to `#f3c1d2` |
| `--color-lesson-panel-from` / `-to` | Tinted panel behind expanded sub-lists | `#ece6f8` to `#faf0f6` |
| `--color-focus-ring` | Keyboard focus outline | `#7b3fa8` |
| `--color-danger` | Destructive actions and errors | `#b4234a` |
| `--shadow-card` | Soft window elevation | `0 8px 32px rgba(120, 100, 150, 0.12)` |
| `--shadow-float` | Floating bubble, floating capture button | `0 12px 28px rgba(0, 0, 0, 0.18)` |

**Dark mode** applies under `[data-theme="dark"]`. Do **not** derive dark values by subtracting lightness: these pastels sit near 98% lightness, so a uniform reduction produces neon and breaks the §8 rule against saturated colours. Instead:

- **Hue is preserved** for every accent and card gradient.
- **Saturation is capped** (0.50–0.60 for fills) so accents stay soft.
- **Lightness is set per role, not shifted uniformly:** accent fills land at 0.62–0.72; card gradients at 0.24–0.46.
- **Near-white "soft" tokens invert.** `--color-accent-*-soft`, `--color-lesson-panel-*` and `--color-stat-bubble-*` are tracks and backdrops in light mode, so in dark mode they become near-dark tints, not darker pastels.
- **The action colour flips** to a pale lilac with dark plum text, so the active element is still the strongest contrast on screen.
- Shadows darken (`--shadow-card` 0.12 → 0.40 alpha, `--shadow-float` 0.18 → 0.55) because elevation on a dark surface needs more opacity, not less.

| Token | Light | Dark |
|---|---|---|
| `--color-bg-gradient-start` / `-end` | `#dcd0f6` / `#fad3dd` | `#1c1529` / `#2b1a2a` |
| `--color-bg-glow` | `#fde0d0` | `#3a2230` |
| `--color-app-shell` | `#f6f2f7` | `#221b2c` |
| `--color-surface` | `#fbf8fa` | `#2a2235` |
| `--color-surface-inset` | `#f4eff5` | `#322940` |
| `--color-surface-pill` | `#ffffff` | `#3a3048` |
| `--color-surface-pill-muted` | `#ebe5ec` | `#2e2639` |
| `--color-ink` | `#1e1424` | `#ffffff` |
| `--color-ink-muted` | `#605566` | `#a197ab` |
| `--color-action` | `#46285a` | `#e6d6f5` |
| `--color-on-action` | `#ffffff` | `#2a1636` |
| `--color-on-accent` | `#1e1424` | `#2a1636` |
| `--color-track` | `#e2dbe3` | `#41374d` |
| `--color-accent-lavender` | `#d5cbfa` | `#8184da` |
| `--color-accent-lavender-strong` | `#c3b6f5` | `#6468d8` |
| `--color-accent-lavender-soft` | `#f7f3ff` | `#242742` |
| `--color-accent-pink` | `#fbc4d2` | `#db94ab` |
| `--color-accent-pink-strong` | `#f3a9c0` | `#d8799c` |
| `--color-accent-pink-soft` | `#fff4f7` | `#402632` |
| `--color-slot` | `#fdd0dc` | `#d47d9c` |
| `--color-icon-tile-warm` | `#fdd2d6` | `#cf6e76` |
| `--color-success` | `#d5cbfa` | `#7d7fd4` |
| `--color-card-warm-a-from` / `-to` | `#fff2f8` / `#fcc9d8` | `#502b49` / `#79344d` |
| `--color-card-cool-from` / `-to` | `#ece6fd` / `#dcd2fb` | `#2b2e50` / `#2f336f` |
| `--color-card-warm-b-from` / `-to` | `#fff0ea` / `#fdd3c7` | `#4f3028` / `#74402f` |
| `--color-card-violet-from` / `-to` | `#c3a5d6` / `#dcbde3` | `#674374` / `#874f92` |
| `--color-stat-bubble-from` / `-to` | `#fff0f6` / `#f3c1d2` | `#562e49` / `#9e4c69` |
| `--color-lesson-panel-from` / `-to` | `#ece6f8` / `#faf0f6` | `#2a2a46` / `#543857` |
| `--color-focus-ring` | `#7b3fa8` | `#d9b8ff` |

### Typography

| Token | Role | Value |
|---|---|---|
| `--font-display` | Greetings, page titles, card titles, stat figures | `"Bricolage Grotesque", system-ui, sans-serif` |
| `--font-body` | Everything else | `"Hanken Grotesk", system-ui, sans-serif` |
| `--font-cjk-zh` | Chinese entry text | PingFang SC, Hiragino Sans GB, Microsoft YaHei, Source Han Sans SC, Noto Sans SC |
| `--font-cjk-ja` | Japanese entry text | Hiragino Sans, Yu Gothic, Meiryo, Noto Sans JP |
| `--font-cjk-ko` | Korean entry text | Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR |

Bricolage Grotesque is loaded through `next/font` as a variable font with its optical-size (`opsz`) axis, so the same family sets tight at 40 px and open at 20 px. Hanken Grotesk (400, 500, 600) sets body text and stays legible at caption sizes. Both are Latin only and self-hosted at build time.

Neither family has Chinese, Japanese, or Korean glyphs, so CJK text uses the reader's own system fonts. **CJK webfonts are deliberately not loaded.** Self-hosting the three Noto families through `next/font` added 351 woff2 files and roughly 14 MB to the build, against about 900 KB of JavaScript, plus ~360 `@font-face` rules to parse — and it was the single largest cause of the app feeling slow. Every desktop operating system already ships a good CJK face, LEXI runs offline, and the tokens above name the native faces first, so the fallback chain costs nothing and renders natively. Noto stays at the end of each chain for machines that happen to have it. Latin text never falls back to a CJK family.

Size and weight are tokens too; components must not inline raw px values or weight numbers.

| Token | Role | Value |
|---|---|---|
| `--text-page-title` | Page title, dashboard greeting | `40px`, weight `--weight-regular`, tracking `-0.01em` |
| `--text-stat` | Big figures — due counts, percentages | `30px`, weight `--weight-light` |
| `--text-card-title` | Card title — "Review activity", "Next up" | `20px`, weight `--weight-medium` |
| `--text-course-title` | Titled rows and tinted cards | `18px`, weight `--weight-medium`, `--leading-tight` |
| `--text-body` | Body copy and CJK entries | `14px`, weight `--weight-regular`, `--leading-normal` |
| `--text-label` | Chips, buttons, tabs | `13px`, weight `--weight-medium` |
| `--text-caption` | Helper line under titles | `12px`, weight `--weight-regular`, `--color-ink-muted` |

Line height is a token because CJK needs more of it than Latin: use `--leading-cjk` (`1.8`) for Chinese, Japanese, and Korean entry text and `--leading-normal` elsewhere.

### Performance constraint on depth

Cards are translucent, but **cards do not use `backdrop-filter`**. Blurring on the app window, the rail *and* every card meant several live blur passes per frame, which made list and typing interactions visibly laggy. Glass is kept on the window and the rail, where it reads against the backdrop; cards keep their translucent surface and inner highlight so the backdrop still shows through, but skip the blur pass.

Two related rules: the backdrop is a fixed layer rather than `background-attachment: fixed`, which would repaint the viewport on every scroll; and long lists use `content-visibility: auto` per row.

### Shape

| Token | Value |
|---|---|
| `--radius-shell` | `32px` |
| `--radius-card` | `24px` |
| `--radius-inner` | `16px` |
| `--radius-pill` | `999px` |
| `--blur-glass` | `blur(20px)` via `backdrop-filter` on the window and rail only |

### Spacing and layout tokens

| Token | Value | Role |
|---|---|---|
| `--space-1` … `--space-12` | `4px` … `48px` | The only spacing steps; no arbitrary gaps. |
| `--shell-padding` | `20px` | Gap between the app window edge and its content. |
| `--gutter` | `16px` | Gap between cards in a grid. |
| `--card-padding` | `20px` | Inner padding of every card. |
| `--rail-width` | `56px` | Left icon rail width. |
| `--topbar-height` | `56px` | Top bar height. |
| `--content-max` | `1440px` | Max width of the app window. |

Breakpoints are not CSS custom properties (media queries cannot read them); keep them in the Tailwind config only: `sm 640`, `md 768`, `lg 1024`, `xl 1280`.

### Motion tokens

| Token | Value | Role |
|---|---|---|
| `--motion-fast` | `150ms` | Hover, pressed, small state flips. |
| `--motion-base` | `220ms` | Pill slides, accordion. |
| `--motion-slow` | `300ms` | Shell mount, theme cross-fade, card entry. |
| `--ease-standard` | `cubic-bezier(0.22, 1, 0.36, 1)` | Default ease for every transition. |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | Reserved for drag-and-drop snapping. |

---

## 3. Layout

### App shell (desktop)

- One large **rounded window** centred on the full-bleed backdrop, with a soft diffuse shadow. Backdrop visible on all sides. From the md breakpoint the window is pinned to the viewport and only the content scrolls inside it.
- **Top bar** inside the window:
  - Left: the **LEXI mark** — the 宀 roof of 字 ("character") over a gold four-point sparkle, cut out of a Nanashi Indigo tile (`components/brand/LexiMark.tsx`).
  - Centre: **pill tabs** — Dashboard, Inbox, Vocabulary, Review. The active tab is a plum pill with white text; inactive tabs are white pills. The Review tab carries a small pink **due-count badge** when cards are due.
  - Right: a search icon button and the circular profile avatar (initials). There is no notification bell; a local-only app has nothing else to notify about.
- **Left icon rail:** a narrow glass column of icon-only links (Inbox, Enrich, Vocabulary, Relationships, Review, Lists, Import and export, How LEXI works). The active item sits on a plum rounded tile. At the bottom: the light/dark toggle, then the plum `+` **New capture** button.
- **Page title** sits below the top bar, left-aligned with the content.
- **Content area:** card grid.

### Dashboard grid

- Roughly a **2/3 + 1/3 split**.
  - Left 2/3: **Review activity** chart on top; below it **Language coverage** and **Review debt** side by side.
  - Right 1/3: **Next up**, a stack of tinted cards (Review, Enrich, Vocabulary, and "New here?" while the vocabulary is empty).

### Responsive behavior

- **Mobile:** cards restack into a single column and the page scrolls normally.
- The rail is hidden below md. The pill tabs gain Enrich and Links, and a floating plum `+` button replaces the rail's New capture.

## 4. Shape Language & Depth

- **Everything is rounded.** Large radius on the window, medium-large on cards, pill-shaped buttons, tabs, chips and progress bars. Avatars are circles.
- **Frosted surfaces:** the window and rail blur the backdrop; cards are translucent with a soft white inner highlight.
- **Elevation is subtle:** soft, wide, low-opacity shadows only. Separation comes from surface tint, not outlines.
- **Nested surfaces:** inset panels inside cards (progress bars sit on an inset panel in Language coverage).
- **Floating elements:** the review chart's stat bubble and the mobile capture button sit above the surface with `--shadow-float`.

## 5. Components

### Pill tabs and segmented groups

- Pills with small gaps. Active = plum fill + white text, sliding between items with a shared `layoutId`. Inactive = white fill + ink text. The same pattern drives Week / Month / Year and the language filters.

### Icon button

- Circular or rounded-square, light fill, centred line icon. The active state flips to the plum action fill.

### Icons

- **Lucide React**, named imports only, through the `Icon` wrapper that holds the defaults. The logo is not an icon: it is `LexiMark`, drawn from the master artwork in `brand/` (rules in `brand/GUIDELINES.md`). Below 40 px it switches to the small-size cut.
- Sizes: 16 inline with small text, 20 default, 24 for primary navigation. Stroke 1.5 beside regular text, 2 beside semibold.
- Icons inherit `currentColor`. Hover, active and disabled states come from colour and opacity, never from swapping assets.
- Icon-only buttons carry an `aria-label`; an icon next to a visible label is decorative and stays `aria-hidden`.

### Card

- Rounded, translucent surface. Header row: title + muted subtitle on the left, control (pill group or select) on the right. Body below.

### Review activity chart

- One series per language — Chinese `--color-accent-lavender`, Japanese `--color-accent-pink`, Korean `--color-accent-pink-strong` — never a combined total (TSD §4.5). Minimal axes, no gridlines.
- A **stat bubble** (gradient tint, big figure, small caption) shows today's reviews and due count.

### Progress row

- Label left, value right, bar beneath. Track is a light inset pill; the fill is a pastel gradient pill.

### Ranked row (Review debt)

- Language chip, label, thin plum bar on a neutral track, large percentage on the right. One row per language.

### Tinted card (Next up)

- Full-width, large radius, **tinted gradient** (rose, lilac, peach, mauve down the stack).
- Title + one-line description; bottom row has a plum action pill with a trailing arrow on the left and a white count chip on the right.

### Primary button

- Plum pill, white text, optional trailing arrow. Compact padding. This is the only heavy-contrast button style.

### Avatar

- Circular, initials on a lavender fill. LEXI has no accounts, so there is only ever the local reader's avatar.

## 6. Interaction & Motion

- Hover on interactive pills: `scale 1.02`. Pressed: `scale 0.97`.
- Tab, period and rail switches: the plum fill **slides** to the new selection rather than snapping.
- Cards: gentle fade and translate-up on first load, staggered.
- Accordion: smooth height transition; chevron rotates.
- Light/dark toggle: cross-fade of surfaces and backdrop.
- Keep motion soft and short (150–300 ms), eased, never bouncy or flashy.

### Motion library

Micro-animations are built with [`motion`](https://motion.dev). Rules:

- Only `transform` and `opacity` animate. Never animate `width`, `height`, `top`, or `left`; drive accordion height with `AnimatePresence` so it stays a transform-time operation.
- Durations and easings come from the motion tokens. Do not inline raw millisecond values.
- Shared-layout transitions (the sliding active pill, the sliding rail tile) use one `layoutId` each so the element moves rather than two elements cross-fading.
- `prefers-reduced-motion: reduce` must cancel every transform and keep an opacity-only cross-fade.
- Every animated surface is a client component (`'use client'`); prefer animating leaf components over the shell.

| Element | Animation | Token |
|---|---|---|
| App window on mount | fade + `translateY(10px)` | `--motion-slow` |
| Cards on mount | staggered fade/translate-up, 50 ms apart | `--motion-base` |
| Active tab / period pill | `layoutId` slide | `--motion-base`, `--ease-standard` |
| Active rail tile | `layoutId` slide | `--motion-base`, `--ease-standard` |
| Pill hover / pressed | `scale 1.02` / `scale 0.97` | `--motion-fast` |
| Accordion expand | `AnimatePresence` height, chevron rotate | `--motion-base` |
| Theme toggle | surface + backdrop cross-fade | `--motion-slow` |

## 7. Content Style

- Warm, plain microcopy. The greeting rotates through Chinese, Japanese, Korean and English ("こんばんは、Mike", with "Japanese · Good evening, Mike" beneath).
- Short card titles, one-line muted descriptions ("Ratings per day, one line per language").
- Numbers shown big and clean, always per language.
- Say what the next step is ("Chinese first: 12 Chinese cards are waiting.").

## 8. Do's and Don'ts

**Do**
- Use one plum element per area to show "active" or "primary".
- Keep all radii large and consistent; use pills for anything clickable and compact.
- Let the backdrop show through translucent surfaces.
- Alternate warm and cool tints across repeated cards.
- Break every count down by language.
- Keep charts minimal: no gridlines, no heavy axes.

**Don't**
- Don't use pure black fills; strong fills are `--color-action`.
- Don't use sharp corners, hard borders, or heavy shadows.
- Don't add more than one high-contrast button style.
- Don't use saturated or neon colours; all accents stay soft and pastel.
- Don't fill cards edge to edge with dense text; keep padding generous.
- Don't introduce colours or fonts outside the tokens above.

## 9. Agent Prompt Guide

> "Build the UI following DESIGN.md. Use the CSS variables from `tokens.css` for every colour, font, size, radius, shadow and duration; do not hardcode values. Keep the layout (rounded glass window on the lilac-to-rose backdrop, pill tabs, left icon rail, 2/3 + 1/3 card grid) and the component patterns in §5, and map screens per §10. Use the plum `--color-action` fill for the single active or primary element in each area. Animate with `motion` per §6. Support light and dark themes via `[data-theme]`."

---

## 10. LEXI Screen Map

### 10.1 Navigation

| Tab | Screen contents |
|---|---|
| **Dashboard** | Greeting, review activity chart, language coverage, review debt, Next up |
| **Inbox** | Chinese-first capture list and composer (LEXI-012) |
| **Vocabulary** | Concept table with a detail panel and per-word link graph (LEXI-016, LEXI-019, TSD D-022) |
| **Review** | Due queue, one language at a time (LEXI-022); the tab shows the total due count |

Relationships, Enrich, Lists (LEXI-020), Import and export (LEXI-006, LEXI-007, LEXI-009, LEXI-010) and the guide are reached from the left rail. The rail's `+` button is **New capture**: it opens the Inbox and focuses the composer. It is LEXI's only global create action.

### 10.2 Component use

| Component | LEXI use |
|---|---|
| Review activity chart | Ratings per day, one series per language (TSD §4.5). |
| Stat bubble | Today's reviews and the due count. |
| Week / Month / Year pills | Chart range only. |
| Language coverage card | "Concepts with an entry" and "Entries reviewed at least once" for one language at a time, never an aggregate. |
| Review debt (ranked rows) | Share of each language's cards due now, one row per language with a language chip. |
| Next up (tinted cards) | The next useful step: Review, Enrich, Vocabulary, and the guide while the vocabulary is empty. |
| Review card | The current entry's prompt; the rating control is `again` / `hard` / `good` / `easy` (TSD §4.5), with `again` tinted `--color-icon-tile-warm`. |
| Avatar | The local profile only. There are no accounts and no social surface (TSD §2.2). |

### 10.3 Out of scope

Leaderboards, courses, video lessons, collaborative editing and cursors, and notification feeds are deferred in TSD §2.2 and in the BACKLOG deferred list. Building any of them is a product decision that must be recorded first (AGENTS.md rule 10).
