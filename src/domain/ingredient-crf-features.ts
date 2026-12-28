import type { CulinaryToken } from "./ingredient-tokenizer";

export const CRF_LABELS = [
  "QTY",
  "UNIT",
  "NAME",
  "PREP",
  "COMMENT",
  "SIZE",
  "SEP",
] as const;

export type CrfLabel = (typeof CRF_LABELS)[number];

export const CRF_NUM_LABELS = CRF_LABELS.length;

const FRACTION_CHAR_PATTERN = /^[¼½¾⅓⅔⅛⅜⅝⅞]$/;
const NUMBER_PATTERN =
  /^(?:\d+-\d+\/\d+|\d+\/\d+|\d+[¼½¾⅓⅔⅛⅜⅝⅞]|\d{1,3}(?:,\d{3})+|\d+(?:[.,]\d+)?|[¼½¾⅓⅔⅛⅜⅝⅞])$/;
const APPROX_WORDS = new Set(["about", "approx", "approx.", "approximately", "circa", "ca", "ca."]);
const SIZE_WORDS = new Set([
  "small",
  "medium",
  "large",
  "extra-large",
  "jumbo",
  "mini",
  "baby",
  "petite",
  "big",
  "heaping",
  "heaped",
  "rounded",
  "scant",
  "level",
  "generous",
  "good",
]);
const UNIT_WORDS = new Set([
  // English mass & volume
  "g", "g.", "gm", "gms", "gram", "grams",
  "kg", "kg.", "kgs", "kilogram", "kilograms",
  "mg", "mg.", "milligram", "milligrams",
  "oz", "oz.", "ozs", "ounce", "ounces", "fl oz", "fl. oz", "fl. oz.", "fl oz.",
  "lb", "lb.", "lbs", "lbs.", "pound", "pounds",
  "ml", "ml.", "milliliter", "milliliters", "millilitre", "millilitres",
  "cl", "cl.", "centiliter", "centiliters", "centilitre", "centilitres",
  "dl", "dl.", "deciliter", "deciliters", "decilitre", "decilitres",
  "l", "l.", "liter", "liters", "litre", "litres",
  "c", "c.", "cup", "cups",
  "tbsp", "tbsp.", "tbsps", "tbs", "tbs.", "tablespoon", "tablespoons",
  "tsp", "tsp.", "tsps", "teaspoon", "teaspoons",
  "pt", "pt.", "pint", "pints",
  "qt", "qt.", "quart", "quarts",
  "gal", "gal.", "gallon", "gallons",
  "stick", "sticks", "clove", "cloves", "head", "heads",
  "stalk", "stalks", "rib", "ribs", "slice", "slices", "strip", "strips",
  "bunch", "bunches", "sprig", "sprigs", "handful", "handfuls",
  "pinch", "pinches", "dash", "dashes", "sprinkle", "sprinkling",
  "can", "cans", "tin", "tins", "jar", "jars", "box", "boxes",
  "bag", "bags", "bottle", "bottles", "package", "packages", "pack", "packs",
  "pkg", "pkg.", "pkgs", "packet", "packets", "piece", "pieces",
  "sachet", "sachets", "pouch", "pouches",
  "knob", "knobs", "thumb", "thumbs", "serving", "servings", "portion", "portions",
  "ear", "ears", "spear", "spears", "crown", "crowns", "floret", "florets",
  "wedge", "wedges", "link", "links", "patty", "patties", "scoop", "scoops",
  "splash", "splashes", "drizzle", "drizzles", "squeeze", "squeezes", "drop", "drops",
  "fillet", "fillets", "filet", "filets", "inch", "inches", "in.",
  // German
  "el", "el.", "esslöffel", "tl", "tl.", "teelöffel",
  "prise", "prisen", "bund", "zehe", "zehen", "dose", "dosen",
  "stück", "stk", "stk.", "scheibe", "scheiben", "pck", "pck.", "päckchen",
  // French
  "càs", "cas", "cs", "càc", "cac", "cc",
  "pincée", "pincee", "gousse", "gousses", "tranche", "tranches",
  "boîte", "boite", "verre", "verres",
  // Spanish / Italian
  "cda", "cda.", "cdas", "cucharada", "cucharadas", "cucchiaio", "cucchiai",
  "cdta", "cdta.", "cdtas", "cucharadita", "cucharaditas", "cucchiaino", "cucchiaini",
  "taza", "tazas", "diente", "dientes", "spicchio", "spicchi", "pizca", "pizzico", "lata",
  // Japanese / Chinese
  "大さじ", "小さじ", "カップ", "合", "片", "個", "本", "枚", "束", "少々", "ひとつまみ", "適量",
]);

