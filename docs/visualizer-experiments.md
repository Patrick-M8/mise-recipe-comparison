# Visualizer Experiments

This document records visual hypotheses and decisions so every layout, typography, and interaction choice has an explicit rationale.

## Experiment 001 — Ingredient fingerprint matrix

**Status:** Provisional implementation

**Question**

Can one view reveal the common recipe foundation and each recipe's unique ingredients faster than scanning several ingredient lists?

**Representative data**

Four chocolate-chip-cookie ingredient lists with exact aliases, suggested family matches, shared ingredients, and recipe-specific additions.

**Approach**

- Recipes form columns.
- Canonical ingredient groups form rows.
- Source wording remains visible inside each present cell.
- Common, shared, and unique classes use shape and color signals.
- Suggested matches use a yellow review state and expand into a correction panel.
- Filters isolate universal, partially shared, and unique ingredients.

**Why this approach**

A matrix preserves exact recipe-to-ingredient membership. More decorative radial or network views make cross-column comparison harder and obscure missing ingredients.

**Current observations**

- The unique-only filter directly serves the main differentiation question.
- Showing original source terms prevents canonical grouping from hiding meaningful variations.
- Four recipes fit comfortably on a desktop but require horizontal scrolling on smaller screens.
- Suggested groups need active review controls; color alone is not sufficient.

**Decision**

Keep the matrix as the baseline visualization. Treat the current typography, spacing, and responsive behavior as provisional until tested with real extracted recipe sets of different sizes.

## Experiment 002 — Parsing review before comparison

**Status:** Provisional implementation

**Question**

Can a two-stage add flow expose incorrect ingredient parsing without making users
manually reconstruct every imported recipe?

**Representative data**

- `225 g all-purpose flour` as a high-confidence parse;
- `2 and 1/4 cups (281g) all-purpose flour (spooned & leveled)` as a dual-unit
  measurement with parenthetical preparation;
- `3/4 cup (170g/12 Tbsp) unsalted butter, melted & cooled for 5 minutes` as a
  primary measure with multiple parenthetical alternatives;
- `1 cup butter or margarine` as an unresolved alternative;
- `1 (14 ounce) can diced tomatoes` as package-size syntax; and
- manually entered ingredient-only lines such as `Miso`.

**Approach**

- Import or enter the source list first.
- Show original lines beside editable quantity, unit, ingredient identity, and
  preparation fields.
- Use yellow only for conservative parser warnings.
- Treat edits or an explicit **Looks right** action as confirmation.
- Keep unresolved parsing yellow in the comparison matrix.

**Current observations**

- Separating ingredient identity makes metric and volume versions comparable without
  claiming their quantities are equivalent.
- Original wording must stay directly above the editable fields; otherwise correction
  becomes difficult to audit.
- Complex lines need an escape hatch back to the one-line-per-ingredient source list.

**Decision**

Keep the explicit review step for the current prototype. The interaction remains
provisional until exercised with several real recipe families and longer ingredient
lists.

## Experiment 003 — Family rows with visible variations

**Status:** Accepted for the comparison prototype

**Question**

Can an ingredient remain visibly common while one recipe uses a meaningfully different
form or technique?

**Representative data**

Four cookie recipes: one using `butter`, two using `unsalted butter`, and one using
`browned butter`.

**Approach**

- Keep all four occurrences in the Butter family row, so coverage remains 4/4.
- Add structured, editable distinctions to individual occurrences.
- Show distinction chips in recipe cells and a family-level summary by dimension.
- Offer three review decisions: **Same ingredient**, **Related variant**, and
  **Different ingredients**.
- Use a solid amber distinction chip for a preserved variation while retaining the
  existing yellow review treatment for unresolved judgment.

**Current observations**

- Family coverage and exact wording answer different questions and should not compete
  for one binary state.
- A technique facet makes `Browned — 1` and `Unspecified — 3` visible without falsely
  classifying browned butter as a unique base ingredient.
- The relationship label must remain explicit because family membership does not
  establish interchangeability.

**Decision**

Adopt hierarchical family-plus-distinction matching. The data model and interaction
are accepted; typography and density remain provisional pending use with longer real
recipe sets.

## Experiment 004 — Blank studies, local row merging, and readable scale

**Status:** Provisional implementation

**Question**

Can users run real comparisons outside the cookie demo—including fixing conservative missed matches—without leaving the matrix?

**Representative data**

