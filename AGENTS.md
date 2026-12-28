# Recipe Comparison Analyser — Repository Guidance

## Mission

Build a public, ingredient-first recipe comparison website. Given several recipe URLs, the product should make it fast and enjoyable to see:

- ingredients shared by every recipe;
- ingredients shared by only some recipes;
- ingredients unique to each recipe; and
- uncertain ingredient matches that may need user correction.

The first version is a comparison tool. Recipe generation, culinary teaching, taste prediction, and outcome prediction are out of scope.

## Current Product Boundaries

- Public, non-commercial prototype.
- No accounts, authentication, or authorization.
- No database or server-side study persistence.
- Comparisons and corrections are stored only on the user's device and may be disposable.
- No download, synchronization, or public share links in the first version.
- No external AI or language-model dependency.
- A small server component may fetch and extract submitted recipe URLs, but it must remain stateless.

Do not expand any of these boundaries without explicit user approval and an update to this file and the relevant documentation.

## Intended Stack and Deployment

- Use one TypeScript application and one deployment unit.
- Prefer Next.js with the Node.js runtime and npm unless the established scaffold proves otherwise.
- Keep the source repository on GitHub.
- Target Vercel Hobby while the application remains personal and non-commercial.
- Do not introduce a Python service, second runtime, database, queue, or background worker without explicit approval.

The repository uses a native Next.js App Router scaffold with source under `src/`.

## Architectural Boundaries

Keep the product pipeline explicit:

1. **Ingestion** validates a submitted URL, fetches a bounded public response, and extracts the recipe's original data.
2. **Processing** deterministically normalizes and groups ingredients without discarding source wording.
3. **Output** renders comparisons and owns visual experiments, user corrections, and device-local state.

Required dependency direction:

```text
UI / visualizer -> processing domain model
server endpoint -> guarded ingestion -> extraction
ingestion -> shared recipe types
processing -> shared recipe types
```

- Do not put extraction or ingredient-matching rules inside React components.
- Do not put domain logic directly in route handlers.
- Keep ingestion, processing, and visualization independently testable.
- The browser owns studies and corrections. The server must not become an implicit persistence layer.
- Prefer small, explicit modules over framework magic or speculative abstractions.

## Recipe Data Invariants

- Preserve every original ingredient line exactly as extracted or entered.
- Store normalized or canonical values in separate fields. Never overwrite source text.
- Distinguish ingredient family, exact ingredient, preparation, quantity, unit, and source wording when the data model supports them.
- Treat a missed match as safer than a false merge.
- Never silently merge an uncertain match.
- High-confidence and suggested matches must be visibly distinguishable in the UI.
- Suggested matches must retain the exact differing source terms and remain correctable.
- Never silently drop an ingredient because parsing or normalization failed.
- Quantity-independent presence comparison remains the default view. Opt-in deterministic weight normalization and Recipe Composition % comparison (explicit recipe mass units first, then an inspectable staple density table with local gram overrides) are permitted as a separate factual view without implying taste or outcome prediction.

## URL Ingestion Security

The public URL-fetching endpoint is the repository's strictest security boundary. Treat every submitted URL and every remote response as hostile.

- Accept only `http` and `https` URLs that resolve to public destinations.
- Reject embedded credentials, loopback addresses, link-local addresses, private networks, unsupported ports, and malformed hosts.
- Resolve and validate the destination before fetching.
- Revalidate every redirect destination; do not trust the initial URL after a redirect.
- Enforce a short timeout, a small redirect limit, a response-size limit, and an allowlist of expected content types.
- Stream or bound response reads; do not download an unbounded page into memory.
- Fail closed when destination safety cannot be established.
- Do not bypass authentication, paywalls, access controls, robots challenges, or anti-bot measures.
- Do not add headless-browser scraping without explicit approval and a security review.
- Do not log full submitted URLs, query strings, extracted recipe content, or user corrections.
- Keep error messages useful without exposing internal network details.
- A public release must include a verified abuse-control or rate-limiting strategy. Per-process in-memory limits alone are not sufficient for a serverless deployment.

If critical URL validation or redirect protection is missing, stop feature work on ingestion and fix that boundary first.

## Extraction Policy

- Prefer structured recipe metadata when present.
- Use conservative HTML extraction only when the result can be explained and tested.
- Fail clearly into manual correction or entry when extraction is incomplete or unreliable.
- Do not claim universal website support.
- Avoid accumulating opaque, site-specific selectors.
- Any site-specific extraction rule requires a minimal sanitized fixture, a behavioral test, and a short explanation of why a general rule is insufficient.
- Test fixtures must contain only the minimal HTML or structured data required for the behavior under test. Do not store complete copied webpages.

## Ingredient Matching Policy

- Matching must be deterministic, inspectable, and reproducible.
- Keep aliases and normalization rules in focused domain modules rather than scattered conditionals.
- Every new equivalence rule requires:
  - a positive test demonstrating the intended match; and
  - at least one nearby negative test demonstrating what must remain distinct.
- Example: if caster sugar matches granulated sugar, powdered sugar must remain distinct unless a separately justified rule says otherwise.
- Prefer explicit rules over fuzzy matching. Any fuzzy method requires documented thresholds, confidence behavior, and regression coverage before use.
- Corrections in one browser study do not silently alter global matching behavior.

