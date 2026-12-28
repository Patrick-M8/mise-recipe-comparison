import { isNumericToken, isUnitToken } from "./ingredient-crf-features";
import {
  parseIngredientLineWithCrf,
  tagIngredientLineWithCrf,
} from "./ingredient-crf-tagger";
import { tokenizeIngredientLine } from "./ingredient-tokenizer";

export type ParseConfidence = "confirmed" | "suggested";

export type IngredientMeasurement = {
  quantityText: string;
  unit: string;
};

export type ParsedIngredientLine = {
  quantityText: string;
  unit: string;
  additionalMeasurements?: IngredientMeasurement[];
  alternateMeasurements: IngredientMeasurement[];
  ingredientName: string;
  preparation: string;
  parseConfidence: ParseConfidence;
  parseNote?: string;
};

const FRACTIONS = "¼½¾⅓⅔⅛⅜⅝⅞";
const QUANTITY_ATOM =
  `(?:\\d+(?:\\s+(?:and\\s+)?|-)(?:\\d+\\/\\d+|[${FRACTIONS}])|\\d+[${FRACTIONS}]|\\d+\\/\\d+|\\d{1,3}(?:,\\d{3})+|\\d+(?:[.,]\\d+)?|[${FRACTIONS}])`;
const QUANTITY_PATTERN =
  `(?:about\\s+|approximately\\s+|approx\\.?\\s+)?${QUANTITY_ATOM}` +
  `(?:\\s*(?:-|–|—|to)\\s*${QUANTITY_ATOM})?`;
const QUANTITY_PREFIX = new RegExp(`^(${QUANTITY_PATTERN})(?:\\s+|(?=[A-Za-z合片個本枚束]))(.+)$`, "i");
const PACKAGE_PREFIX = new RegExp(
  `^(${QUANTITY_PATTERN})\\s*\\(([^)]{1,80})\\)\\s*` +
    `(cans?|tins?|packages?|pkgs?\\.?|packets?|jars?|box(?:es)?|bags?|bottles?)?\\s+(.+)$`,
  "i",
);
const ALTERNATE_UNIT_PATTERN =
  "(?:tablespoons?|tbsps?\\.?|tbs\\.?|teaspoons?|tsps?\\.?|t\\.|fluid ounces?|fl\\.?\\s*ozs?\\.?|" +
  "cups?|c\\.?|pints?|pts?\\.?|quarts?|qts?\\.?|gallons?|gals?\\.?|" +
  "kilograms?|kgs?\\.?|milligrams?|mg\\.?|grams?|gms?\\.?|g\\.?|" +
  "millilit(?:er|re)s?|ml\\.?|centilit(?:er|re)s?|cl\\.?|decilit(?:er|re)s?|dl\\.?|" +
  "pounds?|lbs?\\.?|ounces?|ozs?\\.?|lit(?:er|re)s?|l\\.?)";
const MULTIPLIED_PACKAGE_PREFIX = new RegExp(
  `^(${QUANTITY_PATTERN})\\s*(?:x|×)\\s*` +
    `(${QUANTITY_PATTERN}\\s*${ALTERNATE_UNIT_PATTERN}(?:\\s*\\/\\s*${QUANTITY_PATTERN}\\s*${ALTERNATE_UNIT_PATTERN})*)\\s+` +
    `(cans?|tins?|packages?|pkgs?\\.?|packets?|jars?|box(?:es)?|bags?|bottles?)\\s+(.+)$`,
  "i",
);
const UNPAREN_PACKAGE_PREFIX = new RegExp(
  `^(${QUANTITY_PATTERN})\\s+` +
    `(${QUANTITY_PATTERN}\\s*-?\\s*${ALTERNATE_UNIT_PATTERN})\\s+` +
    `(cans?|tins?|packages?|pkgs?\\.?|packets?|jars?|box(?:es)?|bags?|bottles?)\\s+(.+)$`,
  "i",
);
const ALTERNATE_MEASUREMENT_ITEM = new RegExp(
  `^(${QUANTITY_PATTERN})\\s*(${ALTERNATE_UNIT_PATTERN})(?:\\/(${ALTERNATE_UNIT_PATTERN}))?(?:\\s*[\\/;,]\\s*|$)`,
  "i",
);
const SECONDARY_MEASUREMENT_PREFIX = new RegExp(
  `^(?:\\/|\\bor\\b)\\s*(${QUANTITY_PATTERN})\\s*(${ALTERNATE_UNIT_PATTERN})\\s+(.+)$`,
  "i",
);
const PACKAGE_CONTAINER_INSIDE =
  /\b(?:cans?|tins?|packages?|pkgs?\.?|packets?|jars?|box(?:es)?|bags?|bottles?|cartons?)\b/i;
