# Ingredient Processing

## Goal

Convert complete source ingredient lines into a conservative presence comparison without erasing their wording or implying quantitative equivalence. A missed match is safer than a false merge.

## Record model

Each ingredient currently preserves:

- `original` — the source or user-entered text, unchanged;
- `quantityText` — the source quantity token, without conversion;
- `unit` — the source unit token, without conversion;
- `alternateMeasurements` — zero or more parenthetical measurements, each retaining
  its own quantity and unit without conversion;
- `ingredientName` — the editable identity used for matching;
- `preparation` — comma-delimited or otherwise explicitly identified preparation text;
- `parseConfidence` and `parseNote` — whether the deterministic line parse needs review;
- `normalizedName` — a lowercase, whitespace-normalized form of `ingredientName`;
- `groupKey` — the deterministic comparison group;
- `groupLabel` — the human-readable group name; and
- `confidence` — whether an alias-based group match is confirmed or suggested; and
- `distinctions` — zero or more structured differences within a family, each with a
  label and a kind such as technique, preparation, specification, variety, or form.

Quantity and unit are retained for context but are not converted or compared. Recipe subsections remain a future extension.

## Line parsing

Rules live in `src/domain/ingredient-line-parser.ts`. They recognize a deliberately
limited set of leading quantities and units, then separate preparation only when
punctuation or a narrow phrase makes that role reasonably clear.

Examples:

- `225 g unsalted butter, softened` → quantity `225`, unit `g`, identity
  `unsalted butter`, preparation `softened`;
- `2 1/4 cups all-purpose flour` → identity `all-purpose flour`;
- `2 and 1/4 cups (281g) all-purpose flour (spooned & leveled)` → primary
  measurement `2 and 1/4 cups`, alternate measurement `281 g`, identity
  `all-purpose flour`, preparation `spooned & leveled`;
- `3/4 cup (170g/12 Tbsp) unsalted butter, melted & cooled for 5 minutes` →
  primary measurement `3/4 cup`, alternate measurements `170 g` and `12 Tbsp`,
  identity `unsalted butter`, preparation `melted & cooled for 5 minutes`;
- `3/4 cup (150g) packed light or dark brown sugar` → preparation `packed`,
  unresolved identity `light or dark brown sugar`, and a yellow alternative warning;
- `2 cups semisweet chocolate chips ((12oz))` places `12 oz` in
  `alternateMeasurements`, leaves identity `semisweet chocolate chips` clean, and
  auto-populates `Semisweet` (`variety`) and `Chips` (`form`) distinctions;
- `1 ½ cups all-purpose flour` and `1-1/2 tsp baking soda` recognize mixed
  space-separated Unicode and hyphenated fractions cleanly;
- `1 cup salted butter ((softened to room temperature))` unwraps doubled plugin
  parentheses into identity `salted butter` and preparation `softened to room
  temperature`, automatically populating `Salted`, `Softened`, and `Room temperature`
  distinctions inside the Butter family;
- `1 cup of all-purpose flour` and `2 cloves of garlic` strip the leading `"of "`
  only after a recognized unit, so names like `bicarbonate of soda` remain intact;
- shorthand cookbook units such as `1 c. all-purpose flour`, `1/3 c. milk`,
  `1 pt. heavy cream, for whipping`, `1 c. sugar, divided`, `1 qt.`, `1 gal.`,
  `2 T.` (tablespoon) vs. `1 t.` (teaspoon), `tbs.`, and `pkg.` are recognized in
  both line parsing and weight normalization (requiring whitespace after the unit
  token so words like `carrots`, `celery`, or `packaged` are never misread);
- `2 large eggs` → quantity `2`, no unit, identity `large eggs`;
- `1 (14 ounce) can diced tomatoes` retains the package size and is marked for
  review;
- `1 cup butter or margarine` remains one unresolved identity and is marked for
  review rather than silently choosing an alternative;
