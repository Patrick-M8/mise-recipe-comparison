import { isUsdaFruit } from "./food-catalog";
import {
  formatDisplayIngredient,
  inferIngredientRole,
} from "./ingredient-normalization";
import type {
  Ingredient,
  IngredientGroupOverride,
  Recipe,
} from "./recipe";
import {
  estimateIngredientWeight,
  type IngredientWeight,
  type WeightConfidence,
} from "./weight-normalization";

export type CompositionBucket =
  | "flour"
  | "fat"
  | "sugar"
  | "liquid"
  | "protein"
  | "vegetable"
  | "egg"
  | "mixin"
  | "other";

export type CompositionItemBucket = CompositionBucket | "micro";

export const COMPOSITION_BUCKET_ORDER: readonly CompositionBucket[] = [
  "flour",
  "fat",
  "sugar",
  "liquid",
  "protein",
  "vegetable",
  "egg",
  "mixin",
  "other",
] as const;

export const COMPOSITION_BUCKET_META: Readonly<
  Record<CompositionBucket, { label: string; color: string; textColor: string }>
> = {
  flour: { label: "Flour & Starches", color: "#d6be96", textColor: "#261f12" },
  fat: { label: "Fat", color: "#e6a825", textColor: "#241804" },
  sugar: { label: "Sugar", color: "#b83b5e", textColor: "#ffffff" },
  liquid: { label: "Liquid & Dairy", color: "#2a7b9b", textColor: "#ffffff" },
  protein: { label: "Protein", color: "#b84a2b", textColor: "#ffffff" },
  vegetable: { label: "Vegetables", color: "#4d7732", textColor: "#ffffff" },
  egg: { label: "Eggs", color: "#388762", textColor: "#ffffff" },
  mixin: { label: "Mix-ins", color: "#5c4578", textColor: "#ffffff" },
  other: { label: "Other", color: "#64707d", textColor: "#ffffff" },
};

export type CompositionIngredientItem = {
  ingredient: Ingredient;
  displayName: string;
  weight: IngredientWeight;
  bucket: CompositionItemBucket;
  includedInChart: boolean;
  isServingItem?: boolean;
  skippedAsNonFormula?: boolean;
};

export type CompositionSubSegmentKey =
  | "white-sugar"
  | "brown-sugar"
  | "other-sugar";

export type CompositionSubSegment = {
  key: CompositionSubSegmentKey;
  label: string;
  grams: number;
  percentOfTotal: number;
  bakersPercent: number | null;
  percentOfBucket: number;
  color: string;
  textColor: string;
};

const SUGAR_SUBSEGMENT_ORDER: readonly CompositionSubSegmentKey[] = [
  "white-sugar",
  "brown-sugar",
  "other-sugar",
] as const;

const SUGAR_SUBSEGMENT_META: Readonly<
  Record<
    CompositionSubSegmentKey,
    { label: string; color: string; textColor: string }
  >
> = {
  "white-sugar": { label: "White sugar", color: "#cb4d70", textColor: "#ffffff" },
  "brown-sugar": { label: "Brown sugar", color: "#892743", textColor: "#ffffff" },
  "other-sugar": { label: "Other sugar", color: "#6b1d33", textColor: "#ffffff" },
};

export type CompositionSegmentItem = {
  ingredientId: string;
  displayName: string;
  grams: number;
  source: string;
  confidence: WeightConfidence;
};

export type CompositionSegment = {
  bucket: CompositionBucket;
  label: string;
  grams: number;
  percentOfTotal: number;
  bakersPercent: number | null;
  items: CompositionSegmentItem[];
  subSegments?: CompositionSubSegment[];
};

export type CompositionRatios = {
  fatToFlourPct: number | null;
  sugarToFlourPct: number | null;
  liquidToFlourPct: number | null;
};

export type RecipeComposition = {
  recipeId: string;
  totalChartGrams: number;
  totalWeightedGrams: number;
  flourGrams: number;
  isBakingFormula: boolean;
  convertedCount: number;
  exactCount: number;
  estimatedCount: number;
  overrideCount: number;
  unconvertibleCount: number;
  totalIngredients: number;
  segments: CompositionSegment[];
  ratios: CompositionRatios;
  items: CompositionIngredientItem[];
};

export type CompositionOptions = {
  includeMixins?: boolean;
  includeServingItems?: boolean;
  weightOverrides?: Readonly<Record<string, number>>;
  ingredientGroupOverrides?: Readonly<Record<string, IngredientGroupOverride>>;
};

