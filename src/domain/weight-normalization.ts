import type { IngredientMeasurement } from "./ingredient-line-parser";
import { normalizeIngredientName } from "./ingredient-normalization";
import {
  lookupPortionWeight,
  type PortionSize,
  type PortionWeightEntry,
} from "./portion-weights";
import { parseNumericQuantity } from "./quantity-parser";
import type { Ingredient } from "./recipe";

export type WeightConfidence =
  | "override"
  | "exact"
  | "estimated"
  | "unconvertible";

export type IngredientWeight = {
  grams: number | null;
  confidence: WeightConfidence;
  source: string;
  note?: string;
};

const MASS_UNIT_TO_GRAMS: Readonly<Record<string, number>> = {
  g: 1,
  gm: 1,
  gms: 1,
  gram: 1,
  grams: 1,
  kg: 1000,
  kgs: 1000,
  kilogram: 1000,
  kilograms: 1000,
  mg: 0.001,
  milligram: 0.001,
  milligrams: 0.001,
  oz: 28.3495,
  ozs: 28.3495,
  ounce: 28.3495,
  ounces: 28.3495,
  lb: 453.592,
  lbs: 453.592,
  pound: 453.592,
  pounds: 453.592,
};

const VOLUME_UNIT_TO_CUPS: Readonly<Record<string, number>> = {
  c: 1,
  cup: 1,
  cups: 1,
  tbs: 1 / 16,
  tbsp: 1 / 16,
  tbsps: 1 / 16,
  tablespoon: 1 / 16,
  tablespoons: 1 / 16,
  t: 1 / 48,
  tsp: 1 / 48,
  tsps: 1 / 48,
  teaspoon: 1 / 48,
  teaspoons: 1 / 48,
  "fl oz": 1 / 8,
  "fl ozs": 1 / 8,
  "fluid ounce": 1 / 8,
  "fluid ounces": 1 / 8,
  ml: 1 / 236.588,
  milliliter: 1 / 236.588,
  milliliters: 1 / 236.588,
  millilitre: 1 / 236.588,
  millilitres: 1 / 236.588,
  cl: 10 / 236.588,
  centiliter: 10 / 236.588,
  centiliters: 10 / 236.588,
  centilitre: 10 / 236.588,
  centilitres: 10 / 236.588,
  dl: 100 / 236.588,
  deciliter: 100 / 236.588,
  deciliters: 100 / 236.588,
  decilitre: 100 / 236.588,
  decilitres: 100 / 236.588,
  l: 1000 / 236.588,
  liter: 1000 / 236.588,
  liters: 1000 / 236.588,
  litre: 1000 / 236.588,
  litres: 1000 / 236.588,
  go: 180 / 236.588,
  pt: 2,
  pts: 2,
  pint: 2,
  pints: 2,
  qt: 4,
  qts: 4,
  quart: 4,
  quarts: 4,
  gal: 16,
  gals: 16,
  gallon: 16,
  gallons: 16,
};

const CULINARY_UNIT_SINGULAR: Readonly<Record<string, string>> = {
  clove: "clove",
  cloves: "clove",
  head: "head",
  heads: "head",
  stalk: "stalk",
  stalks: "stalk",
  rib: "rib",
  ribs: "rib",
  slice: "slice",
  slices: "slice",
  strip: "strip",
  strips: "strip",
  stick: "stick",
  sticks: "stick",
  knob: "knob",
  knobs: "knob",
  piece: "piece",
  pieces: "piece",
  inch: "inch",
  inches: "inch",
  in: "inch",
  fillet: "fillet",
  fillets: "fillet",
  filet: "fillet",
  filets: "fillet",
  bunch: "bunch",
  bunches: "bunch",
  leaf: "leaf",
  leaves: "leaf",
  sprig: "sprig",
  sprigs: "sprig",
  spear: "spear",
  spears: "spear",
  ear: "ear",
  ears: "ear",
  wedge: "wedge",
  wedges: "wedge",
  kernel: "kernel",
  kernels: "kernel",
};