const PREP_WORDS = new Set([
  "chopped", "minced", "diced", "sliced", "shredded", "grated", "julienned",
  "cubed", "halved", "quartered", "crushed", "smashed", "mashed", "pureed",
  "peeled", "unpeeled", "deveined", "trimmed", "seeded", "deseeded", "pitted",
  "cored", "stemmed", "hulled", "husked", "rinsed", "drained", "squeezed",
  "strained", "beaten", "whisked", "whipped", "separated", "softened", "melted",
  "chilled", "cooled", "sifted", "packed", "toasted", "roasted", "blanched",
  "cooked", "uncooked", "divided", "juiced", "zested", "crumbled", "shaved",
  "torn", "pounded", "butterflied", "warmed", "cut", "room", "temperature",
  // Multilingual common prep participles
  "gewürfelt", "gehackt", "geschnitten", "gerieben", "geschält",
  "haché", "hachée", "hachées", "hachés", "coupé", "coupée", "émincé", "émincés", "râpé", "fondu",
  "picado", "picada", "cortado", "rallado", "tritato", "affettato",
]);

const PREP_ADVERBS = new Set([
  "finely", "roughly", "coarsely", "thinly", "thickly", "lightly",
  "firmly", "freshly", "well", "gently", "very", "at", "into", "bite-sized",
  "fein", "grob", "dünn", "finement",
]);

const COMMENT_WORDS = new Set([
  "optional", "taste", "needed", "serving", "serve", "garnish", "garnishing",
  "topping", "greasing", "dusting", "frying", "brushing", "drizzling",
  "note", "notes", "see", "prefer", "preferred", "recommended", "sub", "substitute",
  "extra", "more", "plus", "aka", "such", "as", "like",
]);

const PREPOSITION_OF = new Set(["of", "de", "du", "des", "di", "d'"]);
const RANGE_JOINER = new Set(["to", "-", "–", "—", "à", "bis"]);

export function isNumericToken(token: CulinaryToken): boolean {
  return NUMBER_PATTERN.test(token.text) || FRACTION_CHAR_PATTERN.test(token.text);
}

export function isUnitToken(token: CulinaryToken): boolean {
  const lower = token.lower;
  if (UNIT_WORDS.has(lower)) return true;
  if (/^c\.\s*[àa]\s*(?:soupe|caf[eé]|[sc]\.?)$/.test(lower)) return true;
  if (/^fl\.?\s*ozs?\.?$/.test(lower)) return true;
  if (token.text === "T." || token.text === "t.") return true;
  return false;
}

function tokenShape(token: CulinaryToken, prev: CulinaryToken | null = null): string {
  if (isNumericToken(token)) return "NUM";
  // Disambiguate "(for serving)" / "for serving" from count unit "2 servings" / "1 serving".
  if (
    token.lower === "serving" &&
    (prev?.lower === "for" ||
      (token.parenDepth > 0 && (!prev || !isNumericToken(prev))))
  ) {
    return "COMM";
  }
  if (isUnitToken(token)) return "UNIT";
  if (token.text === ",") return "COMMA";
  if (token.text === ":") return "COLON";
  if (token.text === "(") return "LPAREN";
  if (token.text === ")") return "RPAREN";
  if (token.text === "/") return "SLASH";
  if (token.text === "-" || token.text === "–" || token.text === "—") return "DASH";
  if (token.text === "+" || token.text === "&") return "PLUS";
  if (PREP_WORDS.has(token.lower)) return "PREP";
  if (PREP_ADVERBS.has(token.lower)) return "PADV";
  if (SIZE_WORDS.has(token.lower)) return "SIZE";
  if (COMMENT_WORDS.has(token.lower)) return "COMM";
  if (PREPOSITION_OF.has(token.lower)) return "OF";
  if (token.lower === "or" || token.lower === "and") return "CONJ";
  return "WORD";
}

/**
 * Extracts rich, inspectable discrete features for token `index` in a tokenized
 * ingredient line. Shared identically between scripts/train-ingredient-crf.mjs
 * and the runtime Viterbi decoder in src/domain/ingredient-crf-tagger.ts.
 */