const MICRO_GROUP_KEYS = new Set([
  "salt",
  "baking-soda",
  "baking-powder",
  "vanilla",
  "black-pepper",
  "white-pepper",
  "cumin",
  "ground-coriander",
  "turmeric",
  "paprika",
  "smoked-paprika",
  "garam-masala",
  "cinnamon",
  "oregano",
  "thyme",
  "cayenne-pepper",
  "chili-powder",
  "red-chili-powder",
  "red-pepper-flake",
  "ground-ginger",
  "kasuri-methi",
  "bay-leaf",
  "cardamom",
  "cloves",
  "garlic-powder",
  "onion-powder",
  "makrut-lime-leaves",
]);

const MICRO_DRY_SPICE_PATTERN =
  /\b(?:garam masala|curry powder|five[- ]spice|italian seasoning|herbes de provence|kasu?ri methi|kasoori methi|fenugreek|cardamom|star anise|saffron|nutmeg|allspice|chipotle powder|chili powder|chilli powder|cayenne|dried\s+(?:oregano|thyme|rosemary|sage|basil|parsley|dill|mint|tarragon|marjoram|fenugreek|bay)|bay lea(?:f|ves)|shrimp paste)\b/i;

const NON_FORMULA_PHRASE =
  /\b(?:for\s+(?:greasing|dusting|coating|lining|brushing|sprinkling|topping|rolling|the\s+pan|pan|serving|garnish(?:ing)?|decorat(?:ing|ion))|to\s+serve|to\s+taste|as\s+needed|cooking\s+spray|nonstick\s+(?:cooking\s+)?spray|baking\s+spray|optional\s+garnish)\b/i;

const PLUS_SERVING_SIDE_NOTE =
  /\bplus\s+(?:(?:extra|more|additional|[a-z]+)\s+)?(?:for\s+(?:serving|garnish(?:ing)?|topping|dipping|drizzling)|to\s+serve)\b/gi;

const SERVING_ONLY_PHRASE =
  /\b(?:for\s+(?:serving|garnish(?:ing)?|topping|dipping)|to\s+serve|optional\s+garnish|as\s+(?:a\s+)?garnish)\b/i;

const BAKING_FLOUR_GROUP_KEYS = new Set([
  "all-purpose-flour",
  "bread-flour",
  "cake-flour",
  "pastry-flour",
  "whole-wheat-flour",
  "rye-flour",
  "almond-flour",
  "oat-flour",
  "coconut-flour",
  "chickpea-flour",
  "cornmeal",
  "rolled-oats",
  "steel-cut-oats",
]);

const BAKING_FLOUR_NAME_PATTERN = /\b(?:flour|semolina|masa\s+harina|oatmeal|oats?)\b/i;
const STARCH_THICKENER_PATTERN = /\b(?:cornflour|corn\s+flour|cornstarch|corn\s+starch)\b/i;

const MIN_BAKING_FLOUR_GRAMS = 50;
const MIN_BAKING_FLOUR_SHARE = 0.12;

function isBakingFlourIngredient(
  ingredient: Ingredient,
  overrideGroupKey?: string,
): boolean {
  const effectiveGroupKey =
    overrideGroupKey &&
    !overrideGroupKey.startsWith("merged-") &&
    !overrideGroupKey.startsWith("split:")
      ? overrideGroupKey
      : ingredient.groupKey;
  if (BAKING_FLOUR_GROUP_KEYS.has(effectiveGroupKey)) return true;
  if (effectiveGroupKey === "cornstarch") return false;
  const name = ingredient.ingredientName || ingredient.original;
  return (
    BAKING_FLOUR_NAME_PATTERN.test(name) && !STARCH_THICKENER_PATTERN.test(name)
  );
}

function isServingOnlyItem(ingredient: Ingredient): boolean {
  const stripped = `${ingredient.ingredientName} ${ingredient.preparation}`.replace(
    PLUS_SERVING_SIDE_NOTE,
    "",
  );
  return SERVING_ONLY_PHRASE.test(stripped);
}

function isNonFormulaUnquantified(ingredient: Ingredient): boolean {
  const combined = `${ingredient.original} ${ingredient.ingredientName} ${ingredient.preparation}`;
  if (NON_FORMULA_PHRASE.test(combined)) return true;
  const unitLower = ingredient.unit.trim().toLocaleLowerCase("en");
  return (
    unitLower === "pinch" ||
    unitLower === "pinches" ||
    unitLower === "dash" ||
    unitLower === "dashes" ||
    unitLower === "sprinkle" ||
    unitLower === "sprinkling"
  );
}