- coordinate pre-nominal adjectives separated by commas (`1 pound (450 g) boneless, skinless chicken thighs (4 to 5 thighs)`, `1 boneless, skinless chicken breast (about 175g)`, `1 lb raw, peeled, deveined shrimp, tails removed`, `2 cups fresh, ripe tomatoes, seeded and diced`) stay intact inside `ingredientName` instead of splitting at the adjective comma, while true food nouns before a comma (`1 orange, peeled`) still split preparation cleanly;
- combined salt-and-pepper seasoning lines (`Fine sea salt and freshly ground black pepper, to taste`, `Salt & pepper to taste`) auto-split in `parseIngredientLines` into separate `Salt` and `Black pepper` records with their shared `to taste` preparation preserved, while single-dish `and` phrases (`macaroni and cheese`, `half and half`) remain unsplit;
- informal/container count units (`batch`, `recipe`, `handful`, `bunch`, `loaf`, `box`, `bag`, `jar`, `container`, `carton`, `block`, `sheet`, `pack`) are parsed as units; when a trailing parenthetical provides a quantifiable weight or volume measurement for the same ingredient (`1 batch homemade egg noodles (, or 4 cups dry egg noodles, ...)` → `4 cups`, `1 bunch fresh cilantro (about 1/2 cup chopped)` → `about 1/2 cup`, `1 box farfalle (16 oz, uncooked)` → `16 oz`), that quantifiable measurement is promoted into primary `quantityText` / `unit` while preserving the verbatim original text — unless `quantityText` already carries an explicit package size (`1 (14-oz) can crushed tomatoes (about 1¾ cups)` retains exact `14 oz`), and cross-ingredient substitutions on standard units (`1 cup butter (or 150g margarine)`) are never overwritten;
- multi-format alternate and secondary measurements are recognized across international blogs: semicolon/comma alternates (`1/2 cup (8 Tbsp; 113g) unsalted butter`), dual-unit shorthands (`(320g/ml)`), slash or `or` secondary measures (`1.5 lb / 750 g chicken thigh fillets`, `1 rounded tbsp or 4 tsp Thai green curry paste`), non-container multi-item total counts (`28 (42 grams,⅓ cup) whole raw cashews` uses `42 g` total rather than multiplying by 28), unquantified imprecise unit prefixes (`Pinch of salt`, `Handful of fresh basil leaves`, `sprinkle of cornmeal`, `thumb-sized piece ginger grated`), leading `optional:` markers, trailing footnote markers (`*`, `- see note`), and whole spice `cloves` (`2 to 4 cloves ((optional))`) distinguished from garlic `cloves` unit;
- comma-free trailing preparation/serving phrases common in JSON-LD feeds (`2-3 mushrooms thinly sliced`, `2 spring onions shredded`, `1 garlic clove finely chopped`, `2 tbsp sweetcorn canned or frozen`, `2 tsp soy sauce plus extra for serving`, `225g new potatoes cut into chunks`, `1 green chilli deseeded and finely chopped (optional)`, `small bunch coriander stalks and leaves chopped separately`) separate cleanly into `ingredientName` + `preparation` (looping chained trailing parentheticals and prep phrases while leaving leading-participle names like `diced tomatoes` and `fresh or frozen blueberries` untouched);
- **Multilingual units, European decimal commas & Smart Paste:** `src/domain/quantity-parser.ts`, `src/domain/ingredient-line-parser.ts`, and `src/domain/weight-normalization.ts` support European decimal commas (`1,5 kg Kartoffeln`, `0,75 dl`) while distinguishing thousands separators (`1,000 g`), partitive prepositions after units (`200 g de farine`, `2 c. à s. d'huile d'olive`, `2 cdas de aceite de oliva`), and multilingual volume/count units (`cl`, `dl`, German `EL`/`TL`/`Zehe`/`Scheibe`/`Stück`, French `c. à s.`/`c. à c.`/`gousse`/`tranche`/`verre`, Spanish/Italian `cda`/`cdta`/`taza`/`diente`/`spicchio`, and Japanese `大さじ`/`小さじ`/`カップ`/`合`/`片`/`個`/`本`). `src/domain/smart-paste.ts` cleans full pasted recipe text in the Add Recipe modal (stripping bullets/checkboxes, discarding preamble before `Ingredients:` and instructions after `Method:`/`Instructions:`/`Zubereitung:`, and skipping subsection headings while preserving plain ingredient lists verbatim);
- **Token-stream & Linear-Chain CRF sequence tagger (`src/domain/ingredient-tokenizer.ts`, `src/domain/ingredient-crf-features.ts`, `src/domain/ingredient-crf-tagger.ts`):** When the fast deterministic prefix parser finds no leading quantity/unit, a guarded fallback runs an exact Viterbi Linear-Chain CRF sequence tagger over 7 culinary token labels (`QTY`, `UNIT`, `NAME`, `PREP`, `COMMENT`, `SIZE`, `SEP`) trained offline via `scripts/train-ingredient-crf.ts` into a compact, inspectable weight table (`src/data/ingredient-crf-weights.json`, 16.7 KB, zero runtime ML libraries). This parses reversed-order cookbook formats (`Chicken thighs, boneless: 1.5 lbs (750g), cut into chunks`, `All-purpose flour, sifted - 250 g (2 cups)`, `Garlic, 3 cloves, minced`, `Soy sauce (low-sodium) 2 Tbsp`, `Olive oil — 2 tbsp (for frying)`, `Eggs: 2 large, beaten`, `Farine de blé : 250 g`, `Olivenöl, 2 EL`) and Japanese prefix/suffix formats (`大さじ2 醤油`, `小さじ1/2 塩`, `醤油 大さじ2`, `鶏もも肉 300g`, `玉ねぎ 1個`), while guarding non-measurement digits (`2% milk`, `Tipo 00 flour`, `Chinese 5-spice powder`, `Salt (see note 1)`, `cut into 1 inch cubes`) and using exact backward-Viterbi max-marginal confidence margins to flag uncertain decodes as `suggested`.