const LEADING_OPTIONAL_PREFIX = /^optional\s*[:\-–—]\s*(.+)$/i;
const TRAILING_DASH_FOOTNOTE = /\s+[-–—]\s*(?:see\s+)?notes?(?:\s*#?\s*\d+)?$/i;
const UNQUANTIFIED_IMPRECISE_UNIT_PREFIX =
  /^((?:a\s+)?(?:(?:small|medium|large|good|generous|big|little|heaping|heaped|rounded)\s+)?(?:pinch|dash|handful|bunch|sprig|sprinkle|sprinkling|splash|drizzle|squeeze|drop|knob)|(?:a\s+)?thumb(?:-sized)?(?:\s+piece)?)(?:\s+of)?\s+(.+)$/i;
const CLOVE_SPICE_REMAINDER =
  /^(?:[(,;]|(?:optional|whole|crushed|ground|to\s+taste|for\s+serving|to\s+serve)\b)/i;

const COMPOUND_UNIT_PATTERN =
  "(?:tablespoons?|tbsps?\\.?|tbs\\.?|teaspoons?|tsps?\\.?|t\\.|cups?|c\\.?|pints?|pts?\\.?|quarts?|qts?\\.?|gallons?|gals?\\.?|sticks?|" +
  "fluid ounces?|fl\\.?\\s*ozs?\\.?|kilograms?|kgs?\\.?|milligrams?|mg\\.?|grams?|gms?\\.?|g\\.?|" +
  "millilit(?:er|re)s?|ml\\.?|centilit(?:er|re)s?|cl\\.?|decilit(?:er|re)s?|dl\\.?|" +
  "pounds?|lbs?\\.?|ounces?|ozs?\\.?|lit(?:er|re)s?|l\\.?)";
const COMPOUND_MEASUREMENT_PREFIX = new RegExp(
  `^(${QUANTITY_PATTERN})\\s*(${COMPOUND_UNIT_PATTERN})\\s*(?:\\+|plus|and)\\s*` +
    `(${QUANTITY_PATTERN})\\s*(${COMPOUND_UNIT_PATTERN})\\s+(.+)$`,
  "i",
);

const UNIT_PATTERNS = [
  /^((?:(?:rounded|heaped|heaping|level|scant|generous|packed)\s+)?(?:tablespoons?|tbsps?\.?|tbs\.?))\s+(.+)$/i,
  /^((?:(?:rounded|heaped|heaping|level|scant|generous|packed)\s+)?(?:teaspoons?|tsps?\.?))\s+(.+)$/i,
  /^(T\.)\s+(.+)$/,
  /^(t\.)\s+(.+)$/,
  /^(fluid ounces?|fl\.?\s*ozs?\.?)\s+(.+)$/i,
  /^(kilograms?|kgs?\.?)\s+(.+)$/i,
  /^(milligrams?|mg\.?)\s+(.+)$/i,
  /^(grams?|gms?\.?|g\.?)\s+(.+)$/i,
  /^(millilit(?:er|re)s?|ml\.?)\s+(.+)$/i,
  /^(centilit(?:er|re)s?|cl\.?)\s+(.+)$/i,
  /^(decilit(?:er|re)s?|dl\.?)\s+(.+)$/i,
  /^(lit(?:er|re)s?|l\.?)\s+(.+)$/i,
  /^(ounces?|ozs?\.?)\s+(.+)$/i,
  /^(pounds?|lbs?\.?)\s+(.+)$/i,
  // French multi-word spoon units must precede English "c." (cup) abbreviation
  /^(c\.\s*[àa]\s*(?:soupe|caf[eé]|[sc]\.?)|cuill[èe]res?\s+[àa]\s+(?:soupe|caf[eé])|c[àa]s\.?|c[àa]c\.?)\s+(.+)$/i,
  /^((?:(?:rounded|heaped|heaping|level|scant|generous|packed)\s+)?(?:cups?|c\.?))\s+(.+)$/i,
  /^(pints?|pts?\.?|quarts?|qts?\.?|gallons?|gals?\.?)\s+(.+)$/i,
  /^(sticks?)\s+(.+)$/i,
  /^((?:(?:small|medium|large)\s+)?cloves?)\s+(.+)$/i,
  /^((?:(?:small|big|good|generous)\s+)?pinch(?:es)?)\s+(.+)$/i,
  /^((?:(?:small|big|good|generous)\s+)?dash(?:es)?)\s+(.+)$/i,
  /^((?:(?:small|medium|large|good|generous|big|little|thumb-sized)\s+)?(?:bunch(?:es)?|sprigs?|stalks?|ribs?|heads?|slices?|strips?|pieces?|knobs?|thumbs?|ears?|spears?|crowns?|florets?|wedges?|links?|patt(?:y|ies)|fillets?|filets?|handfuls?|loaves?|loaf|sheets?|scoops?|splash(?:es)?|drizzles?|squeezes?|drops?))\s+(.+)$/i,
  /^(servings?|portions?)\s+(.+)$/i,
  /^(inch(?:es)?|in\.)\s+(.+)$/i,
  /^((?:(?:small|medium|large)\s+)?(?:cans?|tins?|packages?|packs?|pkgs?\.?|packets?|sachets?|pouch(?:es)?|jars?|box(?:es)?|bags?|bottles?|containers?|tubs?|cartons?|blocks?|batch(?:es)?|recipes?))\s+(.+)$/i,
  // Multilingual culinary units (DE, ES, IT, FR single-word, JA)
  /^(essl[öo]ffel|teel[öo]ffel|el\.?|tl\.?)\s+(.+)$/i,
  /^(cucharadas?|cdas?\.?|cucharaditas?|cdtas?\.?|cucchiai[o]?|cucchiain[oi])\s+(.+)$/i,
  /^(tazas?|verres?|gousses?|zehen?|dientes?|spicchi[o]?|tranches?|scheiben?|pinc[ée]es?|prisen?|pizcas?|pizzic[oh]i?|bund|dosen?|bo[îi]tes?|st[üu]ck|stk\.?|p[äa]ckchen|pck\.?)\s+(.+)$/i,
  /^(カップ|合|片|個|本|枚|束)\s*(.+)$/,
] as const;

const INFORMAL_COUNT_UNITS =
  /^(?:(?:small|medium|large|good|generous|big|little|thumb-sized)\s+)?(?:batch(?:es)?|recipes?|servings?|portions?|handfuls?|bunch(?:es)?|loaves?|loaf|cans?|tins?|packages?|packs?|pkgs?\.?|packets?|sachets?|pouch(?:es)?|jars?|box(?:es)?|bags?|bottles?|containers?|tubs?|cartons?|blocks?|sheets?)$/i;
const LEADING_EMBEDDED_MEASUREMENT = new RegExp(
  `^(?:(or|about|approx\\.?|approximately)\\s+)?` +
    `(${QUANTITY_PATTERN}\\s*${ALTERNATE_UNIT_PATTERN}(?:\\s*\\/\\s*${QUANTITY_PATTERN}\\s*${ALTERNATE_UNIT_PATTERN})*)` +
    `(?:(?:\\s*[,;]\\s*|\\s+)(.*))?$`,
  "i",
);

const AMBIGUOUS_PHRASE = /\b(?:or|and\/or|plus|divided)\b|(?:^|\s)\+(?:\s|$)/i;
const PREPARATION_IN_NAME =
  /^(?:finely\s+|roughly\s+)?(?:chopped|minced(?!\s+(?:beef|pork|lamb|chicken|turkey|meat)\b)|diced(?!\s+(?:fire-roasted\s+)?tomatoes\b)|sliced|grated|melted|softened|crushed(?!\s+(?:fire-roasted\s+)?tomatoes\b))\b/i;
const FLEXIBLE_SUFFIX =
  /^(.+?)\s+((?:plus\s+(?:extra|more)\s+)?(?:to taste|as needed|for serving|to serve|for garnish(?:ing)?|for topping|for dipping|for drizzling|nach\s+geschmack|au\s+go[ûu]t|al\s+gusto))$/i;
const PREP_ADVERB =
  "(?:finely|roughly|coarsely|thinly|thickly|lightly|firmly|freshly|well|gently|very)";
const PREP_PARTICIPLE =
  "(?:chopped|minced|diced|sliced|shredded|grated|julienned|cubed|halved|quartered|crushed|smashed|mashed|pureed|" +
  "peeled|unpeeled|deveined|trimmed|seeded|deseeded|pitted|cored|stemmed|hulled|husked|rinsed|drained|squeezed|strained|" +
  "beaten|whisked|whipped|separated|softened|melted|chilled|cooled|sifted|packed|toasted|roasted|blanched|cooked|uncooked|" +
  "divided|juiced|zested|crumbled|shaved|torn|snapped|pounded|butterflied)";
const TRAILING_PREP_CLAUSE =
  `(?:` +
  `plus\\s+(?:extra|more)\\s+(?:for\\s+(?:serving|garnish(?:ing)?|topping|dipping|drizzling)|to\\s+(?:serve|taste))` +
  `|(?:cut|chopped|sliced|diced|torn)\\s+into\\s+(?:(?:bite[- ]sized?|1[- ]inch|small|large|thin|thick)\\s+)?(?:chunks|pieces|strips|slices|wedges|cubes|florets|halves|quarters)` +
  `|(?:canned|fresh|frozen|dried)\\s+or\\s+(?:canned|fresh|frozen|dried)` +
  `|(?:at\\s+)?room[- ]temperature` +
  `|(?:${PREP_ADVERB}\\s+)?${PREP_PARTICIPLE}(?:\\s+(?:and|&)\\s+(?:${PREP_ADVERB}\\s+)?${PREP_PARTICIPLE})*(?:\\s+separately)?` +
  `)`;
const TRAILING_UNPUNCTUATED_PREP = new RegExp(
  `^(.+?)\\s+(${TRAILING_PREP_CLAUSE})$`,
  "i",
);
const LEADING_PREPARATION =
  /^((?:(?:lightly|firmly|loosely|tightly|slightly|fully)\s+)?(?:packed|melted|softened|sifted|cooled|chilled|room[- ]temperature))(?:,\s*|\s+)(.+)$/i;
const LEADING_OF =
  /^(?:of\s+|de\s+la\s+|de\s+l['’]|des\s+|du\s+|de\s+|di\s+|d['’])(.+)$/i;
const CONTAINER_AFTER_SIZE =
  /^(cans?|tins?|packages?|pkgs?\.?|packets?|jars?|box(?:es)?|bags?|bottles?)\s+(.+)$/i;
const MEASURE_UNIT_FOR_CONTAINER =
  /^(?:kilograms?|kgs?\.?|milligrams?|mg\.?|grams?|gms?\.?|g\.?|ounces?|ozs?\.?|pounds?|lbs?\.?|millilit(?:er|re)s?|ml\.?|centilit(?:er|re)s?|cl\.?|decilit(?:er|re)s?|dl\.?|lit(?:er|re)s?|l\.?|fluid ounces?|fl\.?\s*ozs?\.?)$/i;
const FOOTNOTE_ONLY_NOTE =
  /^(?:see\s+)?notes?(?:\s*#?\s*\d+(?:\s*(?:,|&|and|-)\s*#?\s*\d+)*)?$/i;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  deg: "°",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  gt: ">",
  ldquo: "“",
  lsquo: "‘",
  lt: "<",
  mdash: "—",
  nbsp: " ",
  ndash: "–",
  quot: '"',
  rdquo: "”",
  rsquo: "’",
};

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (entity, body: string) => {
      if (body.startsWith("#")) {
        const codePoint = body.toLowerCase().startsWith("#x")
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
        return Number.isInteger(codePoint) &&
          codePoint >= 0 &&
          codePoint <= 0x10ffff &&
          !(codePoint >= 0xd800 && codePoint <= 0xdfff)
          ? String.fromCodePoint(codePoint)
          : entity;
      }
      return NAMED_ENTITIES[body.toLowerCase()] ?? entity;
    })
    .replace(/[\u00a0\u2009\u202f]/g, " ");
}