const FRUIT_GROUP_KEYS = new Set([
  "banana",
  "apple",
  "lemon",
  "lime",
  "orange",
  "blueberry",
  "strawberry",
  "raspberry",
  "mango",
  "peach",
  "pear",
  "pineapple",
  "cherry",
  "cranberry",
  "date",
  "raisin",
  "dried-cranberry",
]);

function classifyBucket(
  ingredient: Ingredient,
  grams: number | null,
  overrideGroupKey?: string,
): CompositionItemBucket {
  const effectiveGroupKey =
    overrideGroupKey &&
    !overrideGroupKey.startsWith("merged-") &&
    !overrideGroupKey.startsWith("split:")
      ? overrideGroupKey
      : ingredient.groupKey;
  if (MICRO_GROUP_KEYS.has(effectiveGroupKey)) return "micro";
  if (
    (grams === null || grams < 20) &&
    MICRO_DRY_SPICE_PATTERN.test(ingredient.ingredientName)
  ) {
    return "micro";
  }
  const role = inferIngredientRole(effectiveGroupKey, ingredient.ingredientName);

  switch (role) {
    case "dry-base":
      return "flour";
    case "fat":
      return "fat";
    case "sweetener":
      return "sugar";
    case "liquid-dairy":
      return "liquid";
    case "protein":
      return "protein";
    case "egg":
      return "egg";
    case "leavener-salt":
      return "micro";
    case "flavor-mixin":
      return grams !== null && grams < 15 && ingredient.groupKey !== "chocolate"
        ? "micro"
        : "mixin";
    case "aromatics":
      if (grams !== null && grams < 10) return "micro";
      return FRUIT_GROUP_KEYS.has(effectiveGroupKey) ||
        isUsdaFruit(effectiveGroupKey)
        ? "other"
        : "vegetable";
    case "other":
      return grams !== null && grams < 10 ? "micro" : "other";
  }
}

function classifySugarSubSegment(
  ingredient: Ingredient,
): CompositionSubSegmentKey {
  if (ingredient.groupKey === "brown-sugar") return "brown-sugar";
  if (
    ingredient.groupKey === "granulated-sugar" ||
    ingredient.groupKey === "powdered-sugar"
  ) {
    return "white-sugar";
  }
  return "other-sugar";
}

function roundOne(value: number): number {
  return Math.round(value * 10) / 10;
}