Parsing never changes `original`. The add-recipe flow presents every parsed part in
an editable review screen. Editing a field or selecting **Looks right** confirms that
row. Unconfirmed parses remain in the same yellow review tier as suggested matches.

Leading preparation is recognized through a small ingredient-agnostic instruction
vocabulary, such as `packed`, `melted`, `softened`, `sifted`, and `cooled`, with
optional modifiers such as `firmly` or `lightly`. The rule is not tied to brown sugar.

## Matching rules

Rules live in `src/domain/ingredient-normalization.ts`. They are explicit lookup rules rather than fuzzy similarity, supplemented by conservative regular-plural folding (`carrots` → `carrot`, `blueberries` → `blueberry`) on fallback keys while protecting invariant words (`molasses`, `couscous`, `hummus`, `greens`, etc.).

Examples:

- `bicarbonate of soda` → `Baking soda` with confirmed confidence;
- `caster sugar` → `Granulated sugar` as a suggested grouping with a `Caster` form distinction, and bare `sugar` → `Granulated sugar` as a suggested grouping (so `1 c. sugar, divided` matches granulated sugar for review and quantifies at `200 g/cup` while keeping brown, powdered, and coconut sugars distinct);
- `powdered sugar` (`confectioners' sugar`, `icing sugar`) forms its own family distinct from granulated sugar;
- `butter`, `unsalted butter`, and `browned butter` share the Butter family with `Unsalted` (specification) and `Browned` (technique) distinctions;
- `light brown sugar`, `dark brown sugar`, `sea salt`, `kosher salt`, `semisweet chocolate chips`, `dark chocolate chunks`, `extra-virgin olive oil`, `yellow onion`, and `cherry tomatoes` populate structured distinctions inside their respective families;
- `peanut butter`, margarine, and ghee remain outside the Butter family; and
- `egg yolk` and `egg white` remain separate families from `Whole egg`.

The preparation-distinction vocabulary remains explicit and conservative:
`melted`, `softened`, `cooled`, `room temperature`, `chilled`/`cold`, `toasted`, `roasted`, `sifted`, and `packed`.