function parseAlternateMeasurements(value: string): IngredientMeasurement[] | null {
  const measurements: IngredientMeasurement[] = [];
  let remainder = value.trim();

  while (remainder) {
    const match = remainder.match(ALTERNATE_MEASUREMENT_ITEM);
    if (!match) return null;
    measurements.push({ quantityText: match[1], unit: match[2] });
    if (match[3]) {
      measurements.push({ quantityText: match[1], unit: match[3] });
    }
    remainder = remainder.slice(match[0].length).trim();
  }

  return measurements.length ? measurements : null;
}

function unwrapParentheses(value: string): string {
  let current = value.trim();
  while (current.startsWith("(") && current.endsWith(")")) {
    let depth = 0;
    let wrapsWhole = true;
    for (let index = 0; index < current.length; index += 1) {
      if (current[index] === "(") depth += 1;
      else if (current[index] === ")") depth -= 1;
      if (depth === 0 && index < current.length - 1) {
        wrapsWhole = false;
        break;
      }
    }
    if (!wrapsWhole || depth !== 0) break;
    current = current.slice(1, -1).trim();
  }
  return current;
}

function extractLeadingParenthetical(
  value: string,
): { inner: string; remainder: string } | null {
  if (!value.startsWith("(")) return null;
  let depth = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === "(") depth += 1;
    else if (value[index] === ")") depth -= 1;
    if (depth === 0) {
      const rest = value.slice(index + 1).trim();
      if (!rest) return null;
      return {
        inner: unwrapParentheses(value.slice(0, index + 1)),
        remainder: rest,
      };
    }
  }
  return null;
}

