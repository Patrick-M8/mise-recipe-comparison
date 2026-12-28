import openFoodFactsSynonymsRaw from "../data/openfoodfacts-synonyms.json";
import usdaCatalogRaw from "../data/usda-portion-catalog.json";
import type { PortionSize, PortionWeightEntry } from "./portion-weights";
import type { IngredientRole } from "./recipe";

type CompactUsdaEntry = {
  /** Mapped Mise IngredientRole derived from USDA FoodData Central category. */
  r: IngredientRole;
  /** 1 when the entry belongs to Fruits (kept in Other rather than Vegetables). */
  f?: 1;
  /** Standard grams per US cup. */
  c?: number;
  /** Prep-specific grams per US cup (raw, cooked, chopped, diced, etc.). */
  cp?: Record<string, number>;
  /** Default whole-item grams. */
  e?: number;
  /** Size-specific whole-item grams (small, medium, large, extra-large, jumbo). */
  es?: Partial<Record<PortionSize, number>>;
  /** Culinary unit grams (fillet, spear, slice, clove, leaf, head, etc.). */
  u?: Record<string, number>;
};

const USDA_CATALOG = usdaCatalogRaw as unknown as Readonly<
  Record<string, CompactUsdaEntry>
>;
const OFF_SYNONYMS = openFoodFactsSynonymsRaw as unknown as Readonly<
  Record<string, readonly [string, string]>
>;

export function hasUsdaFood(groupKey: string): boolean {
  return Object.prototype.hasOwnProperty.call(USDA_CATALOG, groupKey);
}

export function lookupUsdaPortionWeight(
  groupKey: string,
): PortionWeightEntry | undefined {
  const entry = USDA_CATALOG[groupKey];
  if (!entry) return undefined;
  return {
    ...(entry.c !== undefined ? { gramsPerCup: entry.c } : {}),
    ...(entry.cp ? { gramsPerCupByPrep: entry.cp } : {}),
    ...(entry.e !== undefined ? { gramsPerEach: entry.e } : {}),
    ...(entry.es ? { gramsPerEachBySize: entry.es } : {}),
    ...(entry.u ? { gramsPerUnit: entry.u } : {}),
    reference: "USDA FDC",
  };
}

export function lookupUsdaRole(groupKey: string): IngredientRole | undefined {
  return USDA_CATALOG[groupKey]?.r;
}

export function isUsdaFruit(groupKey: string): boolean {
  return USDA_CATALOG[groupKey]?.f === 1;
}

export function lookupOpenFoodFactsSynonym(
  normalizedName: string,
): { groupKey: string; groupLabel: string } | undefined {
  const hit = OFF_SYNONYMS[normalizedName];
  if (!hit) return undefined;
  return { groupKey: hit[0], groupLabel: hit[1] };
}

export function getFoodCatalogStats(): {
  usdaFoodCount: number;
  synonymCount: number;
} {
  return {
    usdaFoodCount: Object.keys(USDA_CATALOG).length,
    synonymCount: Object.keys(OFF_SYNONYMS).length,
  };
}