Every rule addition requires a positive match test and a nearby negative case that must remain distinct.

Family membership does not claim that ingredients are interchangeable or serve an
identical culinary function. It only preserves a user-reviewable relationship for
comparison.

## Comparison classes

For the currently selected recipe set:

- **common** means present in every selected recipe;
- **shared** means present in more than one but not all selected recipes; and
- **unique** means present in exactly one selected recipe.

These classes are recomputed whenever the selected recipes or local correction decisions change.

Common/shared/unique is calculated at the family level. Each comparison group also
derives a deterministic culinary `role` (`dry-base`, `fat`, `sweetener`, `liquid-dairy`,
`egg`, `leavener-salt`, `flavor-mixin`, `aromatics`, or `other`) via
`inferIngredientRole` for optional section grouping in the UI. Distinctions are
summarized inside that family by dimension. For example, four Butter occurrences can
remain **common** while the technique summary reports `Browned — 1 recipe` and
`Unspecified — 3 recipes`.

## Corrections

Before insertion, parsed quantity, unit, ingredient identity, and preparation are
editable, and composite lines such as `1 large egg + 1 egg yolk` can be split into
separate editable rows inside the parsing review screen while preserving the original
source line. Custom recipes can also be edited in place after insertion.

After insertion, unresolved parsed identities can be confirmed from the comparison
matrix, split rows can be rejoined to their default family, and any two rows can be
merged locally into a chosen group. Multi-occurrence family matches have three
decisions:

- **Same ingredient** confirms an exact relationship and hides proposed distinctions;
- **Related variant** keeps the family match and preserves editable distinctions; and
- **Different ingredients** separates the occurrences in the current study.

Distinction labels and kinds can be corrected per occurrence before a related-variant
decision is confirmed. Confirmed relationships remain editable. Choosing **Same
ingredient** hides proposed distinctions but does not destroy them, so the decision
can be reversed. These choices belong to the current browser study; they do not modify
global rules.

The browser-storage payload is version 8. Version 1–7 studies migrate automatically
into version 8, re-parsing legacy unparsed parenthetical or fraction entries,
clearing stale blank distinction overrides, and preserving confirmed parse decisions
across both sample and custom recipes.

## Weight normalization & Composition %

Opt-in deterministic weight conversion lives in `src/domain/quantity-parser.ts`,
`src/domain/portion-weights.ts`, `src/domain/weight-normalization.ts`, and
`src/domain/composition.ts`.

Conversion precedence is explicit and auditable:

1. **Local user gram override** (`weightOverrides` in version 10 browser storage);
2. **Exact mass unit** (`g`, `kg`, `mg`, `oz`, `lb`) from the primary measurement or
   any `alternateMeasurements` (so `2 and 1/4 cups (281g)` uses `281 g` directly);
3. **Package net weight / fluid volume** extracted from parenthetical or multiplied container syntax such as
   `2 (14.5 oz) cans diced tomatoes` (`822.1 g`), `1 (400g) tin chickpeas` (`400 g`),
   `1 (28-ounce can) whole peeled tomatoes` (`793.8 g`), `1 (15oz can) kidney beans` (`425.2 g`),
   `1 x 340g/12oz can evaporated milk` (`340 g`, preferring explicit metric grams over imperial ounces rather than assuming a hardcoded can size),
   or `1 (13.5 fl oz) can full-fat coconut milk` (`405 g`);
