export type SmartPasteResult = {
  ingredientLines: string[];
  trimmedNonIngredientSections: boolean;
  skippedHeaders: string[];
};

const INGREDIENTS_SECTION_START =
  /^(?:#{1,6}\s*|\*{2})?(?:ingredients|ingr[eé]dients|zutaten|ingredientes|ingredienti|what\s+you(?:'ll|\s+will)?\s+need)\s*:?\*{0,2}$/i;

const NON_INGREDIENT_SECTION_START =
  /^(?:#{1,6}\s*|\*{2})?(?:instructions?|directions?|method|steps?|how\s+to\s+make(?:\s+it)?|preparation|pr[eé]paration|zubereitung|preparaci[oó]n|procedimento|recipe\s+notes?|notes?|nutrition(?:\s+information)?|equipment|tools|tips?|storage|serving\s+suggestions?)\s*:?\*{0,2}$/i;

const SUBSECTION_HEADER_COLON =
  /^(?:#{1,6}\s*|\*{2})?(?:(?:for\s+(?:the\s+)?|f[üu]r\s+(?:die|den|das)\s+|pour\s+(?:la|le|les|l['’])\s*|para\s+(?:la|el|los|las)\s+|per\s+(?:la|il|lo|i|gli|le)\s+)[\p{L}0-9\s&/'-]{1,45}|(?:the\s+)?(?:sauces?|so[ßs]en?|marinades?|dressings?|fillings?|f[üu]llung|frostings?|icings?|glazes?|toppings?|garnish(?:es)?|dough|teig|crust|batter|broths?|br[üu]he|bouillon|soup\s+base|base|tare|aromatics?|noodles?|rubs?|seasonings?|spice\s+blends?|slurr(?:y|ies)|assembly|serving|to\s+serve|to\s+garnish|zum\s+(?:servieren|garnieren)|optional\s+toppings?|stir[- ]fry\s+sauce|curry\s+paste))(?:\s*\([^)]{1,35}\))?\s*:\s*\*{0,2}$/iu;

const MARKDOWN_SUBSECTION_HEADER = /^#{1,6}\s+.+$/;
const BOLD_ONLY_SUBSECTION =
  /^\*\*(?:(?:for|f[üu]r|pour|para|per)\s+[^*]+|(?:sauces?|marinades?|dressings?|fillings?|frostings?|glazes?|toppings?|garnish(?:es)?|dough|crust|batter|broths?|tare|aromatics?|to\s+serve)(?:\s*\([^)]{1,35}\))?\s*:?)\*\*$/i;

const LEADING_BULLET_PREFIX =
  /^(?:[•▪▸▹◦‣⁃–—*+]\s+|-\s+|[▢☐☑✓✔]\s+|\[\s*[xX ]?\s*\]\s+)/;

const METADATA_NOISE_LINE =
  /^(?:prep\s+time|cook\s+time|total\s+time|servings?|yield|course|cuisine|author|calories)\s*:/i;

function stripBulletPrefix(line: string): string {
  return line.replace(LEADING_BULLET_PREFIX, "");
}

function isSubsectionHeader(trimmed: string): boolean {
  if (!trimmed || trimmed.length > 65) return false;
  if (SUBSECTION_HEADER_COLON.test(trimmed)) return true;
  if (MARKDOWN_SUBSECTION_HEADER.test(trimmed)) return true;
  if (BOLD_ONLY_SUBSECTION.test(trimmed)) return true;
  // Pure ALL-CAPS section divider without digits (e.g. "FOR THE SAUCE" or "MARINADE")
  if (
    trimmed.length >= 4 &&
    trimmed.length <= 40 &&
    !/\d/.test(trimmed) &&
    /^[A-Z][A-Z\s&/'-]+:?$/.test(trimmed) &&
    /^(?:FOR\s+|THE\s+|TO\s+SERVE|SAUCE|MARINADE|DRESSING|FILLING|FROSTING|GLAZE|TOPPING|GARNISH|DOUGH|CRUST|BATTER|BROTH|BASE|RUB|SEASONING|SLURRY)/.test(
      trimmed,
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Conservatively extracts clean ingredient lines from pasted text (plain lists,
 * Markdown bullets, YouTube descriptions, or copied full-recipe text blocks).
 *
 * Plain 1-line-per-ingredient lists pass through untouched so original wording
 * is preserved verbatim.
 */
export function extractIngredientsFromPastedText(raw: string): SmartPasteResult {
  const rawLines = raw.split("\n").map((line) => line.replace(/\r$/, ""));
  const nonEmpty = rawLines.filter((line) => line.trim().length > 0);
  if (!nonEmpty.length) {
    return {
      ingredientLines: [],
      trimmedNonIngredientSections: false,
      skippedHeaders: [],
    };
  }

  let startIndex = 0;
  let trimmedNonIngredientSections = false;
  const skippedHeaders: string[] = [];

  // If the pasted block explicitly labels an "Ingredients" section, skip any
  // preamble (title, description, timestamps, prep time) above it.
  const ingredientsHeaderIdx = rawLines.findIndex((line) =>
    INGREDIENTS_SECTION_START.test(line.trim()),
  );
  if (ingredientsHeaderIdx >= 0) {
    startIndex = ingredientsHeaderIdx + 1;
    if (ingredientsHeaderIdx > 0) {
      trimmedNonIngredientSections = true;
    }
    skippedHeaders.push(rawLines[ingredientsHeaderIdx].trim());
  }

  const ingredientLines: string[] = [];
  for (let index = startIndex; index < rawLines.length; index += 1) {
    const rawLine = rawLines[index];
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Stop once an explicit Instructions / Method / Directions / Notes block begins
    // after we have already collected at least 2 ingredients.
    if (
      ingredientLines.length >= 2 &&
      NON_INGREDIENT_SECTION_START.test(trimmed)
    ) {
      trimmedNonIngredientSections = true;
      skippedHeaders.push(trimmed);
      break;
    }

    if (ingredientsHeaderIdx >= 0 && METADATA_NOISE_LINE.test(trimmed)) {
      trimmedNonIngredientSections = true;
      continue;
    }

    if (isSubsectionHeader(trimmed)) {
      skippedHeaders.push(trimmed);
      continue;
    }

    const cleaned = stripBulletPrefix(trimmed).trim();
    if (!cleaned) continue;

    // Preserve the raw line verbatim when no bullet prefix was present.
    ingredientLines.push(cleaned === trimmed ? rawLine : cleaned);
  }

  return {
    ingredientLines,
    trimmedNonIngredientSections,
    skippedHeaders,
  };
}