export function computeRecipeComposition(
  recipe: Recipe,
  options: CompositionOptions = {},
): RecipeComposition {
  const includeMixins = options.includeMixins ?? false;
  const includeServingItems = options.includeServingItems ?? false;
  const weightOverrides = options.weightOverrides;

  let totalChartGrams = 0;
  let totalWeightedGrams = 0;
  let bakingFlourGrams = 0;
  let convertedCount = 0;
  let exactCount = 0;
  let estimatedCount = 0;
  let overrideCount = 0;
  let unconvertibleCount = 0;

  const sugarSubTotals = new Map<CompositionSubSegmentKey, number>();

  const bucketTotals = new Map<
    CompositionBucket,
    { grams: number; items: CompositionSegmentItem[] }
  >();

  const items: CompositionIngredientItem[] = recipe.ingredients.map((ingredient) => {
    const displayName = formatDisplayIngredient(
      ingredient.ingredientName || ingredient.original,
    );
    const overrideGroupKey = options.ingredientGroupOverrides?.[ingredient.id]?.groupKey;
    const weight = estimateIngredientWeight(
      overrideGroupKey ? { ...ingredient, overrideGroupKey } : ingredient,
      weightOverrides,
    );
    const bucket = classifyBucket(ingredient, weight.grams, overrideGroupKey);
    const isServingItem = isServingOnlyItem(ingredient);

    const skippedAsNonFormula =
      weight.grams === null &&
      (bucket === "micro" || isServingItem || isNonFormulaUnquantified(ingredient));

    if (weight.grams !== null) {
      convertedCount += 1;
      totalWeightedGrams += weight.grams;
      if (weight.confidence === "exact") exactCount += 1;
      else if (weight.confidence === "estimated") estimatedCount += 1;
      else if (weight.confidence === "override") overrideCount += 1;
    } else if (!skippedAsNonFormula) {
      unconvertibleCount += 1;
    }

    const includedInChart =
      weight.grams !== null &&
      bucket !== "micro" &&
      (!isServingItem || includeServingItems) &&
      (bucket !== "mixin" || includeMixins);

    if (includedInChart && weight.grams !== null) {
      totalChartGrams += weight.grams;
      if (bucket === "flour" && isBakingFlourIngredient(ingredient, overrideGroupKey)) {
        bakingFlourGrams += weight.grams;
      }
      const entry = bucketTotals.get(bucket) ?? { grams: 0, items: [] };
      entry.grams += weight.grams;
      entry.items.push({
        ingredientId: ingredient.id,
        displayName,
        grams: weight.grams,
        source: weight.source,
        confidence: weight.confidence,
      });
      bucketTotals.set(bucket, entry);

      if (bucket === "sugar") {
        const subKey = classifySugarSubSegment(ingredient);
        sugarSubTotals.set(subKey, (sugarSubTotals.get(subKey) ?? 0) + weight.grams);
      }
    }

    return {
      ingredient,
      displayName,
      weight,
      bucket,
      includedInChart,
      ...(isServingItem ? { isServingItem: true } : {}),
      ...(skippedAsNonFormula ? { skippedAsNonFormula: true } : {}),
    };
  });

  const isBakingFormula =
    bakingFlourGrams >= MIN_BAKING_FLOUR_GRAMS &&
    totalChartGrams > 0 &&
    bakingFlourGrams / totalChartGrams >= MIN_BAKING_FLOUR_SHARE;
  const flourGrams = isBakingFormula ? roundOne(bakingFlourGrams) : 0;
  const fatGrams = bucketTotals.get("fat")?.grams ?? 0;
  const sugarGrams = bucketTotals.get("sugar")?.grams ?? 0;
  const liquidGrams = bucketTotals.get("liquid")?.grams ?? 0;

  const segments: CompositionSegment[] = COMPOSITION_BUCKET_ORDER.flatMap((bucket) => {
    const entry = bucketTotals.get(bucket);
    if (!entry || entry.grams <= 0 || totalChartGrams <= 0) return [];

    let subSegments: CompositionSubSegment[] | undefined;
    if (bucket === "sugar") {
      const presentSubKeys = SUGAR_SUBSEGMENT_ORDER.filter(
        (key) => (sugarSubTotals.get(key) ?? 0) > 0,
      );
      if (presentSubKeys.length >= 2) {
        subSegments = presentSubKeys.map((key) => {
          const grams = sugarSubTotals.get(key) ?? 0;
          const meta = SUGAR_SUBSEGMENT_META[key];
          return {
            key,
            label: meta.label,
            grams: roundOne(grams),
            percentOfTotal: roundOne((grams / totalChartGrams) * 100),
            bakersPercent:
              flourGrams > 0 ? roundOne((grams / flourGrams) * 100) : null,
            percentOfBucket: roundOne((grams / entry.grams) * 100),
            color: meta.color,
            textColor: meta.textColor,
          };
        });
      }
    }

    return [
      {
        bucket,
        label: COMPOSITION_BUCKET_META[bucket].label,
        grams: roundOne(entry.grams),
        percentOfTotal: roundOne((entry.grams / totalChartGrams) * 100),
        bakersPercent:
          flourGrams > 0 ? roundOne((entry.grams / flourGrams) * 100) : null,
        items: entry.items,
        ...(subSegments ? { subSegments } : {}),
      },
    ];
  });

  return {
    recipeId: recipe.id,
    totalChartGrams: roundOne(totalChartGrams),
    totalWeightedGrams: roundOne(totalWeightedGrams),
    flourGrams,
    isBakingFormula,
    convertedCount,
    exactCount,
    estimatedCount,
    overrideCount,
    unconvertibleCount,
    totalIngredients: recipe.ingredients.length,
    segments,
    ratios: {
      fatToFlourPct: flourGrams > 0 && fatGrams > 0 ? roundOne((fatGrams / flourGrams) * 100) : null,
      sugarToFlourPct:
        flourGrams > 0 && sugarGrams > 0 ? roundOne((sugarGrams / flourGrams) * 100) : null,
      liquidToFlourPct:
        flourGrams > 0 && liquidGrams > 0 ? roundOne((liquidGrams / flourGrams) * 100) : null,
    },
    items,
  };
}

export function compareRecipeCompositions(
  recipes: readonly Recipe[],
  options: CompositionOptions = {},
): RecipeComposition[] {
  return recipes.map((recipe) => computeRecipeComposition(recipe, options));
}