4. **Exact butter sticks** (`113.4 g / stick` on the Butter family);
5. **Curated open-license portion & density table (`src/domain/portion-weights.ts`) backed by the compiled USDA FoodData Central SR Legacy catalog (`src/data/usda-portion-catalog.json`, `src/domain/food-catalog.ts`)**:
   - Curated entries (~165 high-frequency staples sourced from **USDA FoodData Central CC0 1.0 Public Domain**, **FAO/INFOODS Density Database v2.0**, and **King Arthur Baking**) take priority;
   - Any food not in the curated table falls back to a build-time compiled catalog of **836 verified USDA SR Legacy CC0 whole foods** generated deterministically by `scripts/build-food-catalogs.mjs` (carrying USDA-derived culinary roles, fruit flags, cup densities, prep-specific cup densities, whole-item/size weights, and culinary unit weights for long-tail ingredients such as `quinoa`, `butternut squash`, `kale`, `leek`, `brussels sprouts`, `mango`, `hoisin sauce`, `blue cheese`, `salmon` fillets, and `pecans`);
   - **Size-aware produce & egg counts** (`small`, `medium`, `large`, `extra-large`,
     `jumbo`, defaulting unqualified produce counts like `2 carrots` to USDA `medium`);
   - **Culinary unit counts** (`clove`, `head`, `stalk`, `rib`, `slice`, `strip`,
     `fillet`, `bunch`, `leaf`, `sprig`, `spear`, `ear`, `wedge`, `kernel`,
     including trailing unit phrasing like `3 garlic cloves` or `2 celery stalks`);
   - **Prep-aware cup densities** (e.g., `cooked` vs. `uncooked` rice, `dried` vs. `cooked`
     chickpeas, `grated` vs. `shredded` cheese, `sliced` vs. `chopped` produce), always
     preferring the state named in `ingredientName` over negated warnings in `preparation`
     (such as `"Do NOT use canned or cooked chickpeas"`);
   - **Alternative-density consensus & merge fallback:** Unresolved `"A or B"` lines
     (e.g., `900ml chicken or vegetable stock`, `1 cup butter or margarine`) resolve volume/count weight only when both
     sides have verified entries agreeing within 5% (diverging pairs like `honey or granulated sugar`
     and unknown pairs like `butter or mystery spread` remain `unconvertible`). Same-family `"or"`
     lines (e.g., `low-sodium chicken stock or [homemade chicken stock]`) unwrap blog link
     brackets, ignore non-identity source/quality prefixes (`homemade`, `store-bought`, `organic`,
     `good-quality`), and resolve straight into their shared family (`Chicken broth`, `suggested`)
     so they group and convert immediately. Manual row merges
     (`ingredientGroupOverrides`) also supply a fallback `groupKey` so merging an unlisted
     ingredient into a known staple unlocks its density and macro bucket locally.
   - Every estimate surfaces its data source inside **Inspect weights** (e.g.,
     `USDA FDC: 2 medium × 61 g`) and unlisted/ambiguous items stay `unconvertible`
     rather than silently guessing.

Macro composition bars group converted weights into `Flour & Starches`, `Fat`, `Sugar`,
`Liquid & Dairy`, `Protein`, `Vegetables`, `Eggs`, and optional `Mix-ins` (excluded from the 100% dough/batter
bar by default, toggleable via **Include mix-ins**) and quantified serving/garnish items such as
`1 lb pasta, (for serving)` (excluded by default via `includeServingItems: false` without excluding
core ingredients annotated with `"plus more for serving"`, toggleable via **Include serving items**).
Baker's % and `/Flour` ratio columns activate only when a recipe contains structural baking flour
(`>= 50 g` and `>= 12%` of formula weight from flours/meals/oats, not pasta, noodles, rice, bread,
cornstarch slurries, or a small soup roux). Micro-ingredients (`salt`,
leaveners, trace extracts, and dried/whole spices such as cumin, turmeric, paprika, garam masala,
bay leaves, and kasuri methi) remain documented in the per-recipe weight audit drawer without
distorting macro bars or inflating missing-weight counts. Fruits (`banana`, `apple`, etc.) remain in `Other` rather than `Vegetables`.

## Cross-cuisine alias catalog & test batches