export function extractCrfFeatures(
  tokens: readonly CulinaryToken[],
  index: number,
): string[] {
  const tok = tokens[index];
  const prev = index > 0 ? tokens[index - 1] : null;
  const prev2 = index > 1 ? tokens[index - 2] : null;
  const next = index + 1 < tokens.length ? tokens[index + 1] : null;
  const next2 = index + 2 < tokens.length ? tokens[index + 2] : null;

  const shape = tokenShape(tok, prev);
  const prevShape = prev ? tokenShape(prev, prev2) : "BOS";
  const prev2Shape = prev2 ? tokenShape(prev2, index > 2 ? tokens[index - 3] : null) : "BOS2";
  const nextShape = next ? tokenShape(next, tok) : "EOS";
  const next2Shape = next2 ? tokenShape(next2, next) : "EOS2";

  const feats: string[] = [
    "BIAS",
    `S=${shape}`,
    `P=${prevShape}`,
    `P2=${prev2Shape}`,
    `N=${nextShape}`,
    `N2=${next2Shape}`,
    `PS=${prevShape}|${shape}`,
    `SN=${shape}|${nextShape}`,
    `PSN=${prevShape}|${shape}|${nextShape}`,
  ];

  // Relative sentence bucket
  const relPos =
    index === 0
      ? "START"
      : index === tokens.length - 1
        ? "END"
        : index / tokens.length < 0.35
          ? "EARLY"
          : index / tokens.length < 0.7
            ? "MID"
            : "LATE";
  feats.push(`POS=${relPos}`, `S_POS=${shape}|${relPos}`);

  // Structural zone indicators
  if (tok.parenDepth > 0) feats.push("IN_PAREN", `S_PAREN=${shape}`);
  if (tok.afterComma) feats.push("AFTER_COMMA", `S_COMMA=${shape}`);
  if (tok.afterColon) feats.push("AFTER_COLON", `S_COLON=${shape}`);
  if (tok.afterDash) feats.push("AFTER_DASH", `S_DASH=${shape}`);

  // Specific lexical & morphological indicators
  if (APPROX_WORDS.has(tok.lower)) feats.push("IS_APPROX");
  if (tok.lower === "for" || tok.lower === "to") feats.push(`KW=${tok.lower}`);
  if (RANGE_JOINER.has(tok.lower) && prevShape === "NUM" && nextShape === "NUM") {
    feats.push("BETWEEN_NUMS");
  }
  if (tok.lower === "and" && prevShape === "NUM" && nextShape === "NUM") {
    feats.push("MIXED_FRAC_AND");
  }
  if (tok.lower === "or") feats.push("IS_OR");
  if (tok.lower === "cloves" || tok.lower === "clove") feats.push("IS_CLOVE_WORD");
  if (tok.lower === "with" || tok.lower === "without" || tok.lower === "in") {
    feats.push("IS_PREP_JOINER");
  }
  if (
    tok.lower.length >= 4 &&
    !isNumericToken(tok) &&
    !isUnitToken(tok) &&
    /^[a-z]+$/.test(tok.lower)
  ) {
    if (tok.lower.endsWith("ed")) feats.push("SUF_ED");
    if (tok.lower.endsWith("ly")) feats.push("SUF_LY");
    if (tok.lower.endsWith("ing")) feats.push("SUF_ING");
  }
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(tok.text)) {
    feats.push("HAS_CJK");
  }
  // Check whether there is a colon/dash later in the line (strong signal for ingredient-first!)
  const hasLaterColon = tokens.slice(index + 1).some((t) => t.parenDepth === 0 && t.text === ":");
  if (hasLaterColon && tok.parenDepth === 0) {
    feats.push("BEFORE_COLON", `S_BCOL=${shape}`);
  }
  const hasEarlierNum = tokens.slice(0, index).some((t) => t.parenDepth === 0 && isNumericToken(t));
  const hasLaterNum = tokens.slice(index + 1).some((t) => t.parenDepth === 0 && isNumericToken(t));
  if (!hasEarlierNum && hasLaterNum) {
    feats.push("BEFORE_FIRST_NUM", `S_BFN=${shape}`);
  }
  if (hasEarlierNum && !hasLaterNum) {
    feats.push("AFTER_LAST_NUM");
  }

  // Exact lowercase token feature for high-frequency structural words
  if (
    shape !== "WORD" ||
    tok.lower === "water" ||
    tok.lower === "salt" ||
    tok.lower === "pepper" ||
    tok.lower === "garlic" ||
    tok.lower === "butter" ||
    tok.lower === "flour" ||
    tok.lower === "sugar" ||
    tok.lower === "oil"
  ) {
    feats.push(`W=${tok.lower}`);
  }

  return feats;
}