function extractTrailingParenthetical(
  value: string,
): { head: string; inner: string } | null {
  const trimmed = value.trim();
  if (!trimmed.endsWith(")")) return null;
  let depth = 0;
  for (let index = trimmed.length - 1; index >= 0; index -= 1) {
    if (trimmed[index] === ")") depth += 1;
    else if (trimmed[index] === "(") depth -= 1;
    if (depth === 0) {
      if (index === 0 || !/\s/.test(trimmed[index - 1])) return null;
      const head = trimmed.slice(0, index).trim();
      let inner = unwrapParentheses(trimmed.slice(index))
        .replace(/^[,;:\-–—\s]+/, "")
        .trim();
      const nestedFootnote = inner.endsWith(")")
        ? extractTrailingParenthetical(inner)
        : null;
      if (nestedFootnote && FOOTNOTE_ONLY_NOTE.test(nestedFootnote.inner)) {
        inner = nestedFootnote.head;
      }
      if (!head || !inner) return null;
      return { head, inner };
    }
  }
  return null;
}

// Pure pre-nominal culinary modifiers (never standalone food nouns) used to tell
// coordinate adjective commas ("boneless, skinless chicken thighs", "cold, unsalted butter")
// apart from true ingredient-to-preparation commas ("unsalted butter, softened").
const PRE_NOMINAL_MODIFIER_WORDS = new Set([
  // Butchery, protein & produce prep states
  "boneless",
  "skinless",
  "bone-in",
  "skin-on",
  "center-cut",
  "thick-cut",
  "thin-cut",
  "thinly-sliced",
  "lean",
  "extra-lean",
  "fat-free",
  "grass-fed",
  "free-range",
  "pasture-raised",
  "wild-caught",
  "raw",
  "uncooked",
  "cooked",
  "pre-cooked",
  "precooked",
  "peeled",
  "unpeeled",
  "deveined",
  "tail-on",
  "tail-off",
  "shell-on",
  "shelled",
  "unshelled",
  "trimmed",
  "untrimmed",
  "butterflied",
  "pounded",
  "smoked",
  "unsmoked",
  "cured",
  "uncured",
  "rotisserie",
  "shredded",
  "pulled",
  "ground",
  "minced",
  "cubed",
  "diced",
  "sliced",
  "chopped",
  "halved",
  "quartered",
  "pitted",
  "unpitted",
  "seeded",
  "unseeded",
  "deseeded",
  "cored",
  "stemmed",
  "destemmed",
  "husked",
  "hulled",
  "blanched",
  "toasted",
  "untoasted",
  "roasted",
  "unroasted",
  "salted",
  "unsalted",
  "sweetened",
  "unsweetened",
  "flavored",
  "unflavored",
  "seasoned",
  "unseasoned",
  "marinated",
  "brined",
  "pickled",
  "fermented",
  "aged",
  // Size, ripeness, texture, temperature & packaging states
  "small",
  "medium",
  "large",
  "extra-large",
  "jumbo",
  "mini",
  "miniature",
  "baby",
  "petite",
  "giant",
  "thick",
  "thin",
  "wide",
  "long",
  "short",
  "whole",
  "flat",
  "ripe",
  "unripe",
  "overripe",
  "underripe",
  "firm",
  "soft",
  "crisp",
  "crispy",
  "crunchy",
  "crusty",
  "flaky",
  "creamy",
  "smooth",
  "chunky",
  "coarse",
  "fine",
  "superfine",
  "extra-fine",
  "rough",
  "fresh",
  "freshly",
  "dried",
  "dry",
  "dehydrated",
  "frozen",
  "thawed",
  "defrosted",
  "chilled",
  "cold",
  "cool",
  "cooled",
  "warm",
  "hot",
  "lukewarm",
  "boiling",
  "melted",
  "softened",
  "room-temperature",
  "canned",
  "jarred",
  "bottled",
  "boxed",
  "packaged",
  "packed",
  "drained",
  "rinsed",
  "undrained",
  "squeezed",
  "pressed",
  "cold-pressed",
  "strained",
  "sifted",
  "grated",
  "shaved",
  "crumbled",
  "crushed",
  "mashed",
  "pureed",
  "whipped",
  "beaten",
  "whisked",
  "separated",
  // Quality, dietary, fat, flavor & color adjectives (excluding food nouns like "orange")
  "plain",
  "pure",
  "real",
  "natural",
  "organic",
  "local",
  "heirloom",
  "wild",
  "artisan",
  "artisanal",
  "good",
  "good-quality",
  "high-quality",
  "quality",
  "premium",
  "regular",
  "standard",
  "classic",
  "traditional",
  "authentic",
  "homemade",
  "store-bought",
  "prepared",
  "instant",
  "quick",
  "quick-cooking",
  "old-fashioned",
  "full-fat",
  "low-fat",
  "reduced-fat",
  "nonfat",
  "non-fat",
  "skim",
  "whole-milk",
  "heavy",
  "light",
  "lite",
  "dark",
  "extra-dark",
  "deep",
  "pale",
  "mild",
  "medium-hot",
  "spicy",
  "sweet",
  "savory",
  "tangy",
  "sour",
  "bitter",
  "bittersweet",
  "semisweet",
  "semi-sweet",
  "sharp",
  "extra-sharp",
  "young",
  "rich",
  "bold",
  "robust",
  "delicate",
  "fragrant",
  "aromatic",
  "smoky",
  "toasty",
  "nutty",
  "earthy",
  "bright",
  "zesty",
  "low-sodium",
  "reduced-sodium",
  "no-salt-added",
  "gluten-free",
  "dairy-free",
  "vegan",
  "vegetarian",
  "kosher",
  "extra-virgin",
  "virgin",
  "refined",
  "unrefined",
  "unbleached",
  "bleached",
  "enriched",
  "stone-ground",
  "double-acting",
  "active",
  "white",
  "yellow",
  "red",
  "green",
  "purple",
  "black",
  "brown",
  "golden",
  "pink",
  "blue",
  // Modifier adverbs
  "very",
  "extra",
  "ultra",
  "super",
  "lightly",
  "firmly",
  "loosely",
  "tightly",
  "slightly",
  "fully",
  "partially",
  "finely",
  "coarsely",
  "roughly",
  "thinly",
  "thickly",
  "well",
  "thoroughly",
  "neatly",
  "evenly",
  "gently",
]);