Explicit regional synonym, spelling (`yoghurt` ↔ `yogurt`, `chilli` ↔ `chili`, `kasoori` ↔ `kasuri`),
and distinction rules live in `src/domain/ingredient-aliases.ts` and cover baking, dairy/cheeses
(including `Gruyère` and `Feta`), fats/oils/tahini, stocks/wines/Asian sauces/vinegars
(`mirin`, `sake`, `Shaoxing wine`, `sherry`, `vermouth`, `brandy`, `Worcestershire sauce`),
produce/herbs (`broccoli`, `green beans`, `cucumber`, `dill`, `Thai basil`, `makrut lime leaves`,
`cilantro` ↔ `coriander leaves`, `zucchini` ↔ `courgette`, `eggplant` ↔ `aubergine`, `arugula` ↔ `rocket`),
legumes/grains (`chickpeas` ↔ `garbanzo beans`, `kidney beans`, `pinto beans`, `chickpea flour`, `baguette`),
global spices (`cumin`, `ground coriander`, `turmeric`, `paprika`, `cinnamon`, `oregano`, `thyme`, `cayenne`, `bay leaf`),
and common proteins (`shrimp` ↔ `prawns`, `ground beef` ↔ `minced beef`, `parmesan` ↔ `parmigiano-reggiano`,
`chicken broth` ↔ `chicken stock`). Narrow allowlisted leading-modifier strippers in `src/domain/ingredient-normalization.ts`
handle non-identity size, liquid temperature (`hot water`, `warm beef broth` — never `hot chili powder`),
sodium level, produce/nut/cheese/protein prep, grain state, dry wine, and unbleached flour prefixes while preserving
original wording for USDA weight lookup. High-overlap auto-merge suggestions protect dried/ground/powdered/pickled/candied/smoked
modifiers so `Fresh ginger` never merges with `Ground ginger`, `Fresh cilantro` never merges with `Ground coriander`,
and `Paprika` never merges with `Smoked paprika`.

**Compositional modifier decomposition, Germanic compounds, parenthetical glosses & OpenFoodFacts multilingual synonyms (`src/domain/ingredient-decomposition.ts`, `src/domain/ingredient-compound-splitter.ts`, `src/data/openfoodfacts-synonyms.json`):**
When an ingredient is not directly listed in `RULES`, `decomposeIngredientPhrase` iteratively peels orthogonal non-identity modifiers (`quality` including hyphenated European organic prefixes such as `Bio-`/`Öko-`, `size`, `temperature`, `butchery`, `sodium`, `dairy`, `flour`, `wine`, `grain-state`, `technique`, `prep`, trailing `form` nouns such as `fillets`/`florets`/`leaves`, and French/Spanish/Italian partitive articles) in any order rather than enumerating Cartesian product rules, while validating every peel against the resolved root food's culinary role and blocking identity-changing leading modifiers (`peanut`, `almond`, `smoked`, `ground`, `pickled`, `white`, `thai`, `condensed`, etc.). Distributed slash synonyms (`chicken stock/broth`, `canola/vegetable oil`) expand shared prefixes/suffixes across the slash while refusing cross-family mixes (`chicken/beef broth`, `sweet/russet potato`). For German and Dutch closed/hyphenated compounds, `ingredient-compound-splitter.ts` expands productive culinary suffixes (`-saft`, `-öl`/`-olie`, `-brühe`/`-fond`, `-milch`/`-melk`, `-mehl`/`-meel`, `-essig`/`-azijn`, `-pulver`/`-poeder`, `-hackfleisch`/`-gehakt`, `-zehe`, `-butter`, `-salz`, `-blätter`, `-brustfilet`, etc.) without ever dropping identity modifiers (`Erdnussbutter` → `peanut-butter`, `Mandelmilch` → `almond-milk`, `Ingwerpulver` → `ground-ginger`). When a primary transliterated/regional name still has no direct match, a guarded parenthetical-gloss fallback (`nam pla (fish sauce)`, `passata (aka tomato puree)`) resolves clean 1–4 word glosses as visibly reviewable `suggested` matches while strictly rejecting substitution notes, alternatives, and prep instructions (`(may substitute with peanut butter)`, `(bok choy, gai lan, or spinach)`). Resolved roots match against explicit `RULES`, the auto-anchored **OpenFoodFacts** multilingual/regional synonym index (5,083 EN/FR/DE/ES/IT/NL/JA/UK/AU/IN terms with cross-language false-friend protection for terms like English pasta `orzo` vs. Italian barley `orzo` and English/Romance plural folding for phrases like `red capsicums` and `poivrons rouges`, surfaced as reviewable `suggested` matches), or the compiled USDA CC0 catalog. Fallback keys (`toNormalizedKey` / `toCollapsedSpellingKey`) strip Latin diacritics while recomposing non-Latin scripts (`NFC`) and preserving Unicode letters (`\p{L}`) so unmatched CJK/non-Latin ingredients never collide on `"unparsed-ingredient"`. Peeled `toasted`/`roasted` modifiers automatically emit `technique` distinctions. In `comparison.ts`, groups where every recipe uses the identical normalized wording (e.g., `"neutral oil"` + `"neutral oil"`) auto-confirm, and merging a third row into a high-overlap auto-merged group pins all absorbed occurrences into `ingredientGroupOverrides`. Syntactic count units (`serving`, `portion`, `knob`, `thumb`, `ear`, `spear`, `crown`, `floret`, `wedge`, `link`, `patty`, `sachet`, `pouch`, `splash`, `drizzle`, `squeeze`, `drop`, `scoop`) and unparenthesized package sizes (`1 14-oz can diced tomatoes`) are parsed cleanly (`ear`, `spear`, `knob` convert via USDA; unquantifiable count units like `serving`/`splash`/`drizzle` remain honestly `unconvertible` in Composition % unless accompanied by an explicit gram parenthetical). `inferIngredientRole` checks both display wording and canonical `groupKey` so foreign-language matches (e.g., `Schweinehackfleisch` → `ground-pork`) always receive the same macro bucket as their English equivalent. In `local-study.ts`, untouched imported ingredients (`userEditedParse: false`, or legacy v10 rows with a newly recognized unit stuck in `ingredientName`) safely auto-reparse on reload while preserving every manual user edit (`userEditedParse: true`).

