# DESIGN.md

Design reference for a learning-dashboard web app (extracted from 3 reference screens: Dashboard, Mobile/Components, Video Lesson).
Colors are sampled directly from the reference images. Typography is the closest match to the reference font. Always use the tokens below (defined in `tokens.css`); never hardcode hex values or font names in components.

---

## 1. Visual Theme & Feel

- **Mood:** soft, friendly, calm, modern. Premium "frosted glass" feel, not corporate or dense.
- **Personality:** encouraging and personal (greets the user by name, shows friends' scores, uses faces and photos).
- **Density:** medium-airy. Generous padding inside cards, clear gaps between cards, never cramped.
- **Overall look:** a large rounded app "window" floating on a gradient backdrop. Everything inside is made of rounded, softly translucent cards.
- **One high-contrast accent:** nearly all UI is soft and pastel, and the single strongest-contrast element (solid dark pill/button) is reserved for the *active* or *primary* thing on screen.

## 2. Design Tokens

> Values were sampled from the reference screens. Use the tokens everywhere; do not hardcode.

### Colors
| Token | Role | Value |
|---|---|---|
| `--color-bg-gradient-start` | Page backdrop gradient, start (top-left) | `#d7d3f9` (lavender) |
| `--color-bg-gradient-end` | Page backdrop gradient, end (bottom-right) | `#f7d8e3` (pink) |
| `--color-app-shell` | Main app window surface (translucent) | `#f5f3f8` |
| `--color-surface` | Card surface | `#faf8fa` |
| `--color-surface-inset` | Inset panels inside cards | `#f3f1f6` |
| `--color-surface-pill` | Inactive pills, icon buttons, chips | `#ffffff` |
| `--color-surface-pill-muted` | Inactive nav tabs, neutral tracks | `#e7e6e8` |
| `--color-ink` | Primary text, active pills, primary buttons, leaderboard bars | `#000000` |
| `--color-ink-on-dark` | Text/icons on ink surfaces | `#ffffff` |
| `--color-ink-muted` | Secondary / helper text | `#6f6e74` (was `#a8a8a9`, which failed WCAG AA at caption size) |
| `--color-track` | Neutral progress track (leaderboard) | `#dddcdc` |
| `--color-accent-lavender` | Series A ("Theory"), cool progress fill | `#ced0fe` |
| `--color-accent-lavender-strong` | Chart bars, check badge tint | `#c1c3ff` |
| `--color-accent-lavender-soft` | Cool progress track, soft cool surfaces | `#f6f7ff` |
| `--color-accent-pink` | Series B ("Practice"), warm progress fill | `#ffc5d8` |
| `--color-accent-pink-strong` | Lexicon series / chart line | `#f8b8d0` |
| `--color-accent-pink-soft` | Warm progress track | `#fff6fa` |
| `--color-slot` | Empty word slot in exercises | `#ffd2e2` |
| `--color-icon-tile-warm` | Locked/inactive lesson icon tile | `#ffd1d5` |
| `--color-card-warm-a-from` / `-to` | Course card gradient A (pink) | `#fff3fd` to `#ffcbde` |
| `--color-card-cool-from` / `-to` | Course card gradient B (lavender) | `#e7e9fd` to `#d9dbfc` |
| `--color-card-warm-b-from` / `-to` | Course card gradient C (peach-pink) | `#ffe9eb` to `#ffced0` |
| `--color-card-violet-from` / `-to` | Mobile accent card (violet-pink) | `#bda0c8` to `#d2b2d8` |
| `--color-stat-bubble-from` / `-to` | Floating "+24%" bubble | `#ffedf9` to `#edbdce` |
| `--color-lesson-panel-from` / `-to` | Expanded lesson sub-list panel | `#e6e6f6` to `#f8f0f9` |
| `--color-success` | Completed-check badge tint | `#cecffe` |
| `--shadow-card` | Soft card elevation | `0 8px 32px rgba(120, 100, 150, 0.12)` |
| `--shadow-float` | Dragged chip / floating bubble | `0 12px 28px rgba(0, 0, 0, 0.18)` |

**Dark mode:** the references only show the toggle, not a dark theme, so these values are derived (not sampled). Apply them under `[data-theme="dark"]`.

Derivation rule — do **not** derive dark values by subtracting lightness. These accents sit at ~98% lightness with high saturation, so a uniform lightness reduction produces neon (`#ffc5d8` → `#ff3d7d`, `#ced0fe` → `#4149fb`) and breaks the §8 rule against saturated colors. Instead:

- **Hue is preserved** for every accent and card gradient.
- **Saturation is capped** (0.50–0.60 for fills) so accents stay soft.
- **Lightness is set per role, not shifted uniformly:** accent fills land at 0.62–0.72; card gradients at 0.24–0.46.
- **Near-white "soft" tokens invert.** `--color-accent-*-soft`, `--color-lesson-panel-*` and `--color-stat-bubble-*` are tracks and backdrops in light mode, so in dark mode they become near-dark tints, not darker pastels.
- Shadows darken (`--shadow-card` 0.12 → 0.40 alpha, `--shadow-float` 0.18 → 0.55) because elevation on a dark surface needs more opacity, not less.

| Token | Light | Dark |
|---|---|---|
| `--color-bg-gradient-start` / `-end` | `#d7d3f9` / `#f7d8e3` | `#1d1a2e` / `#2a1f2e` |
| `--color-app-shell` | `#f5f3f8` | `#23202f` |
| `--color-surface` | `#faf8fa` | `#2b2838` |
| `--color-surface-inset` | `#f3f1f6` | `#332f42` |
| `--color-surface-pill` | `#ffffff` | `#3a3649` |
| `--color-surface-pill-muted` | `#e7e6e8` | `#2f2c3c` |
| `--color-ink` | `#000000` | `#ffffff` |
| `--color-ink-on-dark` | `#ffffff` | `#000000` |
| `--color-ink-muted` | `#6f6e74` | `#9a97a8` |
| `--color-track` | `#dddcdc` | `#3f3b4d` |
| `--color-accent-lavender` | `#ced0fe` | `#8184da` |
| `--color-accent-lavender-strong` | `#c1c3ff` | `#6468d8` |
| `--color-accent-lavender-soft` | `#f6f7ff` | `#242742` |
| `--color-accent-pink` | `#ffc5d8` | `#db94ab` |
| `--color-accent-pink-strong` | `#f8b8d0` | `#d8799c` |
| `--color-accent-pink-soft` | `#fff6fa` | `#402632` |
| `--color-slot` | `#ffd2e2` | `#d47d9c` |
| `--color-icon-tile-warm` | `#ffd1d5` | `#cf6e76` |
| `--color-success` | `#cecffe` | `#7d7fd4` |
| `--color-card-warm-a-from` / `-to` | `#fff3fd` / `#ffcbde` | `#502b49` / `#79344d` |
| `--color-card-cool-from` / `-to` | `#e7e9fd` / `#d9dbfc` | `#2b2e50` / `#2f336f` |
| `--color-card-warm-b-from` / `-to` | `#ffe9eb` / `#ffced0` | `#502b2e` / `#763235` |
| `--color-card-violet-from` / `-to` | `#bda0c8` / `#d2b2d8` | `#674374` / `#874f92` |
| `--color-stat-bubble-from` / `-to` | `#ffedf9` / `#edbdce` | `#562e49` / `#9e4c69` |
| `--color-lesson-panel-from` / `-to` | `#e6e6f6` / `#f8f0f9` | `#2a2a46` / `#543857` |

### Typography
| Token | Role | Value |
|---|---|---|
| `--font-display` | Greetings, page titles, card titles, stat figures | `"Urbanist", system-ui, sans-serif` |
| `--font-body` | Everything else | `"Hanken Grotesk", system-ui, sans-serif` (Urbanist read poorly at 12–14 px) |
| `--font-cjk-zh` | Chinese entry text | PingFang SC, Hiragino Sans GB, Microsoft YaHei, Source Han Sans SC, Noto Sans SC |
| `--font-cjk-ja` | Japanese entry text | Hiragino Sans, Yu Gothic, Meiryo, Noto Sans JP |
| `--font-cjk-ko` | Korean entry text | Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR |

Urbanist has no Chinese, Japanese, or Korean glyphs, so CJK text uses the reader's own system fonts. **CJK webfonts are deliberately not loaded.** Self-hosting the three Noto families through `next/font` added 351 woff2 files and roughly 14 MB to the build, against about 900 KB of JavaScript, plus ~360 `@font-face` rules to parse — and it was the single largest cause of the app feeling slow. Every desktop operating system already ships a good CJK face, LEXI runs offline, and the tokens above name the native faces first, so the fallback chain costs nothing and renders natively. Noto stays at the end of each chain for machines that happen to have it. Latin text never falls back to a CJK family.

Size and weight are tokens too; components must not inline raw px values or weight numbers.

| Token | Role | Value |
|---|---|---|
| `--text-page-title` | Page title — "Good morning, Ethan" | `40px`, weight `--weight-regular`, tracking `-0.01em` |
| `--text-stat` | Big stat — `57%`, `+24%` | `30px`, weight `--weight-light` |
| `--text-card-title` | Card title — "Performance Chart", "Student Progress" | `20px`, weight `--weight-medium` |
| `--text-course-title` | Titled rows and course-style cards | `18px`, weight `--weight-medium`, `--leading-tight` |
| `--text-body` | Body copy and CJK entries | `14px`, weight `--weight-regular`, `--leading-normal` |
| `--text-label` | Chips, buttons, tabs, durations | `13px`, weight `--weight-medium` |
| `--text-caption` | Helper line under titles | `12px`, weight `--weight-regular`, `--color-ink-muted` |

Line height is a token because CJK needs more of it than Latin: use `--leading-cjk` (`1.8`) for Chinese, Japanese, and Korean entry text and `--leading-normal` elsewhere.

Urbanist is the closest Google Fonts match to the rounded geometric sans in the references and is kept for display text. Load weights 300, 400, 500, 600. Body text uses Hanken Grotesk (400, 500, 600), which stays legible at caption sizes.

### Performance constraint on depth

Elevation is described below as "very subtle", and cards as translucent. Both still hold, but **cards do not use `backdrop-filter`**. Blurring on the app window, the rail *and* every card meant several live blur passes per frame, which made list and typing interactions visibly laggy. Glass is kept on the window and the rail, where it reads against the gradient backdrop; cards keep their translucent surface and inner highlight so the backdrop still shows through, but skip the blur pass.

Two related rules: the backdrop gradient is a fixed layer rather than `background-attachment: fixed`, which would repaint the viewport on every scroll; and long lists use `content-visibility: auto` per row.

### Shape (approximate, estimated from the images)
| Token | Value |
|---|---|
| `--radius-shell` | `32px` |
| `--radius-card` | `24px` |
| `--radius-inner` | `16px` |
| `--radius-pill` | `999px` |
| `--blur-glass` | `blur(20px)` via `backdrop-filter` on translucent surfaces |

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
| `--motion-base` | `220ms` | Pill slides, accordion, drag settle. |
| `--motion-slow` | `300ms` | Shell mount, theme cross-fade, card entry. |
| `--ease-standard` | `cubic-bezier(0.22, 1, 0.36, 1)` | Default ease for every transition. |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | Only for drag-and-drop snapping. |

---

## 3. Layout

### App shell (desktop)
- A single large **rounded container** (very large radius) centered on a full-bleed gradient backdrop, with a soft diffuse shadow underneath. Margin of backdrop visible on all sides.
- **Top bar** inside the shell:
  - Left: square app logo (dark rounded square with white glyph).
  - Center: **segmented pill navigation** (Dashboard / Speaking / Progress / Courses). Active tab is a solid dark pill with light text; inactive tabs are light pills with dark text.
  - Right: circular icon buttons (search, notifications with a small dot indicator when unread) and a circular user avatar.
- **Left icon rail** (vertical): a narrow floating pill containing icon-only buttons. The active icon sits in a solid dark rounded square. At the bottom of the rail sits a **light/dark mode toggle** (sun / moon), with the active mode highlighted.
- **Page title** sits below the top bar, left-aligned with the content area, large and friendly.
- **Content area:** card grid.

### Dashboard grid
- Roughly a **2/3 + 1/3 split**.
  - Left 2/3: a wide hero card (chart) on top; below it, two cards side by side (progress, leaderboard).
  - Right 1/3: a tall card containing a vertical stack of course cards.
- Consistent gutter between all cards; consistent inner padding in every card.

### Lesson page grid
- Roughly a **2/3 + 1/3 split**.
  - Left 2/3: one tall card containing the video player on top and an interactive exercise below.
  - Right 1/3: a vertical **accordion list** of lesson modules.

### Responsive behavior
- **Mobile:** the same cards are restacked into a single column. The top nav collapses into a compact header (avatar + name/email on the left, search and notification icon buttons on the right).
- The chart's period selector (Week / Month / Year) moves from the card header to a **bottom pill bar** on mobile.
- Course cards become a 2-column grid on tablet-ish widths, single column on phones.
- The left icon rail is hidden on mobile (replace with bottom navigation if needed).

## 4. Shape Language & Depth

- **Everything is rounded.** Large radius on the shell, medium-large on cards, fully pill-shaped on buttons, tabs, chips and progress bars. Avatars are circles. No sharp corners anywhere.
- **Glassmorphism / frosted surfaces:** cards are translucent with a subtle blur, so the gradient backdrop faintly shows through. Cards on tinted gradients get a soft white inner border/highlight.
- **Elevation is very subtle:** soft, wide, low-opacity shadows only. No hard drop shadows, no heavy borders. Separation comes from surface tint differences, not outlines.
- **Nested surfaces:** cards inside cards (e.g. progress bars sit on an inset lighter panel inside the Student Progress card).
- **Floating elements:** the stat tooltip ("+24%") and drag-and-drop word tiles appear to hover above the surface with a slightly stronger shadow.

## 5. Components

### Segmented pill nav / tab group
- Container of pills with small gaps. Active = solid dark fill + light text. Inactive = light fill + dark text. Same pattern reused for **Week / Month / Year** period toggles.

### Icon button
- Circular or rounded-square, light fill, centered line icon. Active state flips to solid dark with a light icon. Notification variant shows a tiny dot.

### Icons
- **Lucide React**, named imports only, through one wrapper that holds the defaults.
- Sizes: 16 inline with small text, 20 default, 24 for primary navigation. Stroke 1.5 beside regular text, 2 beside semibold.
- Icons inherit `currentColor`. Hover, active and disabled states come from color and opacity, never from swapping assets.
- Icon-only buttons carry an `aria-label`; an icon next to a visible label is decorative and stays `aria-hidden`.
- Outline by default. The active rail tile is marked by its dark tile, not by a filled glyph.

### Card
- Rounded, translucent surface. Header row: title + muted subtitle on the left, control (dropdown or expand icon) on the right. Body below.
- Card header controls: a **select pill** with a chevron ("Last Month ▾", "Last Week ▾") and a **square expand icon button** (fullscreen/expand arrows).

### Performance chart (hero card)
- Combination chart: **soft vertical-line/bar series** (dense, thin, pastel, slightly rounded tops) plus **one smooth curved line** in a warm tone over it.
- Legend at top-left: small colored dots + labels (three series).
- Months on the X axis, no visible Y axis or gridlines (minimal).
- **Floating stat bubble** anchored to a point on the chart: rounded rectangle with a big "+24%" and a tiny caption. Gradient tint fill.
- A **range scrubber** under the chart: thin dark track with two small draggable handles.

### Progress bar row
- Label on the left, value ("65/100%") on the right, bar beneath.
- Track is a very light inset pill; the fill is a pastel gradient pill with matching radius. Each metric gets a different accent color.

### Leaderboard / friends row
- Circular photo avatar, name, thin horizontal bar (dark fill on light track), large percentage on the right. Rows are evenly spaced with no dividers.

### Course card
- Full-width, large radius, **tinted gradient background** (alternating warm and cool tints down the list).
- Top: bold title (2 lines max) + short muted description on the left; **bell icon button** (small white rounded square) on the top right.
- Bottom row: **date chip** (white pill with a calendar icon and date) on the left; **"Join Now →"** solid dark pill button on the right.

### Primary button
- Solid near-black pill, light text, trailing arrow icon. Small, compact padding. This is the only heavy-contrast button style.

### Video player (lesson page)
- Large rounded video with a photo-style thumbnail.
- Custom control bar overlaid at the bottom: play/pause, time elapsed, thin progress bar with a round handle, total time, caption and fullscreen icons. Semi-transparent dark gradient behind controls.

### Exercise: sentence builder (drag-and-drop)
- Question header: small numbered badge + question text, with prev/next chevron buttons on the right.
- Sentence rendered as a row of **word chips** (white rounded pills). Missing words are **blank slots** (soft tinted rounded rectangles).
- A word being dragged is a **dark pill** that appears lifted above the surface (stronger shadow), with a small cursor/avatar label ("You").
- Other participants' cursors appear as small floating **name labels** (e.g. "Michael"), implying live/collaborative play.
- Chips wrap across multiple lines and vertically center in the card.

### Lesson accordion list
- Stacked rows, each: leading icon in a circle/rounded square (checkmark when done), module title, duration on the right, chevron.
- **Completed** modules: collapsed, check icon.
- **In progress** module: expanded, shows a circular **percent badge** ("75%") in place of the icon; its sub-lessons are listed beneath on a lightly tinted panel.
- **Sub-lesson row:** icon + title + minutes. Completed ones show a small check badge on the icon.
- **Current sub-lesson:** highlighted as a **solid dark pill row** (light text, light icon tile).
- **Locked** module: lock icon, muted appearance.

### Avatars
- Always circular photos of real people; user avatar sits top right, friends in the leaderboard.

## 6. Interaction & Motion

- Hover on interactive pills: slight brightness shift or 1-2px lift. Active/pressed: scale down slightly.
- Tab / period switches: the dark pill **slides** to the new selection rather than snapping.
- Cards: gentle fade/translate-up on first load, staggered.
- Chart: lines draw in, bars grow from baseline on load; tooltip bubble follows the hovered point.
- Drag-and-drop words: item lifts (shadow + scale), slot highlights on valid hover, snaps in with a small spring.
- Accordion: smooth height transition; chevron rotates.
- Light/dark toggle: cross-fade of surfaces and gradient backdrop.
- Keep motion soft and short (roughly 150-300ms), eased, never bouncy or flashy.

### Motion library

Micro-animations are built with [`motion`](https://motion.dev) (the Framer Motion successor). Rules:

- Only `transform` and `opacity` animate. Never animate `width`, `height`, `top`, or `left`; drive accordion height with `AnimatePresence` so it stays a transform-time operation.
- Durations and easings come from the motion tokens. Do not inline raw millisecond values.
- Shared-layout transitions (the sliding active pill, the sliding rail tile) use one `layoutId` each so the element moves rather than two elements cross-fading.
- `prefers-reduced-motion: reduce` must cancel every transform and keep an opacity-only cross-fade.
- Ambient loops (the unread dot) are `opacity`/`scale` only, must never block input, and must be paused when `prefers-reduced-motion` is set.
- Every animated surface is a client component (`'use client'`); prefer animating leaf components over the shell so the shell stays server-rendered where possible.

| Element | Animation | Token |
|---|---|---|
| App shell on mount | fade + `translateY(8px)` | `--motion-slow` |
| Cards on mount | staggered fade/translate-up, 40ms apart | `--motion-base` |
| Active nav / period pill | `layoutId` slide | `--motion-base`, `--ease-standard` |
| Active rail icon tile | `layoutId` slide | `--motion-base`, `--ease-standard` |
| Pill hover / pressed | `scale 1.02` / `scale 0.97` | `--motion-fast` |
| Accordion expand | `AnimatePresence` height, chevron rotate | `--motion-base` |
| Theme toggle | surface + backdrop cross-fade | `--motion-slow` |
| Drag chip | lift to `scale 1.05` + `--shadow-float`, snap on drop | `--ease-spring` (`§10`, reserved) |

## 7. Content Style

- Warm, motivating microcopy ("Good morning, Ethan", "Track results and watch your progress rise", "Start learning today").
- Short card titles, one-line muted descriptions.
- Numbers shown big and clean (percentages, +24%).
- Dates and durations are shown as compact chips/labels with a leading icon.

## 8. Do's and Don'ts

**Do**
- Use one solid dark element per area to show "active" or "primary".
- Keep all radii large and consistent; use pills for anything clickable and compact.
- Let the gradient backdrop show through translucent surfaces.
- Alternate warm and cool tints across repeated cards (course cards, progress bars).
- Use real photos for people.
- Keep charts minimal: no gridlines, no heavy axes.

**Don't**
- Don't use sharp corners, hard borders, or heavy shadows.
- Don't add more than one high-contrast button style.
- Don't use saturated or neon colors; all accents stay soft/pastel.
- Don't fill cards edge to edge with dense text; keep padding generous.
- Don't introduce new colors or fonts outside the tokens above.

## 9. Agent Prompt Guide

> "Build the UI following DESIGN.md. Use the CSS variables from `tokens.css` for every color, font, size, radius, shadow and duration; do not hardcode values. Match the layout (rounded app shell on a lavender-to-pink gradient backdrop, pill nav, left icon rail, 2/3 + 1/3 card grid), the frosted-glass card style, and the component patterns described. Map those components onto LEXI's surfaces using §10 — do not reproduce the reference app's information architecture. Use a single solid black pill for active/primary states. Animate with `motion` per §6. Support light and dark themes via `[data-theme]`."

---

## 10. LEXI Screen Map

The reference screens were drawn for a generic English-learning dashboard. LEXI adopts their **visual language and component set verbatim**, but not their information architecture: leaderboards, courses, video lessons, and collaborative play are explicitly out of scope in [TSD.md](TSD.md) §2.2 and deferred in [BACKLOG.md](BACKLOG.md). This section is the binding translation from reference component to LEXI surface.

### 10.1 Navigation

The four-tab pill nav is kept and relabelled. The Dashboard is its own screen; the Inbox is a plain capture list and does not carry the dashboard cards.

| Reference tab | LEXI tab | Screen contents |
|---|---|---|
| Dashboard | **Dashboard** | Review activity chart, language coverage, review debt, list stack |
| Speaking | **Inbox** | Chinese-first capture list and composer (LEXI-012) |
| Progress | **Vocabulary** | Concepts and language entries, list/card (LEXI-016, LEXI-019) |
| Courses | **Review** | Due queue, one language at a time (LEXI-022) |

Relationships (LEXI-018, LEXI-019) is reached from the left rail rather than the pill nav, which keeps the nav at four items like the reference.

Left rail, top to bottom: Inbox, Vocabulary, Relationships, Review, Lists (LEXI-020), Import · Export (LEXI-006, LEXI-007, LEXI-009, LEXI-010), then the theme toggle, then the primary `+` button. That button's action is **New capture**: it navigates to the Inbox and focuses the composer. It is LEXI's only global create action.

### 10.2 Component mapping

| Reference component | LEXI use |
|---|---|
| Performance Chart hero | **Review activity** — reviews per day, one series per language. The three legend series map exactly onto the three supported languages: `Chinese` (`--color-accent-lavender`), `Japanese` (`--color-accent-pink`), `Korean` (`--color-accent-pink-strong`). Per-language series are required by TSD §4.5; never plot a combined total. |
| `+24%` floating bubble | Review delta, or the due-today count anchored to the hovered day. |
| Week / Month / Year pill toggle | Kept unchanged; sets the chart range only. |
| Range scrubber | Kept; filters the review window. |
| Student Progress card (two bars) | **Language coverage** — "Enriched" and "In review". Because review state is per language (TSD §4.5), this card always shows one language at a time, never an aggregate. |
| Friends Score leaderboard | **Review debt by language** — one row per language with a percentage. The row component is reused; the ranking-among-friends framing is dropped. The avatar slot becomes a language chip. |
| "Select a course" card stack | **Select a list** — the user's curated lists (LEXI-020). |
| Course card (title, description, bell, date chip, `Join Now →`) | **List card** — name, description, entry count, date chip, `Open →`. The bell becomes a per-list reminder toggle. |
| Card date chip | Capture date, last-reviewed date, or due date, depending on the card. |
| Video player (lesson page) | **Review card** — the current entry's prompt surface in place of video. The player control bar becomes the rating control: `again` / `hard` / `good` / `easy` (TSD §4.5), with `again` tinted `--color-icon-tile-warm`. |
| Lesson accordion (check / percent / lock, sub-rows, dark active row) | **Review queue grouped by language.** A language with nothing due shows the check; a language mid-session expands with its percentage badge; sub-rows are the due entries; the dark pill row is the entry currently being reviewed; a language with no entries yet shows as locked. |
| Circular photo avatars | **Local user avatar only.** There are no accounts and no social surface (TSD §2.2): no friends, no other participants. |
| Mobile header with name + email | Name only. LEXI has no account, so there is no email to display. |
| Notifications bell + unread dot | **Local reminders only** — the due-entry count. No server, no push. |
| Sentence builder (word chips, blank slots, drag, collaborative cursors) | **Reserved; not in the first build.** The closest legitimate LEXI use is reordering example sentences (LEXI-017), which is a list reorder rather than a drag-and-drop game. Do not build the collaborative cursor element — collaborative editing is deferred. |
| Light / dark toggle | Kept. |

### 10.3 Screens to build

In BACKLOG order, each composed only from the components above:

1. **Inbox** (LEXI-012) — capture list, composer, batch selection.
2. **Enrichment** (LEXI-013 → LEXI-015) — generated prompt, paste area, validation report, preview.
3. **Vocabulary** (LEXI-016, LEXI-017, LEXI-019) — concept cards; entry detail with per-language examples.
4. **Relationships** (LEXI-018, LEXI-019) — typed relationship list and cards.
5. **Review** (LEXI-021 → LEXI-023) — review card, review queue accordion.
6. **Import · Export** (LEXI-006 → LEXI-011) — CSV mapping and migration report, JSON backup and restore.

### 10.4 Explicitly not carried over

Friends Score and its ranking language, Courses and `Join Now`, the Speaking tab, video lesson playback, collaborative cursors and participant labels, and the social notification feed. Each is deferred in TSD §2.2 and in the BACKLOG deferred list. Reusing a deferral's *visual* component is fine; reusing its *feature* is a product decision that must be recorded before implementation (AGENTS.md rule 10).