function isCoordinateModifierPrefix(prefix: string): boolean {
  const chunks = prefix
    .split(",")
    .map((chunk) => chunk.trim())
    .filter(Boolean);
  if (!chunks.length) return false;

  return chunks.every((chunk) => {
    const words = chunk
      .toLocaleLowerCase("en")
      .split(/\s+/)
      .filter(Boolean);
    return (
      words.length > 0 &&
      words.length <= 3 &&
      words.every((word) => PRE_NOMINAL_MODIFIER_WORDS.has(word))
    );
  });
}

function findTopLevelDelimiter(value: string): number {
  let depth = 0;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char === "(") depth += 1;
    else if (char === ")" && depth > 0) depth -= 1;
    else if (depth === 0 && char === ";") return index;
    else if (depth === 0 && char === ",") {
      const prefix = value.slice(0, index).trim();
      const suffix = value.slice(index + 1).trim();
      if (suffix && isCoordinateModifierPrefix(prefix)) {
        continue;
      }
      return index;
    }
  }
  return -1;
}

function extractCoreIdentityTokens(value: string): string[] {
  const firstClause = value
    .split(/[,;()]|\s+(?:or|and\/or)\s+/i)[0]
    ?.trim() ?? "";
  const rawWords = firstClause
    .toLocaleLowerCase("en")
    .replace(/\[([^\[\]]+)\]/g, "$1")
    .replace(/[^a-z0-9-\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const filtered = rawWords.filter(
    (word) => !PRE_NOMINAL_MODIFIER_WORDS.has(word),
  );
  const chosen = filtered.length ? filtered : rawWords;
  return chosen.map((word) =>
    word.length > 3 && word.endsWith("s") && !/(?:ss|us|is|os)$/.test(word)
      ? word.slice(0, -1)
      : word,
  );
}

function sharesCoreIngredientIdentity(
  primaryName: string,
  alternativeClause: string,
): boolean {
  const primaryTokens = extractCoreIdentityTokens(primaryName);
  const altTokens = extractCoreIdentityTokens(alternativeClause);
  if (!primaryTokens.length || !altTokens.length) return false;
  const primaryHead = primaryTokens[primaryTokens.length - 1];
  const altHead = altTokens[altTokens.length - 1];
  return primaryHead === altHead;
}

function extractEmbeddedParentheticalMeasurements(
  note: string,
  primaryName: string,
): {
  measurements: IngredientMeasurement[];
  remainingNote: string;
  fromAlternativeOr: boolean;
} | null {
  const match = note.trim().match(LEADING_EMBEDDED_MEASUREMENT);
  if (!match) return null;

  const leadingKeyword = (match[1] ?? "").toLocaleLowerCase("en");
  const isOrAlternative = leadingKeyword === "or";
  const measureSpec =
    leadingKeyword && !isOrAlternative
      ? `${match[1]} ${match[2]}`
      : match[2];
  const parsed = parseAlternateMeasurements(measureSpec);
  if (!parsed?.length) return null;

  const rest = (match[3] ?? "").trim();
  if (isOrAlternative) {
    if (!rest || !sharesCoreIngredientIdentity(primaryName, rest)) {
      return null;
    }
    return {
      measurements: parsed,
      remainingNote: note.trim(),
      fromAlternativeOr: true,
    };
  }

  return {
    measurements: parsed,
    remainingNote: rest,
    fromAlternativeOr: false,
  };
}

function splitPreparation(value: string): {
  ingredientName: string;
  preparation: string;
  trailingMeasurements: IngredientMeasurement[];
  needsReview: boolean;
} {
  let head = value.trim();
  const prepParts: string[] = [];
  const trailingMeasurements: IngredientMeasurement[] = [];
  let needsReview = false;

  const delimiterIndex = findTopLevelDelimiter(head);
  if (delimiterIndex > 0) {
    let trailingPrep = head.slice(delimiterIndex + 1).trim();
    head = head.slice(0, delimiterIndex).trim();
    const trailingInPrep = extractTrailingParenthetical(trailingPrep);
    if (trailingInPrep && FOOTNOTE_ONLY_NOTE.test(trailingInPrep.inner)) {
      trailingPrep = trailingInPrep.head;
    }
    if (trailingPrep) prepParts.push(trailingPrep);
  }

  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false;

    const cleanedHead = head
      .replace(TRAILING_DASH_FOOTNOTE, "")
      .replace(/[*†‡]+$/g, "")
      .trim();
    if (cleanedHead !== head) {
      head = cleanedHead;
      changed = true;
    }

    const parenthetical = extractTrailingParenthetical(head);
    if (parenthetical) {
      head = parenthetical.head;
      changed = true;
      if (!FOOTNOTE_ONLY_NOTE.test(parenthetical.inner)) {
        const parsedMeasurements = parseAlternateMeasurements(parenthetical.inner);
        if (parsedMeasurements) {
          trailingMeasurements.push(...parsedMeasurements);
        } else {
          prepParts.unshift(parenthetical.inner);
          if (delimiterIndex <= 0) needsReview = true;
        }
      }
      continue;
    }

    const flexible = head.match(FLEXIBLE_SUFFIX);
    if (flexible) {
      const isPlusExtraNote = /^plus\s+(?:extra|more)\s+/i.test(flexible[2]);
      head = flexible[1].trim();
      prepParts.unshift(flexible[2].trim());
      if (!isPlusExtraNote && delimiterIndex <= 0) needsReview = true;
      changed = true;
      continue;
    }

    const trailingPrep = head.match(TRAILING_UNPUNCTUATED_PREP);
    if (trailingPrep) {
      head = trailingPrep[1].trim();
      prepParts.unshift(trailingPrep[2].trim());
      changed = true;
      continue;
    }

    if (!changed) break;
  }

  return {
    ingredientName: head.trim(),
    preparation: prepParts.filter(Boolean).join(", "),
    trailingMeasurements,
    needsReview,
  };
}

const CJK_PREFIX_UNIT_WORDS = new Set(["大さじ", "小さじ", "カップ"]);
const CJK_TRAILING_IMPRECISE_UNITS = new Set(["少々", "ひとつまみ", "適量"]);
const CRF_SIZE_WORDS = new Set(["small", "medium", "large", "extra-large", "jumbo"]);

function shouldUseCrfFallback(source: string): boolean {
  const tokens = tokenizeIngredientLine(source);
  if (tokens.length < 2) return false;

  // CJK prefix-unit order: "大さじ2 醤油", "小さじ1/2 塩"
  if (CJK_PREFIX_UNIT_WORDS.has(tokens[0].text) && isNumericToken(tokens[1])) {
    return true;
  }

  // Unquantified Japanese trailing imprecise measure: "塩 少々", "こしょう ひとつまみ", "醤油 適量"
  if (tokens.slice(1).some((tok) => CJK_TRAILING_IMPRECISE_UNITS.has(tok.text))) {
    return true;
  }

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok.parenDepth > 0 || !isNumericToken(tok)) continue;
    // Skip flour grades ("00"), percentages ("2% milk", "85% lean"), and temperatures ("110°F").
    if (tok.text === "00") continue;
    const nextChar = source[tok.end] ?? "";
    if (nextChar === "%" || nextChar === "°") continue;

    const prev = i > 0 ? tokens[i - 1] : null;
    const next = i + 1 < tokens.length ? tokens[i + 1] : null;

    // Skip cut dimensions ("cut into 1 inch cubes") and hyphenated food names ("5-spice").
    if (prev?.lower === "into") continue;
    if (next?.text === "-" && tokens[i + 2] && !isNumericToken(tokens[i + 2])) {
      continue;
    }

    // Embedded measurement: number adjacent to a culinary unit (either "3 cloves" or "大さじ 2")
    if ((next && isUnitToken(next)) || (prev && isUnitToken(prev))) {
      return true;
    }
    // Reversed count-only measurement after colon/dash or after comma with a size word
    if (tok.afterColon || tok.afterDash) {
      return true;
    }
    if (tok.afterComma && next && CRF_SIZE_WORDS.has(next.lower)) {
      return true;
    }
  }

  return false;
}