Eight cross-cuisine behavioral test batches in `src/domain/recipe-comparison-batches.test.ts` (plus dedicated unit suites `src/domain/ingredient-crf-tagger.test.ts`, `src/domain/ingredient-decomposition.test.ts`, `src/domain/parse-diversity-benchmark.test.ts`, and `src/domain/smart-paste.test.ts`)
verify end-to-end parsing, normalization, grouping, weighting, multilingual alignment (EN/FR/DE/ES/IT/NL/JA), Germanic compound splitting, parenthetical gloss safety, reversed-order CRF decoding, and false-merge safety
across baking, soups/stews, pasta/sauces, Asian/global curries & stir-fries, Indian/French/Mediterranean/Tantanmen
real-world sets, international blends, messy multi-component recipes, and an expanded adversarial negative regression matrix.

## Local study overrides (version 10 storage)

Device-local studies (`mise.recipe-study.v10`) store non-destructive local corrections
without overwriting original ingredient strings:

- `matchDecisions`, `distinctionOverrides`, `splitIngredientIds`, and
  `ingredientGroupOverrides` for per-study grouping and per-occurrence unmerging;
- `groupLabelOverrides` for manually renaming any Column A ingredient group header
  (with instant reset and Undo);
- `confirmedParsedIngredientIds` for clearing parse-review flags on sample or custom
  ingredients; and
- `weightOverrides` for per-ingredient gram overrides in the Composition % view.

## Composite lines, modifier choices, and high-overlap suggestions

1. **Composite line splitter & compound measurements (`parseIngredientLines`):**
   - Same-ingredient compound measurements (`1 cup + 2 tbsp all-purpose flour`) stay as one
     record using `additionalMeasurements`, which `estimateIngredientWeight` sums cleanly
     (`120 g + 15 g = 135 g`).
   - Multi-ingredient additive lines (`1 large egg + 1 egg yolk, at room temperature`)
     auto-split into separate records sharing the verbatim `original` line and inheriting
     line-wide preparation, marked `parseConfidence: "suggested"` for review. Combined
     salt-and-pepper seasoning lines (`Fine sea salt and freshly ground black pepper, to taste`)
     also auto-split into separate `Salt` and `Black pepper` records with their shared `to taste`
     note preserved. Written mixed fractions (`2 and 1/4 cups flour`) and single-dish `and`
     phrases (`macaroni and cheese`, `half and half`) are never split.