const MULTILINGUAL_UNIT_MAP: Readonly<Record<string, string>> = {
  // German
  el: "tbsp",
  essloffel: "tbsp",
  esslöffel: "tbsp",
  tl: "tsp",
  teeloffel: "tsp",
  teelöffel: "tsp",
  zehe: "clove",
  zehen: "clove",
  scheibe: "slice",
  scheiben: "slice",
  bund: "bunch",
  prise: "pinch",
  prisen: "pinch",
  // French
  cas: "tbsp",
  càs: "tbsp",
  cs: "tbsp",
  "c a s": "tbsp",
  "c à s": "tbsp",
  "c a soupe": "tbsp",
  "c à soupe": "tbsp",
  "cuillere a soupe": "tbsp",
  "cuilleres a soupe": "tbsp",
  "cuillère à soupe": "tbsp",
  "cuillères à soupe": "tbsp",
  cac: "tsp",
  càc: "tsp",
  cc: "tsp",
  "c a c": "tsp",
  "c à c": "tsp",
  "c a cafe": "tsp",
  "c à café": "tsp",
  "cuillere a cafe": "tsp",
  "cuilleres a cafe": "tsp",
  "cuillère à café": "tsp",
  "cuillères à café": "tsp",
  gousse: "clove",
  gousses: "clove",
  tranche: "slice",
  tranches: "slice",
  verre: "cup",
  verres: "cup",
  pincee: "pinch",
  pincée: "pinch",
  // Spanish / Italian
  cda: "tbsp",
  cdas: "tbsp",
  cucharada: "tbsp",
  cucharadas: "tbsp",
  cucchiaio: "tbsp",
  cucchiai: "tbsp",
  cdta: "tsp",
  cdtas: "tsp",
  cucharadita: "tsp",
  cucharaditas: "tsp",
  cucchiaino: "tsp",
  cucchiaini: "tsp",
  taza: "cup",
  tazas: "cup",
  diente: "clove",
  dientes: "clove",
  spicchio: "clove",
  spicchi: "clove",
  pizca: "pinch",
  pizzico: "pinch",
  // Japanese / Chinese
  大さじ: "tbsp",
  小さじ: "tsp",
  カップ: "cup",
  合: "go",
  片: "clove",
  個: "",
  本: "",
  少々: "pinch",
  ひとつまみ: "pinch",
  // German count shorthand
  stück: "",
  stuck: "",
  stk: "",
};

const BUTTER_GRAMS_PER_STICK = 113.4;

const PACKAGE_QUANTITY_PATTERN = /^(.+?)\s*\(\s*([^()]+?)\s*\)$/;
const PACKAGE_INNER_MEASUREMENT =
  /^([0-9./¼½¾⅓⅔⅛⅜⅝⅞]+(?:\s*(?:-|–|—|to|\s)\s*[0-9./¼½¾⅓⅔⅛⅜⅝⅞]+)*)(?:\s*-\s*|\s*)([a-zA-Z.]+(?:\s+ozs?\.?|\s+ounces?)?)(?:\s+(?:cans?|tins?|jars?|bottles?|box(?:es)?|bags?|packages?|pkgs?\.?|packets?|cartons?))?$/i;
const UNIT_MEASURE_QUALIFIER =
  /^(?:rounded|heaped|heaping|level|scant|generous|packed)\s+/i;
const METRIC_MASS_UNITS = new Set([
  "g",
  "gm",
  "gms",
  "gram",
  "grams",
  "kg",
  "kgs",
  "kilogram",
  "kilograms",
  "mg",
  "milligram",
  "milligrams",
]);

function normalizeUnitToken(unit: string): string {
  const trimmed = unit.trim().replace(UNIT_MEASURE_QUALIFIER, "");
  // Preserve classic US recipe shorthand case distinction: uppercase "T." = tablespoon, lowercase "t." = teaspoon.
  if (trimmed === "T" || trimmed === "T.") return "tbsp";
  const normalized = trimmed
    .toLocaleLowerCase("en")
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  return MULTILINGUAL_UNIT_MAP[normalized] ?? normalized;
}

function roundGrams(value: number): number {
  return Math.round(value * 10) / 10;
}

function detectPortionSize(text: string): PortionSize | null {
  const lower = text.toLocaleLowerCase("en");
  if (/\bextra[-\s]+large\b/.test(lower)) return "extra-large";
  if (/\bjumbo\b/.test(lower)) return "jumbo";
  if (/\bsmall\b/.test(lower)) return "small";
  if (/\bmedium\b/.test(lower)) return "medium";
  if (/\blarge\b/.test(lower)) return "large";
  return null;
}

