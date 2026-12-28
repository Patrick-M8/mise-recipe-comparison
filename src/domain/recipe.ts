import type {
  IngredientMeasurement,
  ParseConfidence,
} from "./ingredient-line-parser";

export type MatchConfidence = "confirmed" | "suggested";

export type IngredientRole =
  | "dry-base"
  | "fat"
  | "sweetener"
  | "liquid-dairy"
  | "protein"
  | "egg"
  | "leavener-salt"
  | "flavor-mixin"
  | "aromatics"
  | "other";

export type IngredientDistinctionKind =
  | "technique"
  | "preparation"
  | "specification"
  | "variety"
  | "form"
  | "other";

export type IngredientDistinction = {
  key: string;
  label: string;
  kind: IngredientDistinctionKind;
};

export type MatchRelationship = "same" | "variant";

export type MatchDecision = {
  groupId: string;
  relationship: MatchRelationship;
};

export type IngredientGroupOverride = {
  groupKey: string;
  groupLabel: string;
};

export type Ingredient = {
  id: string;
  original: string;
  quantityText: string;
  unit: string;
  additionalMeasurements?: IngredientMeasurement[];
  alternateMeasurements: IngredientMeasurement[];
  ingredientName: string;
  preparation: string;
  parseConfidence: ParseConfidence;
  parseNote?: string;
  /** True when the user manually edited parsed fields; false when auto-parsed untouched. */
  userEditedParse?: boolean;
  normalizedName: string;
  groupKey: string;
  groupLabel: string;
  confidence: MatchConfidence;
  distinctions: IngredientDistinction[];
};

export type Recipe = {
  id: string;
  title: string;
  sourceLabel: string;
  sourceUrl?: string;
  servings?: string;
  accent: string;
  ingredients: Ingredient[];
};

export type ComparisonKind = "common" | "shared" | "unique";

export type IngredientOccurrence = {
  recipeId: string;
  ingredient: Ingredient;
};

export type ComparisonDistinctionOption = {
  key: string;
  label: string;
  recipeCount: number;
  recipeIds: string[];
};

export type ComparisonDistinctionSummary = {
  kind: IngredientDistinctionKind;
  options: ComparisonDistinctionOption[];
  unspecifiedRecipeCount: number;
};

export type ComparisonGroup = {
  id: string;
  label: string;
  role: IngredientRole;
  defaultGroupLabel: string;
  wasSplit: boolean;
  isManuallyMerged: boolean;
  kind: ComparisonKind;
  confidence: MatchConfidence;
  reviewReasons: ("parse" | "match")[];
  occurrences: IngredientOccurrence[];
  recipeCount: number;
  relationship: MatchRelationship;
  relationshipDecision?: MatchRelationship;
  relationshipConfidence: MatchConfidence;
  autoMergeReason?: string;
  distinctionSummaries: ComparisonDistinctionSummary[];
};

const SECOND_LEVEL_COUNTRY_TLDS = new Set([
  "co",
  "com",
  "org",
  "net",
  "gov",
  "edu",
  "ac",
]);

function parseSiteNameFromHost(hostname: string): string | null {
  const cleaned = hostname
    .trim()
    .toLocaleLowerCase("en")
    .replace(/^(?:www|m|mobile)\./, "")
    .replace(/\.+$/, "");
  if (!cleaned) return null;
  const labels = cleaned.split(".").filter(Boolean);
  if (labels.length === 1) return labels[0];
  if (
    labels.length >= 3 &&
    labels[labels.length - 1].length === 2 &&
    SECOND_LEVEL_COUNTRY_TLDS.has(labels[labels.length - 2])
  ) {
    return labels[labels.length - 3];
  }
  return labels[labels.length - 2];
}

export function extractRecipeSiteName(
  recipe: Pick<Recipe, "sourceUrl" | "sourceLabel">,
): string | null {
  if (recipe.sourceUrl) {
    try {
      const parsed = new URL(recipe.sourceUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        const site = parseSiteNameFromHost(parsed.hostname);
        if (site) return site;
      }
    } catch {
      // Fall through to sourceLabel inspection.
    }
  }

  const label = recipe.sourceLabel.trim();
  if (!label || /^manual entry$/i.test(label)) return null;
  if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(label)) {
    return parseSiteNameFromHost(label);
  }
  return null;
}