2. **Modifier choices vs. cross-ingredient substitutions (`resolveModifierChoice`):**
   - When `A or B <base>` resolves both `A <base>` and `B <base>` to the **same** explicit
     rule (e.g., `Light OR Dark brown sugar` → `brown-sugar`, `Salted or unsalted butter` →
     `butter`), it stays in that single slot with a structured choice distinction
     (`Light or dark`, `Salted or unsalted`) and `confidence: "suggested"`.
   - Cross-family alternatives (`white or brown sugar`, `butter or margarine`) are never
     silently merged and stay flagged for manual review.
3. **High-overlap auto-merge suggestions (`findHighOverlapReason` in `comparison.ts`):**
   - After explicit rules (including compound hyphenation like `semi-sweet` ↔ `semisweet`
     and `yolk` ↔ `egg yolk`), unsplit cross-recipe groups may be suggested for merging
     under two strict deterministic rules:
     - **Spelling/hyphenation collapse:** identical collapsed alphanumeric singular keys
       (`semi-sweet baking morsels` ↔ `semisweet baking morsels`).
     - **Head-noun subset containment:** identical singular final head noun, strict subset
       overlap (`>= 0.5` for non-generic 1-token vs. 2-token pairs; `>= 0.66` for
       `>= 2`-token pairs such as `espresso powder` ↔ `instant espresso powder`), never
       cross-merging two different explicit rules, generic head nouns (`sugar`, `flour`,
       `butter`, `oil`, `chocolate`), or identity-changing modifiers (`white`, `peanut`,
       `almond`, `smoked`, etc.).
   - Every auto-merged group surfaces with `confidence: "suggested"` and an explicit
     `autoMergeReason` banner in the review panel so the user can confirm or split it.
4. **Display casing & multi-term filtering:**
   - `formatDisplayIngredient` formats normalized display labels in Title Case across
     space-separated words while keeping Start Case on hyphenated compounds (`All-purpose Flour`,
     `Semi-sweet Chocolate Chips`) and keeping interior minor words lowercase (`Bicarbonate of Soda`,
     `Light or Dark Brown Sugar`).
   - `parseIngredientFilterTerms` and `matchesIngredientFilter` in `src/domain/comparison.ts`
     evaluate multi-ingredient filter queries as a boolean OR across punctuation or `OR`
     separators (`,`, `;`, `+`, `|`, `/`, or standalone `OR`, e.g., `Flour, Sugar, Chocolate, Butter`
     or `Flour + Butter`) using word-boundary prefix matching so `Salt` does not falsely match
     `Unsalted Butter`.
   - Whole-egg size/farm phrasing (`egg`, `large egg`, `medium egg`, `extra-large egg`,
     `jumbo egg`, `whole egg`, `organic egg`, `pasture-raised egg`, etc.) and common culinary
     salt phrasings (`salt`, `fine salt`, `sea salt`, `coarse sea salt`, `flaky sea salt`,
     `kosher salt`, `table salt`, `iodized salt`) normalize to `whole-egg` and `salt`
     respectively (while keeping `egg yolk`, `egg white`, `flax egg`, `duck egg`, `garlic salt`,
     and `celery salt` distinct); baseline diffing treats both as `Same` unless the user
     explicitly marks the row as a variant.

## Known limitations

- The parser intentionally misses unfamiliar units and complex natural-language forms.
- The pantry alias and density tables cover common baking and savory staples but remain
  bounded; use local row merging or gram overrides for unlisted ingredients.
- Recipe subsections are not represented.
- Confidence is categorical rather than probabilistic.