function matchCupPrepInText(
  text: string,
  entry: PortionWeightEntry,
): { prepKey: string; gramsPerCup: number } | null {
  if (!entry.gramsPerCupByPrep || !text.trim()) return null;
  const lower = text.toLocaleLowerCase("en");
  for (const [prepKey, gramsPerCup] of Object.entries(entry.gramsPerCupByPrep)) {
    const pattern = new RegExp(`\\b${prepKey}\\b`, "i");
    if (pattern.test(lower)) {
      return { prepKey, gramsPerCup };
    }
  }
  return null;
}

function detectCupPrepKey(
  nameText: string,
  prepText: string,
  entry: PortionWeightEntry,
): { prepKey: string; gramsPerCup: number } | null {
  // Always prefer the prep state named directly in ingredientName (e.g. "dried chickpeas")
  // over notes in preparation (e.g. "Do NOT use canned or cooked chickpeas").
  return (
    matchCupPrepInText(nameText, entry) ??
    matchCupPrepInText(
      prepText.replace(/\b(?:do\s+not|don['’]t|not|never)\s+use\b[^,;)]*/gi, ""),
      entry,
    )
  );
}

function convertExactMass(
  measurement: IngredientMeasurement,
  labelPrefix: string,
): IngredientWeight | null {
  const parsed = parseNumericQuantity(measurement.quantityText);
  if (!parsed) return null;
  const unitKey = normalizeUnitToken(measurement.unit);
  const factor = MASS_UNIT_TO_GRAMS[unitKey];
  if (!factor) return null;

  return {
    grams: roundGrams(parsed.value * factor),
    confidence: parsed.isApproximate ? "estimated" : "exact",
    source: `${labelPrefix} (${measurement.quantityText.trim()} ${measurement.unit.trim()})`,
    note: parsed.note,
  };
}

function convertPackageMeasurement(
  quantityText: string,
  entry: PortionWeightEntry | undefined,
): IngredientWeight | null {
  const match = quantityText.trim().match(PACKAGE_QUANTITY_PATTERN);
  if (!match) return null;

  const countParsed = parseNumericQuantity(match[1]);
  if (!countParsed) return null;

  const candidates = match[2]
    .split(/\s*[\/;,]\s*/)
    .map((part) => part.trim().match(PACKAGE_INNER_MEASUREMENT))
    .filter((candidate): candidate is RegExpMatchArray => Boolean(candidate))
    .map((candidate) => {
      const qtyParsed = parseNumericQuantity(candidate[1]);
      if (!qtyParsed) return null;
      const unitRaw = candidate[2].trim();
      const unitKey = normalizeUnitToken(unitRaw);
      return {
        qtyText: candidate[1].trim(),
        qtyParsed,
        unitRaw,
        unitKey,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  if (!candidates.length) return null;

  // Prefer explicit metric mass first (e.g. 340g over 12oz in "1 (340g/12oz)"),
  // then imperial mass (oz/lb), then volume density fallback.
  const massCandidates = candidates.filter((item) => MASS_UNIT_TO_GRAMS[item.unitKey]);
  const chosenMass =
    massCandidates.find((item) => METRIC_MASS_UNITS.has(item.unitKey)) ??
    massCandidates[0];
  if (chosenMass) {
    const massFactor = MASS_UNIT_TO_GRAMS[chosenMass.unitKey];
    const isApprox = countParsed.isApproximate || chosenMass.qtyParsed.isApproximate;
    const grams = roundGrams(
      countParsed.value * chosenMass.qtyParsed.value * massFactor,
    );
    return {
      grams,
      confidence: isApprox ? "estimated" : "exact",
      source: `Package weight (${match[1].trim()} × ${chosenMass.qtyText} ${chosenMass.unitRaw})`,
      note: countParsed.note ?? chosenMass.qtyParsed.note,
    };
  }

  for (const candidate of candidates) {
    const volumeFactor = VOLUME_UNIT_TO_CUPS[candidate.unitKey];
    if (volumeFactor && entry?.gramsPerCup) {
      const grams = roundGrams(
        countParsed.value *
          candidate.qtyParsed.value *
          volumeFactor *
          entry.gramsPerCup,
      );
      return {
        grams,
        confidence: "estimated",
        source: `${entry.reference}: ${match[1].trim()} × ${candidate.qtyText} ${candidate.unitRaw} @ ${entry.gramsPerCup} g/cup`,
        note: countParsed.note ?? candidate.qtyParsed.note,
      };
    }
  }

  return null;
}

function convertButterStick(
  measurement: IngredientMeasurement,
  groupKey: string,
  labelPrefix: string,
): IngredientWeight | null {
  if (groupKey !== "butter") return null;
  const unitKey = normalizeUnitToken(measurement.unit);
  if (unitKey !== "stick" && unitKey !== "sticks") return null;
  const parsed = parseNumericQuantity(measurement.quantityText);
  if (!parsed) return null;

  return {
    grams: roundGrams(parsed.value * BUTTER_GRAMS_PER_STICK),
    confidence: parsed.isApproximate ? "estimated" : "exact",
    source: `${labelPrefix} (${measurement.quantityText.trim()} ${measurement.unit.trim()} @ 113.4 g/stick)`,
    note: parsed.note,
  };
}

function convertPortionMeasurement(
  measurement: IngredientMeasurement,
  entry: PortionWeightEntry,
  nameText: string,
  prepText: string,
): IngredientWeight | null {
  const parsed = parseNumericQuantity(measurement.quantityText);
  if (!parsed) return null;
  const unitKey = normalizeUnitToken(measurement.unit);
  const contextText = [nameText, prepText].filter(Boolean).join(" ");

  // 1. Whole-item count (e.g. "2 medium carrots", "2 large eggs", "1 yellow onion")
  // or trailing culinary unit inside ingredientName (e.g. "3 garlic cloves", "2 celery stalks").
  if (!unitKey) {
    if (entry.gramsPerUnit) {
      const lowerContext = contextText.toLocaleLowerCase("en");
      for (const [token, singular] of Object.entries(CULINARY_UNIT_SINGULAR)) {
        const gramsEach = entry.gramsPerUnit[singular];
        if (!gramsEach) continue;
        const unitInName = new RegExp(`\\b${token}\\b`, "i");
        if (unitInName.test(lowerContext)) {
          return {
            grams: roundGrams(parsed.value * gramsEach),
            confidence: "estimated",
            source: `${entry.reference}: ${measurement.quantityText.trim()} ${token} × ${gramsEach} g`,
            note: parsed.note,
          };
        }
      }
      // German compound clove suffix (e.g. "2 Knoblauchzehe" -> 2 cloves × 3 g)
      if (entry.gramsPerUnit.clove && /(?:zehe|zehen)\b/i.test(lowerContext)) {
        const gramsEach = entry.gramsPerUnit.clove;
        return {
          grams: roundGrams(parsed.value * gramsEach),
          confidence: "estimated",
          source: `${entry.reference}: ${measurement.quantityText.trim()} clove × ${gramsEach} g`,
          note: parsed.note,
        };
      }
    }

    const detectedSize = detectPortionSize(contextText);
    const sizeGrams =
      detectedSize && entry.gramsPerEachBySize?.[detectedSize]
        ? entry.gramsPerEachBySize[detectedSize]
        : undefined;

    if (sizeGrams) {
      return {
        grams: roundGrams(parsed.value * sizeGrams),
        confidence: "estimated",
        source: `${entry.reference}: ${measurement.quantityText.trim()} ${detectedSize} × ${sizeGrams} g`,
        note: parsed.note,
      };
    }

    if (entry.gramsPerEach) {
      return {
        grams: roundGrams(parsed.value * entry.gramsPerEach),
        confidence: "estimated",
        source: `${entry.reference}: ${measurement.quantityText.trim()} × ${entry.gramsPerEach} g`,
        note: parsed.note,
      };
    }
    return null;
  }

  // 2. Culinary unit count (e.g. "3 cloves garlic", "2 stalks celery", "4 strips bacon")
  const singularUnit = CULINARY_UNIT_SINGULAR[unitKey];
  if (singularUnit && entry.gramsPerUnit?.[singularUnit]) {
    const gramsEach = entry.gramsPerUnit[singularUnit];
    return {
      grams: roundGrams(parsed.value * gramsEach),
      confidence: "estimated",
      source: `${entry.reference}: ${measurement.quantityText.trim()} ${measurement.unit.trim()} × ${gramsEach} g`,
      note: parsed.note,
    };
  }

  // 3. Volume unit (prep-aware cup density first, then standard cup density)
  const cupsFactor = VOLUME_UNIT_TO_CUPS[unitKey];
  if (cupsFactor) {
    const prepMatch = detectCupPrepKey(nameText, prepText, entry);
    const gramsPerCup = prepMatch?.gramsPerCup ?? entry.gramsPerCup;
    if (gramsPerCup) {
      const grams = roundGrams(parsed.value * cupsFactor * gramsPerCup);
      const prepTag = prepMatch ? ` ${prepMatch.prepKey}` : "";
      return {
        grams,
        confidence: "estimated",
        source: `${entry.reference}: ${measurement.quantityText.trim()} ${measurement.unit.trim()}${prepTag} @ ${gramsPerCup} g/cup`,
        note: parsed.note,
      };
    }
  }

  return null;
}

const ALTERNATIVE_CHOICE_SPLIT = /\s+(?:or|\/|and\/or)\s+/i;

function resolveEntryByName(name: string): PortionWeightEntry | undefined {
  const normalized = normalizeIngredientName(name);
  return lookupPortionWeight(normalized.groupKey);
}

function resolveAlternativePortionEntry(
  ingredientName: string,
): PortionWeightEntry | undefined {
  const cleaned = ingredientName.trim();
  if (!ALTERNATIVE_CHOICE_SPLIT.test(cleaned)) return undefined;

  const parts = cleaned
    .split(ALTERNATIVE_CHOICE_SPLIT)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length !== 2) return undefined;

  const [rawLeft, rawRight] = parts;
  const rightEntry = resolveEntryByName(rawRight);
  if (!rightEntry) return undefined;

  // When right has multiple words (e.g. "chicken or vegetable stock", "olive or vegetable oil"),
  // prefer the shared trailing base noun ("chicken stock") before standalone rawLeft ("chicken").
  let leftEntry: PortionWeightEntry | undefined;
  const rightWords = rawRight.split(/\s+/).filter(Boolean);
  for (let suffixLen = 1; suffixLen < rightWords.length; suffixLen += 1) {
    const candidate = `${rawLeft} ${rightWords.slice(-suffixLen).join(" ")}`;
    const matched = resolveEntryByName(candidate);
    if (matched) {
      leftEntry = matched;
      break;
    }
  }
  if (!leftEntry) {
    leftEntry = resolveEntryByName(rawLeft);
  }
  if (!leftEntry) return undefined;

  const result: {
    gramsPerCup?: number;
    gramsPerEach?: number;
    reference: PortionWeightEntry["reference"];
  } = {
    reference: leftEntry.reference,
  };

  if (leftEntry.gramsPerCup && rightEntry.gramsPerCup) {
    const maxCup = Math.max(leftEntry.gramsPerCup, rightEntry.gramsPerCup);
    const diffRatio =
      Math.abs(leftEntry.gramsPerCup - rightEntry.gramsPerCup) / maxCup;
    if (diffRatio <= 0.05) {
      result.gramsPerCup = Math.round(
        (leftEntry.gramsPerCup + rightEntry.gramsPerCup) / 2,
      );
    }
  }

  if (leftEntry.gramsPerEach && rightEntry.gramsPerEach) {
    const maxEach = Math.max(leftEntry.gramsPerEach, rightEntry.gramsPerEach);
    const diffRatio =
      Math.abs(leftEntry.gramsPerEach - rightEntry.gramsPerEach) / maxEach;
    if (diffRatio <= 0.05) {
      result.gramsPerEach = Math.round(
        (leftEntry.gramsPerEach + rightEntry.gramsPerEach) / 2,
      );
    }
  }

  return result.gramsPerCup || result.gramsPerEach ? result : undefined;
}

export type WeightInputIngredient = Pick<
  Ingredient,
  | "id"
  | "quantityText"
  | "unit"
  | "additionalMeasurements"
  | "alternateMeasurements"
  | "groupKey"
> &
  Partial<Pick<Ingredient, "ingredientName" | "preparation">> & {
    overrideGroupKey?: string;
  };

export function estimateIngredientWeight(
  ingredient: WeightInputIngredient,
  weightOverrides?: Readonly<Record<string, number>>,
): IngredientWeight {
  const override = weightOverrides?.[ingredient.id];
  if (typeof override === "number" && Number.isFinite(override) && override > 0) {
    return {
      grams: roundGrams(override),
      confidence: "override",
      source: "Local gram override",
    };
  }

  const primary: IngredientMeasurement = {
    quantityText: ingredient.quantityText,
    unit: ingredient.unit,
  };
  const additionals = ingredient.additionalMeasurements ?? [];
  const allPrimaryParts = [primary, ...additionals];
  const entry =
    lookupPortionWeight(ingredient.groupKey) ??
    (ingredient.overrideGroupKey
      ? lookupPortionWeight(ingredient.overrideGroupKey)
      : undefined) ??
    (ingredient.ingredientName
      ? resolveAlternativePortionEntry(ingredient.ingredientName)
      : undefined);
  const nameText = ingredient.ingredientName ?? "";
  const prepText = ingredient.preparation ?? "";

  // 1. Prefer exact mass from primary (and any compound additional) measurements.
  const primaryMassParts = allPrimaryParts.map((part) =>
    convertExactMass(part, "Exact weight"),
  );
  if (primaryMassParts.every((part): part is IngredientWeight => Boolean(part))) {
    if (primaryMassParts.length === 1) return primaryMassParts[0];
    return {
      grams: roundGrams(
        primaryMassParts.reduce((sum, part) => sum + (part.grams ?? 0), 0),
      ),
      confidence: primaryMassParts.some((part) => part.confidence === "estimated")
        ? "estimated"
        : "exact",
      source: `Exact weight (${allPrimaryParts
        .map((part) => `${part.quantityText.trim()} ${part.unit.trim()}`.trim())
        .join(" + ")})`,
    };
  }

  // 2. Prefer explicit mass from alternateMeasurements (e.g. "(281g)" or "((12oz))")
  // over estimating from volume!
  for (const alternate of ingredient.alternateMeasurements) {
    const altMass = convertExactMass(alternate, "Recipe alternate");
    if (altMass) return altMass;
  }

  // 3. Explicit package net weight (e.g. "2 (14.5 oz) cans diced tomatoes" or "1 (400g) tin chickpeas").
  const packageWeight = convertPackageMeasurement(ingredient.quantityText, entry);
  if (packageWeight) return packageWeight;

  // 4. Exact butter sticks (primary or alternate).
  const primaryStick =
    additionals.length === 0
      ? convertButterStick(primary, ingredient.groupKey, "Butter sticks")
      : null;
  if (primaryStick) return primaryStick;
  for (const alternate of ingredient.alternateMeasurements) {
    const altStick = convertButterStick(
      alternate,
      ingredient.groupKey,
      "Recipe alternate",
    );
    if (altStick) return altStick;
  }

  // 5. Inspectable USDA FDC / FAO INFOODS / King Arthur portion & density table.
  if (entry) {
    const primaryEstimatedParts = allPrimaryParts.map(
      (part) =>
        convertExactMass(part, "Exact weight") ??
        convertButterStick(part, ingredient.groupKey, "Butter sticks") ??
        convertPortionMeasurement(part, entry, nameText, prepText),
    );
    if (
      primaryEstimatedParts.every((part): part is IngredientWeight => Boolean(part))
    ) {
      if (primaryEstimatedParts.length === 1) return primaryEstimatedParts[0];
      return {
        grams: roundGrams(
          primaryEstimatedParts.reduce((sum, part) => sum + (part.grams ?? 0), 0),
        ),
        confidence: "estimated",
        source: `Estimated: ${allPrimaryParts
          .map((part) => `${part.quantityText.trim()} ${part.unit.trim()}`.trim())
          .join(" + ")}`,
      };
    }

    for (const alternate of ingredient.alternateMeasurements) {
      const altEstimated = convertPortionMeasurement(alternate, entry, nameText, prepText);
      if (altEstimated) return altEstimated;
    }
  }

  return {
    grams: null,
    confidence: "unconvertible",
    source:
      ingredient.quantityText.trim() || ingredient.unit.trim()
        ? "No verified density for this unit/ingredient"
        : "No quantity entered",
  };
}
