# Design System — Mise (Recipe Comparison Analyser)

## 1. Aesthetic Direction & Anti-Goals

- **Visual Register**: **Warm Test-Kitchen Notebook** — editorial calm paired with disciplined tabular alignment so recipes read like a well-typeset culinary reference rather than a generic SaaS dashboard.
- **Density Posture**: **Balanced Workbench** (`1.200` Minor Third modular scale, `1rem = 16px` base, `0.96875rem` table cells, `1.42` cell leading) — fits 4–6 recipes comfortably on wide desktop without crowding or inflating cell sizes to compensate for weak fonts.
- **Theme Posture**: **Adaptive Light + Dark Workbench** — follows OS `prefers-color-scheme` automatically with a quiet device-local **Light / Dark** toggle in the topbar, plus full `prefers-contrast: more` overrides for both themes.
- **Why this fits Mise**: Mise's sole job is letting a cook scan across several recipes and immediately spot *what is shared* versus *what actually differs*. Warm parchment (light) and warm charcoal (dark) keep eye fatigue low over long matrices, while typographic contrast (`400` muted shared terms vs. `600` deep-ink differences) lets variations jump out without noisy pills, badges, or highlight boxes.

### Explicit Anti-Goals (What We Reject)
- Do **not** fall back to OS default sans (`Segoe UI` / generic `Inter`) or inflate table cells to `18px+` bold to compensate for poor legibility.
- Do **not** let Column A anchors (`600` calm charcoal) shout at the same ink intensity and weight (`700`) as differing recipe terms.
- Do **not** put background pills, heavy cards, or drop shadows behind ordinary ingredient variations — reserve washes strictly for semantic states (`Needs review`, pinned baseline `+ Added` / `− Omitted` / `Base → Variant`).
- Do **not** scatter ad-hoc pixel sizes or hardcoded grays outside `:root` tokens, and do **not** wrap content cards in glassmorphism.

---

## 2. CSS Architecture & Cascade Rules (Styling Basics)

- **Cascade Layers**: `@layer reset, tokens, base, components, utilities;`
  - *Rationale*: Keeps resets, semantic tokens, element defaults (links, lists, forms), and component styles cleanly ordered with flat single-class specificity and zero `!important` overrides outside reduced-motion resets.
- **Box Model**: Global `*, *::before, *::after { box-sizing: border-box; }` with logical properties (`padding-inline`, `margin-block`, `border-inline-start`, `max-inline-size`) for consistent reading-flow spacing.
- **Units Policy**:
  - `rem` for font sizes, cell padding, and layout spacing (respects browser zoom and user root font preferences).
  - `em` for optical `letter-spacing`, `text-underline-offset`, and inline marker offsets.
  - `ch` for readable prose measure (`max-inline-size: 65ch` in modals, help copy, and empty states).
  - Unitless numbers only for `line-height`.
  - `min-height` over fixed `height` on text-bearing rows and headers so 200% text zoom never clips.
- **Inheritance & Form Controls**: Typography inherits cleanly from `body`; `button`, `input`, `select`, and `textarea` explicitly inherit `font` and `color`.

---

## 3. Typography System (Text Styling)

### Font Families & Loading Strategy

Delivered via Next.js's built-in `next/font/google` in `src/app/layout.tsx` (self-hosted WOFF2 at build time, automatic size-matched fallback metrics, `display: "swap"`, zero third-party runtime requests, and zero new npm dependencies).

| Role | CSS Token | Family & Fallback Stack | Weights Loaded | Loading Strategy & Rationale |
| :--- | :--- | :--- | :--- | :--- |
| **Display / Study Title** | `--font-display` | `var(--font-lora), Georgia, "Times New Roman", serif` | `500, 600, 700` (+ `400` italic) | Warm editorial serif that anchors the Mise brand and study title without feeling heavy or ornate. |
| **Body / Table & UI** | `--font-sans` | `var(--font-jakarta), system-ui, -apple-system, "Segoe UI", sans-serif` | `400, 500, 600, 700` (+ `400` italic) | Bright, high-x-height contemporary humanist-geometric sans with crisp counters and unmistakable jump between `400` shared terms and `600` differences. |
| **Numeric / Weights & Ratios** | `--font-mono` | `var(--font-jetbrains-mono), ui-monospace, "Cascadia Code", monospace` | `400, 500, 600` | Disambiguated technical monospace (`1`/`l`/`I`, `0`/`O`, `a`/`o`) for gram weights, Baker's %, Composition % labels, and tab counters. |