export function parseIngredientLine(original: string): ParsedIngredientLine {
  let source = decodeHtmlEntities(original).trim();
  let quantityText = "";
  let unit = "";
  let additionalMeasurements: IngredientMeasurement[] = [];
  let alternateMeasurements: IngredientMeasurement[] = [];
  let leadingOptional = "";
  const optionalMatch = source.match(LEADING_OPTIONAL_PREFIX);
  if (optionalMatch) {
    leadingOptional = "optional";
    source = optionalMatch[1].trim();
  }
  let remainder = source;
  let parseConfidence: ParseConfidence = "confirmed";
  let parseNote: string | undefined;

  const rawPackageMatch = source.match(PACKAGE_PREFIX);
  // Treat "<qty> (<inner>) <rest>" as a package multiplier only when a container
  // word is present (outside or inside the parentheses) OR the count is 1.
  // For counts > 1 without a container (e.g. "28 (42 grams, 1/3 cup) whole raw cashews"),
  // the parenthetical is a total alternate weight, not a per-item package size.
  const packageMatch =
    rawPackageMatch &&
    (Boolean(rawPackageMatch[3]) ||
      PACKAGE_CONTAINER_INSIDE.test(rawPackageMatch[2]) ||
      rawPackageMatch[1].trim() === "1")
      ? rawPackageMatch
      : null;
  const multipliedPackageMatch = !packageMatch
    ? source.match(MULTIPLIED_PACKAGE_PREFIX) ?? source.match(UNPAREN_PACKAGE_PREFIX)
    : null;
  const compoundMatch =
    !packageMatch && !multipliedPackageMatch
      ? source.match(COMPOUND_MEASUREMENT_PREFIX)
      : null;
  if (packageMatch) {
    quantityText = `${packageMatch[1]} (${packageMatch[2]})`;
    unit = packageMatch[3] ?? "";
    remainder = packageMatch[4];
    parseConfidence = "suggested";
    parseNote = "Package size or count needs review.";
  } else if (multipliedPackageMatch) {
    quantityText = `${multipliedPackageMatch[1].trim()} (${multipliedPackageMatch[2].trim()})`;
    unit = multipliedPackageMatch[3].trim();
    remainder = multipliedPackageMatch[4];
  } else if (compoundMatch) {
    quantityText = compoundMatch[1].trim();
    unit = compoundMatch[2].trim();
    additionalMeasurements = [
      { quantityText: compoundMatch[3].trim(), unit: compoundMatch[4].trim() },
    ];
    remainder = compoundMatch[5];

    const alternatePrefix = extractLeadingParenthetical(remainder);
    const parsedAlternates = alternatePrefix
      ? parseAlternateMeasurements(alternatePrefix.inner)
      : null;
    if (alternatePrefix && parsedAlternates) {
      alternateMeasurements = parsedAlternates;
      remainder = alternatePrefix.remainder;
    }
  } else {
    const quantityMatch = source.match(QUANTITY_PREFIX);
    if (quantityMatch) {
      quantityText = quantityMatch[1];
      remainder = quantityMatch[2];

      for (const unitPattern of UNIT_PATTERNS) {
        const unitMatch = remainder.match(unitPattern);
        if (unitMatch) {
          if (
            /\bcloves?$/i.test(unitMatch[1].trim()) &&
            CLOVE_SPICE_REMAINDER.test(unitMatch[2].trim())
          ) {
            continue;
          }
          unit = unitMatch[1];
          remainder = unitMatch[2];
          break;
        }
      }

      if (unit && MEASURE_UNIT_FOR_CONTAINER.test(unit.trim())) {
        const containerMatch = remainder.match(CONTAINER_AFTER_SIZE);
        if (containerMatch) {
          remainder = containerMatch[2];
        }
      }

      if (unit) {
        const secondaryMatch = remainder.match(SECONDARY_MEASUREMENT_PREFIX);
        if (secondaryMatch) {
          alternateMeasurements = [
            ...alternateMeasurements,
            { quantityText: secondaryMatch[1].trim(), unit: secondaryMatch[2].trim() },
          ];
          remainder = secondaryMatch[3];
        }
      }

      const alternatePrefix = extractLeadingParenthetical(remainder);
      const parsedAlternates = alternatePrefix
        ? parseAlternateMeasurements(alternatePrefix.inner)
        : null;
      if (alternatePrefix && parsedAlternates) {
        alternateMeasurements = [...alternateMeasurements, ...parsedAlternates];
        remainder = alternatePrefix.remainder;
      }
    } else {
      const impreciseMatch = source.match(UNQUANTIFIED_IMPRECISE_UNIT_PREFIX);
      if (impreciseMatch) {
        unit = impreciseMatch[1].trim();
        remainder = impreciseMatch[2].trim();
      } else if (shouldUseCrfFallback(source)) {
        const crfParsed = parseIngredientLineWithCrf(source);
        if (
          crfParsed.ingredientName &&
          (crfParsed.quantityText || crfParsed.unit)
        ) {
          return {
            ...crfParsed,
            preparation: [leadingOptional, crfParsed.preparation]
              .filter(Boolean)
              .join(", "),
          };
        }
      }
    }
  }

  if (unit) {
    const afterOf = remainder.match(LEADING_OF);
    if (afterOf) remainder = afterOf[1];
  }

  let leadingPreparation = "";
  const leadingPreparationMatch = remainder.match(LEADING_PREPARATION);
  if (leadingPreparationMatch) {
    leadingPreparation = leadingPreparationMatch[1].trim();
    remainder = leadingPreparationMatch[2];
  }

  const split = splitPreparation(remainder);
  let ingredientName = split.ingredientName
    .replace(/\[([^\[\]]+)\]/g, "$1")
    .replace(/[*†‡]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  let splitPreparationText = split.preparation;
  let promotedInformalMeasurement = false;
  const hasExplicitPackageSize = /\([^)]+\)/.test(quantityText);

  if (
    unit &&
    INFORMAL_COUNT_UNITS.test(unit.trim()) &&
    !hasExplicitPackageSize &&
    !additionalMeasurements.length
  ) {
    if (split.trailingMeasurements.length) {
      const [promoted, ...restAlternates] = split.trailingMeasurements;
      quantityText = promoted.quantityText;
      unit = promoted.unit;
      alternateMeasurements = [...alternateMeasurements, ...restAlternates];
      promotedInformalMeasurement = true;
    } else if (splitPreparationText) {
      const embedded = extractEmbeddedParentheticalMeasurements(
        splitPreparationText,
        ingredientName,
      );
      if (embedded) {
        const [promoted, ...restAlternates] = embedded.measurements;
        quantityText = promoted.quantityText;
        unit = promoted.unit;
        alternateMeasurements = [...alternateMeasurements, ...restAlternates];
        splitPreparationText = embedded.remainingNote;
        promotedInformalMeasurement = true;
        if (embedded.fromAlternativeOr && parseConfidence === "confirmed") {
          parseConfidence = "suggested";
          parseNote = "Used quantifiable parenthetical measurement — verify.";
        }
      }
    }
  }

  if (!promotedInformalMeasurement && split.trailingMeasurements.length) {
    alternateMeasurements = [
      ...alternateMeasurements,
      ...split.trailingMeasurements,
    ];
  }
  const preparation = [leadingOptional, leadingPreparation, splitPreparationText]
    .filter(Boolean)
    .join(", ");

  if (!ingredientName) {
    // Attempt CRF rescue when the prefix parser stripped everything and lost the ingredient name.
    const crfTag = tagIngredientLineWithCrf(source);
    if (crfTag.tokens.length >= 2 && crfTag.minTokenMargin >= 1.5) {
      const rescued = parseIngredientLineWithCrf(source);
      if (rescued.ingredientName && rescued.ingredientName !== source) {
        return {
          ...rescued,
          preparation: [leadingOptional, rescued.preparation]
            .filter(Boolean)
            .join(", "),
        };
      }
    }
    ingredientName = source || "Unparsed ingredient";
    parseConfidence = "suggested";
    parseNote = "No clear ingredient identity was found.";
  } else if (parseConfidence === "confirmed") {
    if (split.needsReview) {
      parseConfidence = "suggested";
      parseNote = "Preparation or serving wording needs review.";
    } else if (AMBIGUOUS_PHRASE.test(ingredientName)) {
      parseConfidence = "suggested";
      parseNote = "Alternative, addition, or division wording needs review.";
    } else if (/\s+and\s+/i.test(ingredientName)) {
      parseConfidence = "suggested";
      parseNote = "This line may contain more than one ingredient.";
    } else if (PREPARATION_IN_NAME.test(ingredientName)) {
      parseConfidence = "suggested";
      parseNote = "Preparation wording may still be part of the ingredient identity.";
    }
  }

  return {
    quantityText,
    unit,
    ...(additionalMeasurements.length ? { additionalMeasurements } : {}),
    alternateMeasurements,
    ingredientName,
    preparation,
    parseConfidence,
    parseNote,
  };
}

