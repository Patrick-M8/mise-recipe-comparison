# Mise — Recipe Comparison Analyser

Mise is an ingredient-first web application for comparing multiple recipes side by side. It highlights which ingredients every recipe shares, which appear in only some versions, and which make each recipe distinct—without AI dependencies, accounts, or server-side storage.

## Product scope

Mise answers three factual questions:

1. Which ingredients appear in every selected recipe?
2. Which appear in only some recipes?
3. Which ingredients make one recipe unique?

It does not predict taste or outcome and does not generate a new recipe. Ingredient matching is deterministic, and uncertain groupings remain visibly reviewable and correctable by the user.

## Engineering highlights

- **Hardened URL ingestion (`src/ingestion/`):** Stateless Next.js route handler with DNS resolution validation, pinned IP lookups (SSRF & DNS-rebinding defense), private IPv4/IPv6 blocking, per-redirect revalidation, and bounded streaming decompression across `gzip`, `deflate`, and `br` payloads.
- **5-tier recipe metadata extraction (`src/ingestion/extract-json-ld.ts`):** Deterministically extracts Schema.org JSON-LD, Microdata, RDFa, `h-recipe` microformats, and a conservative semantic HTML fallback with sanitized minimal test fixtures.
- **Deterministic ingredient parsing & matching (`src/domain/`):** Combines an offline-trained **Linear-Chain Conditional Random Field (CRF)** sequence tagger (`scripts/train-ingredient-crf.ts`), explicit alias rules, compositional modifier decomposition, Germanic compound splitting, and multilingual synonym lookup—with zero runtime LLM calls.
- **Reproducible open-license food catalogs (`scripts/build-food-catalogs.mjs`):** Compiles compact, auditable JSON catalogs from USDA FoodData Central SR Legacy and OpenFoodFacts into `src/data/`.
- **Recipe Composition % & Baker's Ratio view (`src/components/composition-view.tsx`):** Converts explicit mass units first, then falls back to inspectable staple densities and local gram overrides, with optional pinned-baseline diffing.
- **Modern web platform craft:** CSS `@layer` design tokens, adaptive light/dark workbench theme with high-contrast overrides, CSS `subgrid` matrix alignment, and native Top Layer `popover="manual"` tooltips.
- **Verified quality:** 287 Vitest unit and integration tests plus Playwright end-to-end tests covering the comparison, review, parsing, and persistence workflows.

## Architecture

```text
ingestion -> processing -> visualizer
                 |             |
          deterministic     device-local
             grouping          study
```

- `src/domain` owns recipe types, normalization, parsing, weight math, and comparison behavior.
- `src/ingestion` owns URL validation, bounded fetching, and structured-data extraction.
- `src/data` contains sample recipes, compiled open-license food catalogs, and offline CRF weights.
- `src/storage` owns the versioned browser-storage adapter.
- `src/components` renders the interactive comparison matrix, composition charts, and editor modal.
- `src/app` contains the Next.js routes and global CSS design system.

The thin POST route at `src/app/api/recipes/extract/route.ts` delegates to ingestion modules and retains no data. URL importing is enabled in development and disabled by default in production until deployment-level abuse controls are verified. Its security design and limits live in [`docs/ingestion.md`](docs/ingestion.md).

## Commands

```bash
npm install
npm run dev
npm run lint
npm run typecheck
npm test
npm run build
```

Run the complete non-browser verification suite with `npm run check`.

Playwright requires a browser installed locally:

```bash
npx playwright install chromium
```

For the browser test, keep `npm run dev` running in one terminal and run this in a second terminal:

```bash
npm run test:e2e
```

## Documentation

- [`docs/ingestion.md`](docs/ingestion.md) — URL safety, SSRF defenses, and extraction order.
- [`docs/processing.md`](docs/processing.md) — ingredient model, CRF parser, normalization, and matching rules.
- [`docs/visualizer-experiments.md`](docs/visualizer-experiments.md) — visual hypotheses, evaluations, and design decisions.
- [`Design.md`](Design.md) — typography, color tokens, and layout specification.
- [`AGENTS.md`](AGENTS.md) — repository architecture and contributor guidelines.

## Data sources and attribution

- **USDA FoodData Central (SR Legacy)** — Public Domain (**CC0 1.0**), compiled into [`src/data/usda-portion-catalog.json`](src/data/usda-portion-catalog.json).
- **OpenFoodFacts Ingredients Taxonomy** — **Open Database License (ODbL 1.0)**, compiled into [`src/data/openfoodfacts-synonyms.json`](src/data/openfoodfacts-synonyms.json). Derived synonym data remains available under ODbL terms.
- **FAO/INFOODS Density Database v2.0** and **King Arthur Baking** — referenced for curated staple density values in [`src/domain/portion-weights.ts`](src/domain/portion-weights.ts).

## Persistence and deployment

Studies are stored only in the current browser and may be lost when browser data is cleared. There are no accounts or server-side records. The intended deployment is a single Next.js application on Vercel Hobby while the project remains personal and non-commercial.

Do not enable `RECIPE_URL_IMPORT_ENABLED=true` on a public deployment until the release gate in [`docs/ingestion.md`](docs/ingestion.md) is satisfied. The visualizer and manual-entry fallback remain usable without that flag.

## License

Source code is licensed under the [MIT License](LICENSE). See **Data sources and attribution** above for third-party dataset licenses.