### Type Scale (Base: `1rem / 16px`, Ratio: `1.200` Minor Third — Balanced Notebook)

| Token | Role | Font Family | Size (`rem` / `px`) | Weight | Line Height | Letter Spacing | Measure | Usage Rationale (Use For / Avoid For) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `--text-h1` | Study Title (`h1`) | `--font-display` | `1.75rem` (`28px`) | `600` | `1.15` | `-0.02em` | `36ch` | **Use for:** Editable study heading. **Avoid:** Repeating inside panels or modals. |
| `--text-h2` | Brand / Modal Title | `--font-display` | `1.375rem` (`22px`) | `600`–`700` | `1.20` | `-0.02em` | `36ch` | **Use for:** Topbar `Mise` wordmark and dialog headers. |
| `--text-col` | Recipe Column Header | `--font-sans` | `1.000rem` (`16px`) | `700` | `1.25` | `-0.01em` | — | **Use for:** Sticky recipe column titles and Composition % recipe names. |
| `--text-cell` | Matrix Anchor & Cell | `--font-sans` | `0.96875rem` (`15.5px`) | `400` / `600` | `1.42` | `0` (light) / `+0.005em` (dark) | — | **Use for:** Column A ingredient anchors (`600` calm charcoal), shared cell words (`400` muted), differing cell words (`600` deep ink). **Avoid:** `700` bold on both anchor and cell simultaneously. |
| `--text-body` | Prose & Modal Copy | `--font-sans` | `0.9375rem` (`15px`) | `400` | `1.55` | `0` | `65ch` | **Use for:** Instructions, parse review summaries, empty states, and prose lists. |
| `--text-ui` | Controls & Tabs | `--font-sans` | `0.875rem` (`14px`) | `500`–`600` | `1.35` | `0` | — | **Use for:** Topbar actions, filter tabs, search input, View menu, Edit panels. |
| `--text-quote` | Original Source Quote | `--font-sans` | `0.8125rem` (`13px`) | `400` italic | `1.45` | `0` | — | **Use for:** Click-revealed verbatim ingredient quotes inside cells. |
| `--text-meta` | Micro-Captions & Meta | `--font-sans` | `0.750rem` (`12px`) | `400`–`500` | `1.35` | `+0.012em` | — | **Use for:** Recipe source links, servings, coverage counts, subtle `Edit` button. Positive tracking keeps `12px` counters open. |
| `--text-eyebrow` | Table Header / Kicker | `--font-sans` | `0.750rem` (`12px`) | `600` | `1.25` | `+0.07em` | — | **Use for:** Uppercase `INGREDIENT`, role group dividers, and ratio column headers. **Avoid:** Multi-word sentences. |
| `--text-mono` | Weights, Ratios, Counts | `--font-mono` | `0.750–0.9375rem` | `500`–`600` | `1.30` | `0` | — | **Use for:** Composition % bars, Fat/Flour & Sugar/Flour ratios, gram inputs, tab counts (`tabular-nums`). |

### Optical Rules, Alignment & Scaling Priority
- **Preset A — Crisp Typographic Difference Hierarchy**:
  - **Column A ingredient anchor**: `600` Semibold in `--ink-anchor` (calmer charcoal) — establishes the row without overpowering recipe differences.
  - **Shared words inside recipe cells**: `400` Regular in `--ink-shared` — recedes calmly so identical staples don't create noise.
  - **Differing words inside recipe cells**: `600` Semibold in `--ink-diff` (highest contrast ink) — snaps forward immediately with zero background boxes.
- **Column & Cell Alignment**:
  - **Vertically centered cells** (`align-items: center` on Column A, `justify-content: center` on recipe cells) so single-line entries sit comfortably balanced across rows that contain multi-line variants or expanded quotes.
  - **Fixed `16px` left gutter rail in Column A**: The `Ingredient` column header aligns strictly left (`padding-inline-start: 30px`) with the first letter of every ingredient name, while the quiet hover-revealed `⋮⋮` drag grip occupies a fixed `16px` gutter to the left (`10px` cell pad + `16px` grip + `4px` gap = `30px`) so text never shifts or looks jagged.