const COMPOSITE_SEPARATOR = /\s*\+\s*|\s+plus\s+|\s+and\s+/gi;
const QUANTITY_ONLY_CHECK = new RegExp(`^${QUANTITY_PATTERN}\\s*$`, "i");
const STARTS_WITH_QUANTITY = new RegExp(`^${QUANTITY_PATTERN}(?:\\s+|(?=[A-Za-z]))`, "i");

function splitTopLevelCompositeClauses(value: string): string[] | null {
  const matches: { start: number; end: number; text: string }[] = [];
  let depth = 0;

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char === "(") depth += 1;
    else if (char === ")" && depth > 0) depth -= 1;
    if (depth !== 0) continue;

    COMPOSITE_SEPARATOR.lastIndex = index;
    const match = COMPOSITE_SEPARATOR.exec(value);
    if (match && match.index === index) {
      matches.push({ start: index, end: index + match[0].length, text: match[0] });
      index += match[0].length - 1;
    }
  }

  if (!matches.length) return null;

  const clauses: string[] = [];
  let cursor = 0;
  for (const separator of matches) {
    const left = value.slice(cursor, separator.start).trim();
    const right = value.slice(separator.end).trim();
    // Never split a written mixed fraction like "2 and 1/4 cups flour",
    // and only split when the right clause starts with its own quantity
    // and the left clause already contains a real ingredient word.
    if (
      !left ||
      !right ||
      QUANTITY_ONLY_CHECK.test(left) ||
      !STARTS_WITH_QUANTITY.test(right)
    ) {
      continue;
    }
    const leftParsed = parseIngredientLine(left);
    if (!leftParsed.ingredientName || QUANTITY_ONLY_CHECK.test(leftParsed.ingredientName)) {
      continue;
    }
    clauses.push(left);
    cursor = separator.end;
  }

  if (!clauses.length) return null;
  const tail = value.slice(cursor).trim();
  if (!tail) return null;
  clauses.push(tail);
  return clauses.length >= 2 ? clauses : null;
}