Custom savory and baking recipe sets with composite lines (`1 large egg + 1 egg yolk`), unlisted equivalents (`tahini` vs. `sesame paste`), source URLs, and serving yields.

**Approach**

- Add an editable study title and a **Start blank study** control alongside the cookie demo reset.
- Raise body, cell, and badge typography from `6px–9px` micro-text to a `11px–15px` legible editorial scale.
- Allow editing custom recipes in place, splitting composite lines inside the parsing review modal, undoing group splits (**Rejoin**), and merging any row locally into another group.
- Display validated `sourceUrl` links and `servings` directly in recipe column headers.
- Keep the default comparison matrix quantity-free and calm: show parsed `ingredientName` in cells with a per-cell `“”` button and toolbar **Original quotes** toggle to inspect verbatim website wording on demand, and collapse variation pills/sub-rows behind a quiet per-row `N variations` link and toolbar **Variation details** toggle so global ingredient comparison stays primary.

**Decision**

Keep as the active prototype baseline; evaluate density and multi-study switching once exercised on longer real recipe sets.

## Experiment 005 — Distilled single-glance matrix & column-only Unique Signals

**Status:** Provisional implementation

**Question**

Can removing secondary chrome, displaying only concise differences relative to each functional-slot row, and dropping the redundant Ingredient column under Unique Signals make differences readable in one glance?

**Approach**

- Group rows by culinary functional slot (e.g., `Granulated sugar`, `Brown sugar`, and `Powdered sugar` stay distinct rows because recipes require multiple sugar slots simultaneously, while `Butter` holds `Unsalted` / `Salted` / `Browned`).
- Show a clean presence dot when a recipe uses the standard base ingredient, and show only the concise normalized difference (`Plain`, `Unsalted`, `Browned`, `Dark`, `Semisweet chips`) when it diverges—preserving verbatim quotes behind `“”` and the **Original quotes** toggle.
- Under **Unique**, replace the matrix with per-recipe columns listing only each recipe's unique ingredients.
- Keep `N variations` inline to cell distinction chips only (no horizontal sub-row underneath).
- Support multi-row local merging (check multiple rows at once and choose which row name to keep) plus a topbar **Undo** (`Ctrl+Z` / `Cmd+Z`) stack.
- Separate primary ingredient typography (`17px` bold) and column differences (`15.5px` semi-bold) clearly from secondary metadata (`12px` muted) and indented italic quotes (`13px`).

**Decision**

Keep as the primary layout baseline and evaluate with additional multi-recipe sets.

## Experiment 006 — Option A: Full-name typographic diffing & dot-free grid

**Status:** Provisional implementation

**Question**

Can showing the full normalized ingredient name in every present cell—with shared text muted and differing words bolded, and bullet dots removed—preserve effortless vertical reading down any single recipe while still highlighting differences at a glance?

**Approach**

- Render the full normalized ingredient name in every present cell (no dot-only or blank standard cells) via `formatOccurrenceParts`: shared/base wording uses lighter muted ink (`#737b74`, regular weight) while differing qualifiers (`Unsalted`, `Browned`, `Plain`, `Dark`, `Semisweet`, `chips`, `Bicarbonate of soda`) render in bold dark ink (`#15231c`).
- Remove colored bullet dots across cells, headers, statuses, and unique items; identify recipes via a clean `3px` top accent border on column headers and a `3px` left accent border on selected recipe cards.
- Align `Unique` tab column headers in a shared CSS Grid row with flat hairline-divided items so wrapped titles never produce uneven horizontal dividers, and unify header/cell padding (`12px 16px`) and button geometry (`6px` radius).

**Decision**

Active experiment under user review.

## Experiment 007 — Culinary role grouping

**Status:** Provisional implementation

**Question**

Does grouping matrix rows under culinary role headers (`Flour & starches`, `Fats & oils`, `Sugars & syrups`, `Dairy & liquids`, `Eggs`, `Leaveners & salt`, `Flavorings & mix-ins`, `Aromatics & produce`, `Other`) make structural differences faster to spot than flat alphabetical sorting?

**Approach**

- Derive each comparison group's `IngredientRole` deterministically in `src/domain/ingredient-normalization.ts` (`inferIngredientRole`).
- Enable **Group by role** by default in the comparison toolbar so related structural slots (such as `Baking soda` + `Baking powder`, `Brown sugar` + `Granulated sugar`, and `Whole egg` + `Egg yolk`) sit side-by-side while allowing users to toggle back to flat `Every recipe → Shared → Unique` sorting at any time.