- **Weight Floor & Halation Compensation**: Core text stays strictly in `400`–`700` (never `100`–`300`). In dark mode, `--cell-track` opens by `+0.005em` to counter bright-on-dark stroke halation.
- **Dynamic Leading & 200% Zoom**: Cell leading is locked at unitless `1.42`; prose/lists stay at `1.55`. Headings use `text-wrap: balance`; prose uses `text-wrap: pretty` and `max-inline-size: 65ch`. All numeric displays apply `font-variant-numeric: tabular-nums`.

---

## 4. Text Micro-Patterns: Links, Lists & Forms

### Links (`<a>`)
- **State order (LoVeHAte)**: `:link` → `:visited` → `:hover` → `:focus-visible` → `:active`.
- **Recipe source links & prose links**: Persistent `max(0.08em, 1px)` underline with `text-underline-offset: 0.2em` and softened `text-decoration-color` that strengthens to `currentColor` on `:hover`.
- **Click-for-original-quote cells**: Ingredient terms inside recipe cells stay visually clean at rest (no underline clutter) and reveal a subtle tonal wash + dotted underline on `:hover` / `:focus-visible` to signal click-to-quote.

### Lists (`<ul>`, `<ol>`, `<dl>`)
- **Vertical rhythm**: Matches `--text-body` (`1.55` line-height), `padding-inline-start: 1.25em`, `margin-block: var(--space-3)`, item gap `0.25rem`.
- **Markers**: `::marker` styled in `--accent` (or `--ink-muted` in secondary notes), with `tabular-nums` on ordered lists. Navigation/popover lists reset `list-style: none` locally, never globally.

### Form Controls & Focus States
- **Focus indicator**: `2px solid var(--focus-ring)` with `outline-offset: 2px` on `:focus-visible` only (never `:focus-within` traps on hover buttons like `📌`).
- **Inputs**: `font: inherit`, explicit `--border-default` / `--surface-panel` contrast, `accent-color: var(--accent)`.

---

## 5. Color Roles, Stimulation Balance, Dark Mode & Surface Hierarchy

- **Stimulation & Proportion Strategy**: Warm, low-intensity paper surfaces (light) and warm charcoal surfaces (dark) keep 90% of the viewport calm so two deliberate high-clarity elements stand out: deep-ink differing words inside the matrix and punchy culinary macro bars in Composition %.
- **Semantic Exclusivity & Token Restraint**: ~20 solid core tokens replace ~40 scattered hardcoded hex grays. `--accent` (deep forest green in light / sage-pine in dark) is reserved exclusively for interactive controls (`+ Add recipe`, active tabs, checkboxes, inline links) — never reused decoratively on static headings or as a filled square behind the pinned `📌` button (when pinned, `📌` remains bare and transparent over the lightly tinted baseline header).
- **Dark Mode & 4-Variant Contrast Matrix**: Never mathematically invert light mode. Dark mode expresses hierarchy through **Base (dimmer) → Elevated (brighter)** solid warm-charcoal surface steps (`#131614` canvas → `#1b201d` panel → `#222824` headers/toolbar) instead of drop shadows, strives for `>= 7:1` on primary dark text, and pairs with `@media (prefers-contrast: more)` overrides for both themes.
- **Theme Control**: Automatically honors `prefers-color-scheme`, overridden optionally by a quiet `Light / Dark` toggle in the topbar saved in local device storage (`data-theme="light" | "dark"` on `<html>`).

### Core Surface, Ink & Semantic Tokens

