# Ingestion

## Status

The first guarded ingestion slice is implemented for local development. It imports
Schema.org `Recipe` JSON-LD into an editable browser draft. Manual ingredient entry
remains the recovery path when a page has no usable structured data or blocks the
request.

Production URL ingestion is disabled by default. In a production build the route
returns a recoverable `IMPORT_DISABLED` response unless
`RECIPE_URL_IMPORT_ENABLED=true` is configured. Do not set that flag on a public
deployment until a serverless-compatible abuse-control mechanism has been selected
and verified.

## Intended request flow

```text
submitted URL
    -> parse and validate syntax
    -> resolve host and reject non-public destinations
    -> fetch with a pinned, validated destination
    -> validate every redirect
    -> enforce time, redirect, content-type, and size limits
    -> extract Schema.org Recipe JSON-LD with Cheerio
    -> return an editable draft or a clear recoverable failure
```

The endpoint must be stateless. It returns extracted data to the browser and does not retain submitted URLs, page contents, comparisons, or corrections.

## Implemented controls and limits

- Only HTTP and HTTPS are accepted.
- Embedded credentials and non-standard ports are rejected.
- DNS lookup results are checked for non-public IPv4 and IPv6 destinations. The
  request fails closed if any answer is non-public.
- A validated address is pinned into a fresh, non-keepalive Node HTTP(S) agent.
- Redirects are handled manually; every destination is resolved and validated again.
- Wall-clock timeout: 7.5 seconds total across the initial request and all redirects, staying safely within the API route's 10-second `maxDuration`.
- Redirect limit: 3.
- Response-body limit: 2,500,000 bytes, enforced while streaming on both compressed and decompressed bytes (as well as declared content length when present).
- Accepted media types: `text/html` and `application/xhtml+xml`.
- `Accept-Encoding: gzip, deflate, br, identity` with bounded streaming decompression via Node's `zlib` so compressed pages are decoded safely without allowing decompression bombs.
- POST request bodies are JSON and limited to 4,096 bytes.
- API responses are `no-store`; errors expose stable public messages rather than
  internal network details.
- The endpoint does not emit submitted URLs or extracted content to application logs.

The fetcher uses built-in Node networking for DNS pinning. Cheerio is confined to
parsing the already bounded HTML response and has no network access.

## Release gate

Do not expose URL ingestion publicly until all of the following are implemented and tested:

- HTTP and HTTPS only.
- Embedded credentials and unsupported ports rejected.
- Loopback, link-local, private, reserved, and otherwise non-public destinations rejected for IPv4 and IPv6.
- DNS results validated and pinned for the outgoing connection.
- Every redirect resolved and validated independently.
- Short timeout, small redirect cap, expected content-type allowlist, and bounded response body.
- Errors avoid internal network details and do not echo complete submitted URLs.
- Full URLs, query strings, and extracted content excluded from logs.
- A serverless-compatible abuse-control or rate-limiting mechanism verified in the deployment environment.
- Behavioral integration tests cover redirects, limits, timeouts, invalid content, and failure recovery.

An in-memory counter inside one serverless process is not sufficient rate limiting because other processes do not share it.

## Extraction order

Extraction lives in `src/ingestion/extract-json-ld.ts` and runs through five explicit, deterministic tiers in strict priority order:

1. **Schema.org JSON-LD** — Parse `<script type="application/ld+json">` blocks (with a conservative retry escaping raw control characters inside JSON string literals when needed) and find objects whose `@type` is `Recipe`.
2. **Schema.org Microdata** — If no usable JSON-LD recipe is found, scan `[itemscope][itemtype*="schema.org/Recipe"]`, reading direct `itemprop` fields without crossing nested `itemscope` boundaries.
3. **RDFa** — If Microdata is absent, scan `[typeof*="Recipe"]` containers and extract `[property="recipeIngredient"]` / `[property="ingredients"]` nodes.
4. **Microformats (`h-recipe`)** — Scan `.h-recipe` containers and extract `.p-ingredient` / `.ingredient` entries (plus `.p-name` and `.p-yield`).
5. **Conservative semantic HTML fallback** — Only when no structured recipe metadata exists, locate a heading (`h1`–`h4`, or bold heading-like block) labeled `Ingredients` (or localized equivalents such as `Zutaten`, `Ingrédients`, `Ingredientes`, `Ingredienti`, `材料`) inside `<main>` / `<article>` / `<body>` (excluding `<nav>`, `<aside>`, `<header>`, `<footer>`), collect adjacent `<ul>`/`<ol>` ingredient items (supporting short subsection sub-headings before the next major section like `Instructions`/`Method`), reject prose or link-heavy lists, and attach an explicit review warning in the editable draft.

Across all tiers:

- Require at least two string ingredient lines and decode HTML entities in extracted titles, yields, and ingredient lines.
- If several usable recipes are embedded, select the one with the most ingredient lines and show a warning in the editable draft.
- Return title, yield/servings when present, decoded ingredient strings, final URL, and source hostname.
- Fall back to manual entry (with Smart Full-Recipe Paste in `src/domain/smart-paste.ts`, which strips bullets/checkboxes, skips subsection labels, and trims pasted story/directions outside the ingredient section while leaving plain ingredient lists untouched) when reliable extraction is unavailable.

Do not add a headless browser or site-specific bypass without explicit approval. Site-specific parsing requires a minimal sanitized fixture and a behavioral test.

## Fixture policy

Fixtures contain only the smallest fragment required by a test—for example, one structured-data script or a few ingredient-list elements. Do not commit entire copied webpages.

Network-boundary tests use a controlled local HTTP server or injected deterministic
responses. They do not depend on third-party recipe sites remaining stable.