## Device-Local State

- Browser storage is for small, device-local studies and corrections only.
- Treat local studies as disposable in the first version.
- Version the stored payload shape from the beginning.
- Parse and validate stored data before use; never trust browser storage merely because the application wrote it.
- Do not add synchronization, backup, export, or migration infrastructure until requested.
- Keep persistence behind a small adapter so the choice between `localStorage` and IndexedDB does not leak through the UI.

## Verification and Definition of Done

Separate fast **iteration checks** during active back-and-forth work from full **pre-commit / release checks** so verification stays high-signal without slowing down visual or exploratory edits.

### Iteration checks (during active work)

- **Pure CSS / copy tweaks** (typography, spacing, colors, wording tweaks with no DOM or logic changes): skip `next build` and E2E; inspect visually in `npm run dev`, or batch multiple UI tweaks before running one Playwright pass at the end.
- **Domain, parser, storage, or component logic edits**: chain fast checks into one synchronous command (`eslint`, `tsc`, and targeted `npx vitest run <changed-file>` or `npx playwright test -g "<spec>"`) using `;` in PowerShell so they finish in a single turn without running a full build or full suite after every small tweak.
- **Keep coverage proportional to risk**: do not restrict testing so tightly that edge cases or cross-cutting regressions slip through. Widen to related test files or the full `npm test` suite whenever changing shared modules, matching rules, parsing invariants, or state shapes.
- **URL ingestion or security-boundary edits**: always run the ingestion integration tests immediately.

### Pre-commit / release checks (“done” for a feature batch or before committing)

Before committing or declaring a milestone / feature batch complete, run the full gate (`npm run check` + `npm run test:e2e`) and ensure all applicable checks below pass:

- unit tests for ingredient normalization and grouping;
- positive and negative regression cases for changed matching rules;
- minimal sanitized fixtures for extraction behavior;
- integration tests for URL validation, redirects, response limits, timeouts, and extraction fallbacks;
- a browser-level test of the URL-to-comparison workflow (`npm run test:e2e`);
- lint, type-check, automated tests, and production build passing (`npm run check`); and
- manual visual checking when layout or interaction behavior changes.

Tests must validate behavior, not implementation trivia. Do not claim a URL-ingestion change is safe based only on unit tests of helper functions.

```text
Install:      npm install
Develop:      npm run dev
Lint:         npm run lint
Type-check:   npm run typecheck
Test:         npm test
Browser test: npm run test:e2e
Build:        npm run build
Full check:   npm run check
```

## Documentation Sources of Truth

Maintain these documents alongside implementation:

- `README.md` — setup, everyday commands, product scope, and deployment overview.
- `docs/ingestion.md` — request flow, security controls, extraction order, failure behavior, limits, and fixture policy.
- `docs/processing.md` — ingredient record model, normalization, grouping, confidence, invariants, and examples.
- `docs/visualizer-experiments.md` — visual hypotheses, experiments, observations, and accepted or rejected approaches.

Update the relevant document when behavior or architecture changes. Do not let important decisions live only in chat history or code comments.

For visualizer experiments, record:

- the question being tested;
- the representative recipe data used;
- the interaction or visual approach;
- what was observed;
- the decision and its reason; and
- whether the result is provisional or accepted.

## Dependencies and Change Discipline

- Ask for approval before adding a production dependency.
- Prefer platform and framework capabilities before adding libraries.
- Explain why a dependency is needed, what boundary it occupies, and how difficult it would be to remove.
- Do not introduce abstractions without at least two present use cases.
- Keep `main` deployable.
- Use GitHub Issues as the source of truth for planned work once a GitHub repository is connected.
- Keep commits focused and do not mix unrelated refactors with behavior changes.
- Never commit secrets, copied production pages, or private user data.

## Readability and Explicitness Standards

To keep the codebase auditable, maintainable, and easy to onboard onto:

- Explain non-trivial framework behavior and architectural changes in plain language.
- Keep side effects and server/client boundaries visible.
- Prefer framework-native conventions over custom metaprogramming or clever indirection.
- Do not accept generated code that cannot be traced through the ingestion, processing, and output pipeline.
- For unfamiliar APIs, verify behavior against primary documentation and record important constraints.
- When a change introduces a new concept, summarize what owns it, where it lives, what goes in, what comes out, and how it is tested.

## Provisional Decisions to Revisit

The following remain intentionally undecided and must not be settled accidentally:

- Global abuse-control or rate-limiting mechanism.
- `localStorage` versus IndexedDB.
- Confidence representation and correction interaction.
- Maximum recipes and ingredients shown simultaneously.
- Representation of recipe subsections such as sauce, filling, and garnish.

Revisit these decisions explicitly when the first end-to-end URL-to-comparison slice is designed.

The first ingestion slice uses Cheerio only for bounded HTML parsing. Its concrete
network limits and production feature gate are recorded in `docs/ingestion.md`.
The first ingredient record shape and parsing-review behavior are recorded in
`docs/processing.md`; they remain deliberately conservative and quantity-agnostic.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