| Role | Token | Light Value | Dark Value | Contrast / Rationale |
| :--- | :--- | :--- | :--- | :--- |
| **Canvas (Base)** | `--surface-canvas` | `#f5f1e8` | `#131614` | Warm parchment / deep warm charcoal ground; reduces glare. |
| **Panel (Elevated 1)** | `--surface-panel` | `#fffdf9` | `#1b201d` | Main comparison card & modals; brighter step in dark mode. |
| **Subtle Chrome (Elevated 2)** | `--surface-subtle` | `#f7f3eb` | `#222824` | Filter bar, sticky headers, audit drawer, toolbar surface. |
| **Column A Rail** | `--surface-anchor` | `#fcfaf5` | `#1e2420` | Distinct tonal grounding for frozen ingredient rail. |
| **Zebra Row** | `--surface-zebra` | `#faf7f1` | `#1f2521` | Subtle alternating tint for wide horizontal tracking. |
| **Row Hover** | `--surface-hover` | `#f2f5f2` | `#252d28` | Calm sage-tinted hover cue across full row. |
| **Primary Ink** | `--ink-primary` | `#1a2620` | `#f2f0ea` | `>= 13:1` (AAA) — titles, headers, primary controls. |
| **Difference Ink** | `--ink-diff` | `#111f18` | `#ffffff` | Peak contrast — differing words inside recipe cells. |
| **Anchor Ink** | `--ink-anchor` | `#324039` | `#d2d8d3` | `>= 9.5:1` — slightly calmer than `--ink-diff` so variants lead. |
| **Secondary Ink** | `--ink-secondary` | `#525c56` | `#bcc3be` | `>= 6.5:1` — tabs, toolbar labels, prose copy. |
| **Shared Cell Ink** | `--ink-shared` | `#6b736d` | `#969f99` | `>= 4.7:1` (AA) — quiet shared base terms inside cells. |
| **Muted Meta Ink** | `--ink-muted` | `#6e7670` | `#98a19b` | `>= 4.6:1` (AA) — metadata, eyebrow labels, quotes. |
| **Absent Dash** | `--ink-absent` | `#cbc4b6` | `#505853` | Low-emphasis `—` for omitted ingredients. |
| **Default Border** | `--border-default` | `#dfd8cb` | `#313a34` | Card boundaries, tabs, input borders. |
| **Soft Grid Hairline** | `--border-soft` | `#ece6da` | `#272f2a` | Whisper-light row & vertical recipe column dividers. |
| **Strong Column A Rail** | `--border-rail` | `#c4bba9` | `#4a564f` | `2px` vertical separator dividing Column A from recipes. |
| **Interactive Accent** | `--accent` | `#2c4d3f` | `#5fa082` | Exclusive to CTA, active tab underline, links, checkboxes. |
| **Focus Ring** | `--focus-ring` | `#c8643c` | `#eb8b63` | High-visibility terracotta focus outline distinct from green accent. |
| **Needs Review** | `--review-bg` / `--review-accent` | `#fff8e6` / `#c99732` | `#2a2417` / `#d9a742` | Warm amber row highlight + `3px` left bar. |
| **Baseline + Added** | `--diff-added-*` | `#edf7f0` / `#267347` | `#182b20` / `#4aa36d` | Sage wash + `3px` edge + `+` icon badge (never color-only). |
| **Baseline − Omitted** | `--diff-omitted-*` | `#fdf1ee` / `#c14e36` | `#2d1c19` / `#d96b52` | Terracotta wash + `3px` edge + `−` icon badge. |
| **Baseline Changed** | `--diff-changed-*` | `#faf6ec` / `#d8c293` | `#25221a` / `#8d7849` | Calm Tier-2 parchment wash + `2px` edge; no strikethrough. |

### High-Separation Editorial Macro Palette (Composition % & Header Fingerprints)

Chosen specifically to eliminate warm-hue collisions so every macro bucket separates instantaneously at a glance on both parchment and dark charcoal while passing WCAG AA text contrast for inline percentage labels:

| Bucket | Fill Color | Label Ink | Contrast | Visual Cue |
| :--- | :--- | :--- | :--- | :--- |
| **Flour & Starches** | `#d6be96` | `#261f12` | `~9.6:1` | Clean parchment wheat |
| **Fat** | `#e6a825` | `#241804` | `~9.1:1` | Crisp butter saffron |
| **Sugar (combined)** | `#b83b5e` | `#ffffff` | `~5.4:1` | Ripe berry-rose (distinct from fat & egg) |
| **↳ White sugar (hover split)** | `#cb4d70` | `#ffffff` | `~4.52:1` | Brighter rose subdivision |
| **↳ Brown sugar (hover split)** | `#892743` | `#ffffff` | `~8.4:1` | Deep plum-molasses subdivision |
| **↳ Other sugar (hover split)** | `#6b1d33` | `#ffffff` | `~11.2:1` | Dark syrup / honey tone |
| **Liquid & Dairy** | `#2a7b9b` | `#ffffff` | `~4.85:1` | Deep coastal cerulean |
| **Protein** | `#b84a2b` | `#ffffff` | `~5.0:1` | Roasted terracotta rust (meats, seafood, tofu, legumes) |
| **Vegetables** | `#4d7732` | `#ffffff` | `~5.2:1` | Garden herb olive (vegetables & savory aromatics ≥ 10 g) |
| **Eggs** | `#388762` | `#ffffff` | `~4.55:1` | Botanical emerald-sage (zero warm overlap) |
| **Mix-ins** | `#5c4578` | `#ffffff` | `~7.7:1` | Plum cocoa |
| **Other** | `#64707d` | `#ffffff` | `~5.0:1` | Cool slate |