**Decision**

Active experiment under user review.

## Experiment 008 — Recipe Composition % stacked bars

**Status:** Provisional implementation

**Question**

Can a Pancake Princess-inspired 100% stacked composition chart make formula balance (`Flour`, `Fat`, `Sugar`, `Liquid & dairy`, `Eggs`, plus optional `Mix-ins`) legible at a glance while keeping every weight conversion inspectable and locally overridable?

**Representative data**

Four measured chocolate-chip-cookie formulas with distinct flour, fat (butter + tahini), sugar (granulated vs. brown), milk, egg/yolk, and chocolate proportions.

**Approach**

- Add a **Composition %** tab next to `All | Every recipe | Shared | Unique`.
- Render pure HTML/CSS 100% stacked horizontal bars normalized by weight (with an optional **Baker's %** mode relative to flour weight) plus a shared column header row and fixed-width factual ratio columns (`Fat/Flour`, `Sugar/Flour`, `Liquid/Flour`) so every recipe bar starts and ends at the exact same horizontal position regardless of which optional ratios appear.
- When a recipe uses multiple sugar types (such as white and brown sugar), render a subtle proportional vertical divider inside the Sugar bar segment; at rest the unified Sugar `%` displays centered, and on hover/focus the segment divides into individual White vs. Brown percentages alongside the custom popover breakdown.
- Provide an interactive color legend (hovering or focusing a category highlights that macro bucket across all recipes) and a custom dynamic hover/focus popover on every `%` segment listing its exact ingredients, gram weights, and conversion status (`exact` / `est.` / `edited`) instead of relying on native browser HTML `title` tooltips.
- Exclude mix-ins (`Chocolate`, `Sesame seeds`) from the 100% dough bar by default with an **Include mix-ins** checkbox.
- Provide an **Inspect weights** drawer on every recipe showing exact vs. estimated conversion sources and editable local gram overrides (integrated with **Undo** and version 10 storage).
- In the comparison matrix and Unique view, keep cells icon-free: clicking any ingredient name toggles its verbatim recipe quote inline (with a subtle hover underline/tint), clicking any Column A ingredient header renames it inline (also editable inside the review panel, persisted in `groupLabelOverrides`), and multi-occurrence/merged rows expose direct per-occurrence **Remove from group** controls without needing to add a distinction first.
- Support rapid scanning and editing on larger comparisons via a live ingredient filter (`/` shortcut), **Differences only** toggle (hiding identical staples), clickable **Needs review (N)** filter, row/sidebar-column hover highlighting, a quick URL paste bar on blank studies, 1-click **Add directly** alongside **Review ingredient parsing**, click-to-pin Composition % legend highlights, and a quiet **Undo** toast after study mutations.

**Decision**

Active experiment under user review.

## Experiments 009–011 — Live A/B Prototype Switcher (Formula Workbench, Baseline Diff, Spatial Triage)

**Status:** Active side-by-side prototypes accessible via the top-of-page switcher bar (`ExperimentSwitcher`).

**Question**

Which structural interface architecture best reduces comparison friction on 4–6 real recipes: (1) a full-width sidebar-free canvas linking Composition % fingerprints directly to matrix rows, (2) a baseline-anchored recipe diff view, or (3) direct drag/pick row merging paired with a 1-line keyboard triage bar?

**Representative data**

The four measured chocolate-chip-cookie formulas plus user-imported recipes, sharing identical local state and Undo across all four tabs (`Classic`, `1 · Formula Workbench`, `2 · Baseline Diff`, `3 · Spatial Triage`).

**Approaches**

- **Experiment 009 (`1 · Formula Workbench`):** Replaces the permanent `232px` left sidebar with a compact top recipe chip strip + inline URL import bar, embeds a live `FormulaFingerprint` composition strip inside every recipe column header, and lets clicking any macro bucket (`Fat`, `Sugar`, `Flour & starches`, etc.) cross-filter the ingredient rows directly below (with an inline `Expand full Composition %` toggle).
- **Experiment 010 (`2 · Baseline Diff`):** Pins any selected recipe beside Column A as the reference baseline (`src/domain/baseline-diff.ts`) and renders every other recipe column as explicit `+ Added`, `− omits`, `Base → Variant`, `Same`, and signed `±%` ratio deltas (in both matrix headers and the Composition % view).
- **Experiment 011 (`3 · Spatial Triage`):** Adds a 1-line keyboard-driven review strip (`TriageStrip`: `[S] Same`, `[V] Related variant`, `[D] Split`, `[C] Confirm parse`, `[N] Next`) and enables direct row-onto-row drag-to-merge (with ghost drop preview and keyboard/click `Pick to merge` → `Merge here` parity).

**Observations**

- Users liked the mini formula bar under each recipe header but found terse `F/Fl` / `S/Fl` abbreviations jarring; hover detail is clearer, and human eyes still need the vertically stacked **Composition %** tab to compare bar lengths accurately.
- Baseline Diff was valuable, provided users can freely **Unpin** back to peer comparison rather than being locked into a baseline.
- From Spatial Triage, only direct drag-to-merge felt worthwhile—and dragging must be scoped to an explicit grip so it isn't confused with row reordering; dragging recipe column headers to reorder columns is unambiguous and helpful.
- Having 6+ separate toolbar buttons and a 4-tab switcher created awkward line wrapping and duplicate controls; consolidating display toggles (`Group by role`, `Original quotes`, `Variation details`) into a compact `View ▾` popover and increasing cell font sizes (`17–18.5px`) with tighter padding made the canvas cleaner and more legible.

**Decision (Accepted)**

Retired the 4-tab switcher and sidebar; promoted the unified full-width workspace with opaque hover-popover header formula bars (scoped `.matrix-header-title` styling, visual split bar + aligned `Of recipe` vs. `Of sugar` subdivision table for multi-sugar recipes), the vertically stacked **Composition %** tab, single-page-scrollbar vertical scrolling with frozen recipe header row (`top: 58px`) + horizontal scroll with sticky `Ingredient` column (`left: 0`), soft UX sweet-spot guidance (6-recipe un-scrolled desktop sweet spot, gentle condensation and `Composition %` shortcut past 6 and 12 recipes), click-to-rename study and Excel-style full-width Column A ingredient editing (Enter/blur commits, Esc cancels, no stacked Save/Cancel buttons), lean Column A rows (removed `Every recipe`/`N recipes`/`Unique` subtitles and replaced `N variations` with an inline `N ▾` detail chip), optional `📌` Pin/Unpin baseline mode with tinted diff cells and pixel-centered `+`/`−` badges, drag-to-reorder recipe columns, explicit-grip drag-to-merge rows, a single-row toolbar with a counter-free `View ▾` menu, a single unified **+ Add recipe** entry point, centered `Ingredient` column header, Title/Start Case ingredient labels (`All-purpose Flour`), boolean multi-ingredient filtering (`Flour, Sugar, Chocolate, Butter`), and larger cell typography.

## Experiment 012 — Warm Test-Kitchen Notebook Visual System (`Design.md`)

**Status:** Accepted implementation

**Question**

Can replacing generic OS fallback fonts, 17 ad-hoc pixel sizes, and ~40 hardcoded grays with a dedicated editorial typography pairing, `1.200` modular scale, strict Column A vertical rail, adaptive Light/Dark tokens, and a high-separation Composition % macro palette make ingredient differences easier to discern at a glance without visual noise?

**Representative data**

The four measured chocolate-chip-cookie formulas (including multi-line butter variations, expanded verbatim quotes, white/brown sugar subdivisions, pinned baseline diffs, and Composition % stacked bars) evaluated across Light, Dark, and High-Contrast modes.

**Approach**

- Load `Lora` (display/study title), `Plus Jakarta Sans` (body/table scanning), and `JetBrains Mono` (tabular weights, ratios, and counts) via `next/font/google` in `src/app/layout.tsx` (self-hosted at build time, zero new npm dependencies).
- Refactor `src/app/globals.css` into `@layer reset, tokens, base, components, utilities;` with a `1.200` Minor Third scale (`1rem` base, `0.96875rem` cells, `1.42` unitless cell leading), Preset A typographic difference contrast (`600` calmer charcoal Column A anchor, `400` muted shared cell words, `600` deep-ink differing words with zero background boxes), vertically centered cells, and a left-aligned `Ingredient` header locked on a `30px` rail directly above the first letter of ingredient names (`16px` fixed left gutter for the quiet hover `⋮⋮` drag grip).
- Add full Light/Dark (`Base → Elevated` warm charcoal surfaces) and `prefers-contrast: more` tokens with automatic `prefers-color-scheme` support plus a quiet device-local Light/Dark toggle in the topbar (`src/components/theme-toggle.tsx`).
- Remove the filled green square behind the pinned `📌` button so it stays bare on the tinted baseline header.
- Upgrade `COMPOSITION_BUCKET_META` and `SUGAR_SUBSEGMENT_META` in `src/domain/composition.ts` to the High-Separation Editorial palette (wheat `#d6be96`, butter saffron `#e6a825`, berry-rose sugar `#b83b5e` splitting into `#cb4d70` White / `#892743` Brown, coastal blue liquid `#2a7b9b`, botanical emerald eggs `#388762`, plum cocoa mix-ins `#5c4578`, slate other `#64707d`) so every baking category separates cleanly in both Light and Dark modes with WCAG AA inline label contrast.

**Observations & Decision (Accepted)**

Captured as the repository's visual source of truth in `Design.md` after branch-by-branch visual specimen sign-off across directions, scales, font pairings, optical weights/leading, and composition palettes.

Follow-up matrix refinements accepted on the same canvas:
- **Unified names for confirmed same rows (`View ▾ → Original names`):** When a row is confirmed as `Same ingredient` (or manually merged as identical), cells across that row render the Column A header label uniformly (e.g. `Whole Milk` instead of alternating `Full-fat Milk` / `Whole Milk`), while preserving verbatim recipe quotes on cell click and offering `View ▾ → Original names` to toggle back to each recipe's own wording.
- **Shared-only header fingerprints on `Every recipe`:** Switching to the `Every recipe` tab recomputes each column header's `FormulaFingerprint` bar from only the ingredients shared by every selected recipe (updating popover ratios to `of shared`).
- **Wider Composition % bars & `2%` inline labels:** Compacted the `FAT` / `SUGAR` / `LIQUID` ratio columns (`86px → 54px`), narrowed the recipe column (`224px → 200px`, keeping the legend swatch aligned) and grid gap (`16px → 12px`), expanded the Composition % max-width to `1600px`, and lowered the inline label cutoff to `1.5%` (`3%` in Baker's %) with compact mono typography so `2%` segments sit comfortably inside the bar.
- **Savory Composition % buckets (`Protein` & `Vegetables`) & cooking-aware controls:** Added `Protein` (`#b84a2b`, terracotta rust) and `Vegetables` (`#4d7732`, garden herb olive) to the High-Separation Editorial palette and role grouping so soups, stews, stir-fries, and pasta dishes break down cleanly instead of lumping meat and produce into `Other`, while baking legends stay unchanged when those categories are absent. Baker's % and `/Flour` ratio columns now hide automatically on non-baking studies (letting savory bars expand cleanly across full width even when a small roux, cornstarch slurry, or noodles are present), `Include mix-ins` appears only when mix-ins exist, and quantified serving/garnish items (`1 lb pasta, (for serving)`) stay excluded by default with an **Include serving items** toggle when present.
- **Matrix layout geometry & visual rendering pass:** Switched `.ingredient-row` to CSS `subgrid` under `.ingredient-matrix` (`fit-content(316px)` Column A bounded by `min-width: 216px`), deleting the JS character-count width heuristic (`ingredientColWidth`) and stacking review pills consistently on the `30px` rail beneath ingredient names so long labels like `Review parse + match` never clip labels or disclosure arrows. Replaced the JS `scroll` + `getBoundingClientRect` + `transform: translateY` wide-header workaround with native CSS 2D scrolling (`overflow: auto; max-height: calc(100dvh - 1.5rem)`) when `.is-wide-scroll` is active while preserving single-page scrolling when recipes fit horizontally. Migrated header fingerprint, stacked bar, Baker's %, and ratio tooltips to the browser's Top Layer (`popover="manual"` via `FloatingPopover` with automatic viewport clamping/flipping), removing `overflow: visible` and `z-index` escalation workarounds. Extracted `RecipeEditorModal` and memoized `IngredientMatrixRow`, moved recipe-column hover highlighting off React state into scoped DOM class toggles (`data-recipe-id`), and replaced `requestAnimationFrame` `localStorage` hydration with synchronous `useSyncExternalStore` to eliminate the initial reload flash.

## Next experiments

- Compare sectioned lists against the matrix for recipes with more than 25 ingredients.
- Test whether unique ingredients should be grouped by recipe before alphabetic sorting.
- Test how recipe subsections such as sauce, filling, and garnish affect the matrix.
- Explore an optional proportion view only after quantitative normalization is trustworthy.