const SALT_PAIR_CLAUSE =
  /^(?:(?:fine|coarse|flaky|kosher|sea|table|iodized|maldon|cooking|pinch\s+of|meer|fein(?:es)?|grob(?:es)?|fleur\s+de)\s+)*(?:salt|salz|meersalz|sel|sal|sale)$/i;
const PEPPER_PAIR_CLAUSE =
  /^(?:(?:freshly|fresh|coarsely|finely|frisch(?:er)?|schwarz(?:er)?|weiß(?:er)?|noir|negra|nero)\s+)*(?:(?:ground|cracked|gemahlen(?:er)?|moulu|molida|macinato)\s+)*(?:(?:black|white|schwarz(?:er)?|weiß(?:er)?)\s+)*(?:pepper|peppercorns?|pfeffer|poivre|pimienta|pepe)(?:\s+(?:noir|negra|nero|moulu|molida|macinato))?$/i;
const SALT_AND_PEPPER_SEPARATOR = /^(.+?)\s+(?:and|&|und|et|y|e)\s+(.+)$/i;

function splitSaltAndPepperClauses(value: string): [string, string] | null {
  const match = value.trim().match(SALT_AND_PEPPER_SEPARATOR);
  if (!match) return null;
  const left = match[1].trim();
  const right = match[2].trim();
  if (
    (SALT_PAIR_CLAUSE.test(left) && PEPPER_PAIR_CLAUSE.test(right)) ||
    (PEPPER_PAIR_CLAUSE.test(left) && SALT_PAIR_CLAUSE.test(right))
  ) {
    return [left, right];
  }
  return null;
}

export function parseIngredientLines(original: string): ParsedIngredientLine[] {
  const source = decodeHtmlEntities(original).trim();
  if (!source) return [parseIngredientLine(original)];

  // Compound same-ingredient measurements ("1 cup + 2 tbsp flour") stay as 1 record.
  if (COMPOUND_MEASUREMENT_PREFIX.test(source)) {
    return [parseIngredientLine(original)];
  }

  // Extract a trailing line-wide preparation (e.g. "1 large egg + 1 egg yolk, room temperature"
  // or "Fine sea salt and freshly ground black pepper, to taste") so split items inherit it cleanly.
  const delimiterIndex = findTopLevelDelimiter(source);
  let head = delimiterIndex > 0 ? source.slice(0, delimiterIndex).trim() : source;
  let sharedPreparation =
    delimiterIndex > 0 ? source.slice(delimiterIndex + 1).trim() : "";

  if (!sharedPreparation) {
    const flexibleTail = head.match(FLEXIBLE_SUFFIX);
    if (flexibleTail) {
      head = flexibleTail[1].trim();
      sharedPreparation = flexibleTail[2].trim();
    } else {
      const trailingParen = extractTrailingParenthetical(head);
      if (
        trailingParen &&
        /^(?:or\s+)?(?:to\s+taste|as\s+needed|for\s+serving|to\s+serve|optional)$/i.test(
          trailingParen.inner,
        ) &&
        splitSaltAndPepperClauses(trailingParen.head)
      ) {
        head = trailingParen.head;
        sharedPreparation = trailingParen.inner;
      }
    }
  }

  const saltPepperPair = splitSaltAndPepperClauses(head);
  if (saltPepperPair) {
    return saltPepperPair.map((clause) => {
      const parsed = parseIngredientLine(clause);
      return {
        ...parsed,
        preparation: [parsed.preparation, sharedPreparation].filter(Boolean).join(", "),
        parseConfidence: "confirmed" as const,
        parseNote: undefined,
      };
    });
  }

  const clauses = splitTopLevelCompositeClauses(head);
  if (!clauses) {
    return [parseIngredientLine(original)];
  }

  const parsedParts = clauses.map((clause) => {
    const parsed = parseIngredientLine(clause);
    const preparation = [parsed.preparation, sharedPreparation]
      .filter(Boolean)
      .join(", ");
    return {
      ...parsed,
      preparation,
      parseConfidence: "suggested" as const,
      parseNote: "Auto-split composite line — verify.",
    };
  });

  if (parsedParts.some((part) => !part.ingredientName.trim())) {
    return [parseIngredientLine(original)];
  }

  return parsedParts;
}