---

## 6. Spacing Rhythm, Containment, Materials & Motion

- **Spacing Scale (`rem`, `0.25rem` / `4px` base)**: `--space-1: 0.25rem`, `--space-2: 0.5rem`, `--space-3: 0.75rem`, `--space-4: 1rem`, `--space-5: 1.25rem`, `--space-6: 1.5rem`, `--space-8: 2rem`.
- **Cell & Grid Rhythm**: `.ingredient-matrix` sizes Column A intrinsically with `fit-content(316px)` (floored at `216px`) and `.ingredient-row` inherits those exact tracks via CSS `subgrid`. Standard matrix cells use `padding: 0.6875rem 0.875rem` (`11px 14px`) with `min-height: 3.25rem` (`52px`); Column A uses `padding: 0.6875rem 0.75rem 0.6875rem 0.625rem` (`10px` start + `16px` grip + `4px` gap = `30px` rail matching `Ingredient` header, with `.needs-review` action pills stacked cleanly below the label on that same `30px` rail). Wide 7+ recipe tables tighten inline padding gently to `0.6875rem` (`11px`) and switch `.matrix-scroll.is-wide-scroll` into a bounded native 2D sticky scroll container (`overflow: auto; max-height: calc(100dvh - 1.5rem)`).
- **Materials & Anti-Glassmorphism Boundary**: Main cards, rows, and header fingerprint popovers (`.segment-popover--opaque`) use solid surfaces (`#17251e` popover ink card) for crystal legibility. All chart and ratio popovers render in the browser's native Top Layer (`popover="manual"` via `FloatingPopover`) with automatic viewport clamping/flipping, keeping scroll containers cleanly clipped without `z-index` escalation. Translucent blur (`backdrop-filter: blur(2px)`) is restricted solely to the transient stacked Composition % hover popover (so adjacent recipe bars remain visible for eye comparison) and modal backdrop, with a solid opaque fallback under `@media (prefers-reduced-transparency: reduce)`.
- **Border Radius by Role**: `--radius-sm: 4px` (fingerprint bars, diff icon squares), `--radius-md: 6px` (buttons, inputs, composition tracks), `--radius-lg: 10px` (main comparison card, modals), `--radius-pill: 999px` (counts & status chips only).
- **Hit Targets, Motion & Usability Guardrails**:
  - Desktop pointer controls: `>= 28×28px` (`.detail-disclosure-arrow`, `.pin-baseline-button`, `.row-action`); primary buttons `36px` tall; touch media widens controls safely toward `44px`.
  - Inter-control gaps: `8–12px` between bordered controls, wider visual breathing room around borderless triggers.
  - `@media (prefers-reduced-motion: reduce)`: disables smooth scrolling and spatial movement; state feedback falls back to instant or simple opacity changes (never animate `z`-depth or `backdrop-filter`).

---

## 7. Copy-Paste CSS Foundation

```css
@layer reset, tokens, base, components, utilities;

@layer reset {
  *, *::before, *::after {
    box-sizing: border-box;
  }

  body {
    margin: 0;
  }

  img, picture, svg, video {
    display: block;
    max-inline-size: 100%;
    block-size: auto;
  }

  button, input, select, textarea {
    font: inherit;
    color: inherit;
  }
}

@layer tokens {
  :root {
    color-scheme: light;

    /* Font stacks (populated by next/font/google on <html>) */
    --font-display: var(--font-lora), Georgia, "Times New Roman", serif;
    --font-sans: var(--font-jakarta), system-ui, -apple-system, "Segoe UI", sans-serif;
    --font-mono: var(--font-jetbrains-mono), ui-monospace, "Cascadia Code", monospace;

    /* Modular scale (1.200 Minor Third, 1rem = 16px) */
    --text-h1: 1.75rem;
    --text-h2: 1.375rem;
    --text-col: 1rem;
    --text-cell: 0.96875rem;
    --text-body: 0.9375rem;
    --text-ui: 0.875rem;
    --text-quote: 0.8125rem;
    --text-meta: 0.75rem;
    --text-eyebrow: 0.75rem;

    /* Spacing & radii */
    --space-1: 0.25rem;
    --space-2: 0.5rem;
    --space-3: 0.75rem;
    --space-4: 1rem;
    --space-5: 1.25rem;
    --space-6: 1.5rem;
    --space-8: 2rem;
    --radius-sm: 4px;
    --radius-md: 6px;
    --radius-lg: 10px;
    --radius-pill: 999px;

    /* Light palette — Warm Test-Kitchen Notebook */
    --surface-canvas: #f5f1e8;
    --surface-panel: #fffdf9;
    --surface-subtle: #f7f3eb;
    --surface-anchor: #fcfaf5;
    --surface-zebra: #faf7f1;
    --surface-hover: #f2f5f2;

    --ink-primary: #1a2620;
    --ink-diff: #111f18;
    --ink-anchor: #324039;
    --ink-secondary: #525c56;
    --ink-shared: #6b736d;
    --ink-muted: #6e7670;
    --ink-absent: #cbc4b6;

    --border-default: #dfd8cb;
    --border-soft: #ece6da;
    --border-rail: #c4bba9;

    --accent: #2c4d3f;
    --accent-hover: #213c31;
    --accent-ink: #fffdf9;
    --link: #255340;
    --link-visited: #4a4b6e;
    --focus-ring: #c8643c;

    --review-bg: #fff8e6;
    --review-accent: #c99732;
    --diff-added-bg: #edf7f0;
    --diff-added-edge: #267347;
    --diff-added-ink: #143f26;
    --diff-omitted-bg: #fdf1ee;
    --diff-omitted-edge: #c14e36;
    --diff-omitted-ink: #8f3321;
    --diff-changed-bg: #faf6ec;
    --diff-changed-edge: #d8c293;

    --cell-track: 0em;
  }

  /* Dark palette — Base -> Elevated warm charcoal */
  :root[data-theme="dark"] {
    color-scheme: dark;
    --surface-canvas: #131614;
    --surface-panel: #1b201d;
    --surface-subtle: #222824;
    --surface-anchor: #1e2420;
    --surface-zebra: #1f2521;
    --surface-hover: #252d28;

    --ink-primary: #f2f0ea;
    --ink-diff: #ffffff;
    --ink-anchor: #d2d8d3;
    --ink-secondary: #bcc3be;
    --ink-shared: #969f99;
    --ink-muted: #98a19b;
    --ink-absent: #505853;

    --border-default: #313a34;
    --border-soft: #272f2a;
    --border-rail: #4a564f;

    --accent: #5fa082;
    --accent-hover: #73b496;
    --accent-ink: #0f1713;
    --link: #84c9a8;
    --link-visited: #b5b2e0;
    --focus-ring: #eb8b63;

    --review-bg: #2a2417;
    --review-accent: #d9a742;
    --diff-added-bg: #182b20;
    --diff-added-edge: #4aa36d;
    --diff-added-ink: #a8e4be;
    --diff-omitted-bg: #2d1c19;
    --diff-omitted-edge: #d96b52;
    --diff-omitted-ink: #f3b2a3;
    --diff-changed-bg: #25221a;
    --diff-changed-edge: #8d7849;

    --cell-track: 0.005em;
  }

  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      color-scheme: dark;
      --surface-canvas: #131614;
      --surface-panel: #1b201d;
      --surface-subtle: #222824;
      --surface-anchor: #1e2420;
      --surface-zebra: #1f2521;
      --surface-hover: #252d28;
      --ink-primary: #f2f0ea;
      --ink-diff: #ffffff;
      --ink-anchor: #d2d8d3;
      --ink-secondary: #bcc3be;
      --ink-shared: #969f99;
      --ink-muted: #98a19b;
      --ink-absent: #505853;
      --border-default: #313a34;
      --border-soft: #272f2a;
      --border-rail: #4a564f;
      --accent: #5fa082;
      --accent-hover: #73b496;
      --accent-ink: #0f1713;
      --link: #84c9a8;
      --link-visited: #b5b2e0;
      --focus-ring: #eb8b63;
      --review-bg: #2a2417;
      --review-accent: #d9a742;
      --diff-added-bg: #182b20;
      --diff-added-edge: #4aa36d;
      --diff-added-ink: #a8e4be;
      --diff-omitted-bg: #2d1c19;
      --diff-omitted-edge: #d96b52;
      --diff-omitted-ink: #f3b2a3;
      --diff-changed-bg: #25221a;
      --diff-changed-edge: #8d7849;
      --cell-track: 0.005em;
    }
  }

  @media (prefers-contrast: more) {
    :root {
      --ink-shared: #49524c;
      --ink-muted: #49524c;
      --border-default: #9c9486;
      --border-soft: #bfb7a8;
      --border-rail: #6f685c;
    }
    :root[data-theme="dark"] {
      --ink-shared: #c6cec9;
      --ink-muted: #c6cec9;
      --border-default: #5b6760;
      --border-soft: #434d47;
      --border-rail: #7b8980;
    }
  }
}

@layer base {
  html {
    scroll-behavior: smooth;
  }

  body {
    background-color: var(--surface-canvas);
    color: var(--ink-primary);
    font-family: var(--font-sans);
    font-size: var(--text-body);
    line-height: 1.55;
    accent-color: var(--accent);
    -webkit-font-smoothing: antialiased;
  }

  h1, h2 {
    font-family: var(--font-display);
    text-wrap: balance;
  }

  p {
    max-inline-size: 65ch;
    text-wrap: pretty;
  }

  a:link {
    color: var(--link);
    text-decoration-line: underline;
    text-decoration-thickness: max(0.08em, 1px);
    text-underline-offset: 0.2em;
    text-decoration-color: color-mix(in srgb, var(--link) 55%, transparent);
  }

  a:visited {
    color: var(--link-visited);
  }

  a:hover {
    text-decoration-color: currentColor;
  }

  :focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  a:active {
    opacity: 0.8;
  }

  ul, ol {
    padding-inline-start: 1.25em;
    margin-block: var(--space-3);
  }

  li + li {
    margin-block-start: var(--space-1);
  }

  li::marker {
    color: var(--accent);
    font-variant-numeric: tabular-nums;
  }

  @media (prefers-reduced-transparency: reduce) {
    .segment-popover {
      background: #17251e;
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
      scroll-behavior: auto !important;
    }
  }
}
```

---

## 8. Implementation & Review Checklist

- [ ] `Lora`, `Plus Jakarta Sans`, and `JetBrains Mono` loaded via `next/font/google` in `src/app/layout.tsx` (zero external runtime requests, zero new dependencies).
- [ ] All ~40 hardcoded hex grays and 17 ad-hoc pixel font sizes in `src/app/globals.css` consolidated into `@layer reset, tokens, base, components, utilities` using the tokens above.
- [ ] Column A header (`Ingredient`) aligns cleanly on the `30px` left rail with the first letter of ingredient names (`16px` fixed hover `⋮⋮` gutter).
- [ ] Cells are vertically centered with unitless `1.42` leading; Column A uses `600` `--ink-anchor`, shared words use `400` `--ink-shared`, and differing words use `600` `--ink-diff`.
- [ ] Topbar includes a quiet Light / Dark theme toggle (defaulting to OS `prefers-color-scheme`, persisted locally) and all modals/popovers/audit drawers use Base → Elevated warm-charcoal tokens cleanly in dark mode.
- [ ] Composition % bars and header fingerprints use the upgraded culinary macro palette in `src/domain/composition.ts` with accessible inline contrast.
- [ ] Links honor full LoVeHAte states, tabular numbers use `--font-mono` + `tabular-nums`, and layout stays unclipped at 200% zoom and respects `prefers-reduced-motion` / `prefers-reduced-transparency` / `prefers-contrast: more`.
