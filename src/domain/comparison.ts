import {
  formatDisplayIngredient,
  hasExplicitNormalizationRule,
  inferIngredientRole,
  toCollapsedSpellingKey,
} from "./ingredient-normalization";
import type {
  ComparisonDistinctionSummary,
  ComparisonGroup,
  IngredientDistinction,
  IngredientGroupOverride,
  IngredientOccurrence,
  MatchRelationship,
  Recipe,
} from "./recipe";

export type ComparisonOptions = {
  splitIngredientIds?: ReadonlySet<string>;
  matchDecisions?: ReadonlyMap<string, MatchRelationship>;
  distinctionOverrides?: Readonly<Record<string, readonly IngredientDistinction[]>>;
  ingredientGroupOverrides?: Readonly<Record<string, IngredientGroupOverride>>;
  groupLabelOverrides?: Readonly<Record<string, string>>;
  confirmedParsedIngredientIds?: ReadonlySet<string>;
};

export function parseIngredientFilterTerms(query: string): string[] {
  return query
    .split(/[,;+|/]+|\s+\bor\b\s+/i)
    .map((term) => term.trim().toLocaleLowerCase("en"))
    .filter(Boolean);
}

function escapeFilterRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchesIngredientFilter(
  group: Pick<ComparisonGroup, "label" | "occurrences">,
  query: string,
  roleLabel = "",
): boolean {
  const terms = parseIngredientFilterTerms(query);
  if (!terms.length) return true;

  return terms.some((term) => {
    const pattern = new RegExp(`(?:^|[\\s\\-/("'])${escapeFilterRegExp(term)}`, "i");
    return (
      pattern.test(group.label) ||
      Boolean(roleLabel && pattern.test(roleLabel)) ||
      group.occurrences.some(
        (item) =>
          pattern.test(item.ingredient.ingredientName) ||
          pattern.test(item.ingredient.original),
      )
    );
  });
}

const KIND_ORDER = { common: 0, shared: 1, unique: 2 } as const;

const FILLER_TOKENS = new Set([
  "of",
  "the",
  "a",
  "an",
  "fresh",
  "pure",
  "organic",
  "raw",
  "large",
  "medium",
  "small",
  "extra",
  "real",
  "natural",
  "regular",
  "standard",
  "good",
  "quality",
]);

// Generic head nouns must never auto-merge on a 1-word overlap alone
// (e.g. "sugar" must not merge with "brown sugar", "oil" with "sesame oil").
const GENERIC_HEAD_NOUNS = new Set([
  "sugar",
  "flour",
  "oil",
  "butter",
  "milk",
  "cream",
  "salt",
  "pepper",
  "powder",
  "extract",
  "sauce",
  "syrup",
  "vinegar",
  "cheese",
  "chocolate",
  "water",
  "wine",
  "broth",
  "stock",
  "juice",
  "paste",
  "seed",
  "nut",
  "bean",
  "leaf",
  "herb",
  "spice",
  "chip",
  "chunk",
  "mix",
  "blend",
  "seasoning",
  "bread",
  "rice",
  "pasta",
  "noodle",
  "tea",
  "coffee",
  "fruit",
  "berry",
  "meat",
  "fish",
  "egg",
]);

// Extra modifiers that change the core culinary identity rather than form/prep
// (e.g. "white chocolate chips" vs "chocolate chips", "smoked paprika" vs "paprika").
const PROTECTED_DISTINGUISHING_MODIFIERS = new Set([
  "white",
  "black",
  "red",
  "green",
  "brown",
  "sweet",
  "unsweetened",
  "sweetened",
  "smoked",
  "hot",
  "spicy",
  "coconut",
  "almond",
  "peanut",
  "sesame",
  "rice",
  "corn",
  "oat",
  "soy",
  "fish",
  "oyster",
  "apple",
  "balsamic",
  "distilled",
  "cider",
  "gluten",
  "vegan",
  "whole",
  "skim",
  "condensed",
  "evaporated",
  "buttermilk",
  "ground",
  "dried",
  "powdered",
  "dehydrated",
  "granulated",
  "pickled",
  "candied",
  "crystallized",
]);

function singularizeOverlapToken(token: string): string {
  if (token.length <= 3 || /(?:ss|us|is|os)$/.test(token)) return token;
  if (token.endsWith("ves") && token.length > 4) return `${token.slice(0, -3)}f`;
  if (token.endsWith("ies") && token.length > 4) return `${token.slice(0, -3)}y`;
  if (token.endsWith("oes") && token.length > 4) return `${token.slice(0, -2)}`;
  if (token.endsWith("s")) return token.slice(0, -1);
  return token;
}

function contentTokens(label: string): string[] {
  const raw = label
    .trim()
    .toLocaleLowerCase("en")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const filtered = raw
    .filter((token) => !FILLER_TOKENS.has(token))
    .map(singularizeOverlapToken);
  return filtered.length ? filtered : raw.map(singularizeOverlapToken);
}

/**
 * Conservative, deterministic high-overlap auto-merge suggestion check.
 *
 * Rules & documented thresholds:
 * 1. Spelling/hyphenation equivalence: collapsed alphanumeric singular keys match
 *    (e.g. "semi-sweet baking chips" ↔ "semisweet baking chips").
 * 2. Head-noun subset containment:
 *    - Same final singular head noun.
 *    - Smaller unique token set is a strict subset of the larger token set.
 *    - Extra tokens are not protected identity-changing modifiers (e.g. "white",
 *      "peanut", "almond", "smoked").
 *    - For 1-token smaller sets: token must not be a generic head noun and
 *      larger set length <= 2 (overlap >= 0.5, e.g. "yolk" ↔ "egg yolk",
 *      "pecans" ↔ "chopped pecans").
 *    - For >= 2-token smaller sets: overlap ratio >= 0.66
 *      (e.g. "espresso powder" ↔ "instant espresso powder" = 2/3).
 *
 * Every auto-merged group is surfaced with confidence="suggested" so the user
 * can confirm or split it in one click.
 */
function findHighOverlapReason(
  labelA: string,
  labelB: string,
  bothExplicitRules: boolean,
): string | null {
  if (bothExplicitRules) return null;
  if (/\bor\b|\band\/or\b/i.test(labelA) || /\bor\b|\band\/or\b/i.test(labelB)) {
    return null;
  }

  const collapsedA = toCollapsedSpellingKey(labelA);
  const collapsedB = toCollapsedSpellingKey(labelB);
  if (collapsedA && collapsedA === collapsedB) {
    return "Spelling/hyphenation match";
  }

  const tokensA = contentTokens(labelA);
  const tokensB = contentTokens(labelB);
  if (!tokensA.length || !tokensB.length) return null;

  const headA = tokensA[tokensA.length - 1];
  const headB = tokensB[tokensB.length - 1];
  if (headA !== headB) return null;

  const uniqueA = Array.from(new Set(tokensA));
  const uniqueB = Array.from(new Set(tokensB));
  const [smaller, larger] =
    uniqueA.length <= uniqueB.length ? [uniqueA, uniqueB] : [uniqueB, uniqueA];

  const largerSet = new Set(larger);
  if (!smaller.every((token) => largerSet.has(token))) return null;

  const smallerSet = new Set(smaller);
  const extraTokens = larger.filter((token) => !smallerSet.has(token));
  if (extraTokens.some((token) => PROTECTED_DISTINGUISHING_MODIFIERS.has(token))) {
    return null;
  }

  if (smaller.length === 1) {
    if (GENERIC_HEAD_NOUNS.has(smaller[0])) return null;
    if (larger.length > 2) return null;
    return `High word overlap (${smaller.length}/${larger.length} shared words)`;
  }

  const overlapRatio = smaller.length / larger.length;
  if (overlapRatio < 0.66) return null;
  return `High word overlap (${smaller.length}/${larger.length} shared words)`;
}

function summarizeDistinctions(
  occurrences: readonly IngredientOccurrence[],
): ComparisonDistinctionSummary[] {
  const recipeIds = new Set(occurrences.map((occurrence) => occurrence.recipeId));
  const kinds = new Set(
    occurrences.flatMap((occurrence) =>
      occurrence.ingredient.distinctions
        .filter((distinction) => distinction.label.trim())
        .map((distinction) => distinction.kind),
    ),
  );

  return Array.from(kinds).map((kind) => {
    const options = new Map<
      string,
      { key: string; label: string; recipeIds: Set<string> }
    >();
    const specifiedRecipeIds = new Set<string>();

    for (const occurrence of occurrences) {
      for (const distinction of occurrence.ingredient.distinctions) {
        if (distinction.kind !== kind || !distinction.label.trim()) continue;
        const current = options.get(distinction.key) ?? {
          key: distinction.key,
          label: distinction.label,
          recipeIds: new Set<string>(),
        };
        current.recipeIds.add(occurrence.recipeId);
        specifiedRecipeIds.add(occurrence.recipeId);
        options.set(distinction.key, current);
      }
    }

    return {
      kind,
      options: Array.from(options.values())
        .map((option) => ({
          key: option.key,
          label: option.label,
          recipeCount: option.recipeIds.size,
          recipeIds: Array.from(option.recipeIds),
        }))
        .sort((left, right) => left.label.localeCompare(right.label)),
      unspecifiedRecipeCount: recipeIds.size - specifiedRecipeIds.size,
    };
  });
}

export function compareRecipes(
  recipes: readonly Recipe[],
  selectedRecipeIds: readonly string[],
  options: ComparisonOptions = {},
): ComparisonGroup[] {
  const selected = recipes.filter((recipe) => selectedRecipeIds.includes(recipe.id));
  const splitIds = options.splitIngredientIds ?? new Set<string>();
  const matchDecisions = options.matchDecisions ?? new Map<string, MatchRelationship>();
  const distinctionOverrides = options.distinctionOverrides ?? {};
  const ingredientGroupOverrides = options.ingredientGroupOverrides ?? {};
  const groupLabelOverrides = options.groupLabelOverrides ?? {};
  const confirmedParsedIds = options.confirmedParsedIngredientIds ?? new Set<string>();
  const grouped = new Map<string, IngredientOccurrence[]>();

  for (const recipe of selected) {
    for (const ingredient of recipe.ingredients) {
      const hasOverride = Object.prototype.hasOwnProperty.call(
        distinctionOverrides,
        ingredient.id,
      );
      const parseConfirmedLocally = confirmedParsedIds.has(ingredient.id);
      const effectiveIngredient =
        hasOverride || parseConfirmedLocally
          ? {
              ...ingredient,
              ...(parseConfirmedLocally
                ? { parseConfidence: "confirmed" as const, parseNote: undefined }
                : {}),
              ...(hasOverride
                ? {
                    distinctions: (distinctionOverrides[ingredient.id] ?? []).map(
                      (distinction) => ({ ...distinction }),
                    ),
                  }
                : {}),
            }
          : ingredient;
      const groupOverride = ingredientGroupOverrides[ingredient.id];
      const key = splitIds.has(ingredient.id)
        ? `split:${ingredient.id}`
        : groupOverride
          ? groupOverride.groupKey
          : ingredient.groupKey;
      const current = grouped.get(key) ?? [];
      current.push({ recipeId: recipe.id, ingredient: effectiveIngredient });
      grouped.set(key, current);
    }
  }

  const autoMergeReasons = new Map<string, string>();
  const candidateKeys = Array.from(grouped.keys())
    .filter((key) => {
      if (key.startsWith("split:")) return false;
      const occurrences = grouped.get(key) ?? [];
      return !occurrences.some((item) =>
        Object.prototype.hasOwnProperty.call(
          ingredientGroupOverrides,
          item.ingredient.id,
        ),
      );
    })
    .sort((left, right) => left.localeCompare(right));

  const absorbedKeys = new Set<string>();
  for (let i = 0; i < candidateKeys.length; i += 1) {
    const keyA = candidateKeys[i];
    if (absorbedKeys.has(keyA)) continue;
    const occA = grouped.get(keyA);
    if (!occA?.length) continue;

    for (let j = i + 1; j < candidateKeys.length; j += 1) {
      const keyB = candidateKeys[j];
      if (absorbedKeys.has(keyB)) continue;
      const occB = grouped.get(keyB);
      if (!occB?.length) continue;

      const recipesA = new Set(occA.map((item) => item.recipeId));
      const recipesB = new Set(occB.map((item) => item.recipeId));
      const combinedRecipes = new Set([...recipesA, ...recipesB]);
      if (combinedRecipes.size <= Math.max(recipesA.size, recipesB.size)) {
        continue;
      }

      const labelA = occA[0].ingredient.groupLabel;
      const labelB = occB[0].ingredient.groupLabel;
      const explicitA = occA.some((item) =>
        hasExplicitNormalizationRule(item.ingredient.normalizedName),
      );
      const explicitB = occB.some((item) =>
        hasExplicitNormalizationRule(item.ingredient.normalizedName),
      );
      const hasUncertainParse =
        occA.some((item) => item.ingredient.parseConfidence === "suggested") ||
        occB.some((item) => item.ingredient.parseConfidence === "suggested");

      const reason = findHighOverlapReason(labelA, labelB, explicitA && explicitB);
      if (!reason) continue;
      if (hasUncertainParse && reason !== "Spelling/hyphenation match") continue;

      // Prefer an explicit-rule group or shorter canonical label as the target group.
      const keepA =
        explicitA !== explicitB
          ? explicitA
          : labelA.length <= labelB.length;
      const targetKey = keepA ? keyA : keyB;
      const sourceKey = keepA ? keyB : keyA;
      const targetOcc = grouped.get(targetKey) ?? [];
      const sourceOcc = grouped.get(sourceKey) ?? [];
      grouped.set(targetKey, [...targetOcc, ...sourceOcc]);
      grouped.delete(sourceKey);
      absorbedKeys.add(sourceKey);
      autoMergeReasons.set(targetKey, reason);

      if (!keepA) break;
    }
  }

  return Array.from(grouped.entries())
    .map(([id, occurrences]): ComparisonGroup => {
      const wasSplit = id.startsWith("split:");
      const isManuallyMerged =
        !wasSplit &&
        occurrences.some((item) =>
          Object.prototype.hasOwnProperty.call(
            ingredientGroupOverrides,
            item.ingredient.id,
          ),
        );
      const autoMergeReason = autoMergeReasons.get(id);
      const recipeCount = new Set(occurrences.map((item) => item.recipeId)).size;
      const kind =
        selected.length > 0 && recipeCount === selected.length
          ? "common"
          : recipeCount > 1
            ? "shared"
            : "unique";
      const uniqueNormalizedNames = new Set(
        occurrences.map((item) => item.ingredient.normalizedName),
      );
      const suggestedMatch =
        Boolean(autoMergeReason) ||
        (occurrences.length > 1 &&
          uniqueNormalizedNames.size > 1 &&
          occurrences.some((item) => item.ingredient.confidence === "suggested"));
      const suggestedParse = occurrences.some(
        (item) => item.ingredient.parseConfidence === "suggested",
      );
      const decision = matchDecisions.get(id);
      const distinctionSummaries = summarizeDistinctions(occurrences);
      const reviewReasons: ("parse" | "match")[] = [];
      if (suggestedParse) reviewReasons.push("parse");
      if (!wasSplit && suggestedMatch && !decision) {
        reviewReasons.push("match");
      }

      const nativeOccurrence = occurrences.find(
        (item) =>
          !Object.prototype.hasOwnProperty.call(
            ingredientGroupOverrides,
            item.ingredient.id,
          ),
      );
      const overrideLabel = occurrences
        .map((item) => ingredientGroupOverrides[item.ingredient.id]?.groupLabel)
        .find(Boolean);
      const baseLabel = wasSplit
        ? formatDisplayIngredient(
            occurrences[0].ingredient.ingredientName ||
              occurrences[0].ingredient.original,
          )
        : nativeOccurrence
          ? nativeOccurrence.ingredient.groupLabel
          : overrideLabel || occurrences[0].ingredient.groupLabel;
      const customLabel = groupLabelOverrides[id]?.trim();
      const label = customLabel || baseLabel;

      const roleKey = wasSplit
        ? occurrences[0].ingredient.groupKey
        : nativeOccurrence
          ? nativeOccurrence.ingredient.groupKey
          : id;

      return {
        id,
        label,
        role: inferIngredientRole(roleKey, label),
        defaultGroupLabel: occurrences[0].ingredient.groupLabel,
        wasSplit,
        isManuallyMerged,
        kind,
        confidence: reviewReasons.length ? "suggested" : "confirmed",
        reviewReasons,
        occurrences,
        recipeCount,
        relationship:
          wasSplit ||
          decision === "same" ||
          (!decision && (recipeCount < 2 || !distinctionSummaries.length))
            ? "same"
            : "variant",
        relationshipDecision: decision,
        relationshipConfidence:
          !wasSplit && suggestedMatch && !decision ? "suggested" : "confirmed",
        ...(autoMergeReason ? { autoMergeReason } : {}),
        distinctionSummaries,
      };
    })
    .sort((left, right) => {
      const kindDifference = KIND_ORDER[left.kind] - KIND_ORDER[right.kind];
      return kindDifference || left.label.localeCompare(right.label);
    });
}

/**
 * Computes updated `ingredientGroupOverrides` when merging `involvedGroups` into
 * `keepGroup` under `targetKey`. Pins both incoming groups AND any occurrences inside
 * `keepGroup` whose native `groupKey !== targetKey` (such as occurrences absorbed by
 * the high-overlap auto-merge pass) so dragging a third row onto an auto-merged group
 * never ejects previously auto-merged members.
 */
export function collectMergeGroupOverrides(
  involvedGroups: readonly ComparisonGroup[],
  keepGroup: ComparisonGroup,
  targetKey: string,
  existingOverrides: Readonly<Record<string, IngredientGroupOverride>>,
): Record<string, IngredientGroupOverride> {
  const next: Record<string, IngredientGroupOverride> = { ...existingOverrides };
  const targetLabel = keepGroup.label;

  for (const candidate of involvedGroups) {
    for (const item of candidate.occurrences) {
      const needsPin =
        keepGroup.wasSplit ||
        candidate.id !== keepGroup.id ||
        item.ingredient.groupKey !== targetKey ||
        Object.prototype.hasOwnProperty.call(existingOverrides, item.ingredient.id);
      if (needsPin) {
        next[item.ingredient.id] = {
          groupKey: targetKey,
          groupLabel: targetLabel,
        };
      }
    }
  }

  return next;
}

/**
 * Returns true if clearing manual `ingredientGroupOverrides` on `occurrences` would
 * still allow two or more items to group automatically via matching native `groupKey`
 * or high-overlap auto-merging.
 */
export function hasNaturalAutoGroupOverlap(
  occurrences: readonly IngredientOccurrence[],
): boolean {
  const naturalKeys = new Set(occurrences.map((item) => item.ingredient.groupKey));
  if (naturalKeys.size < occurrences.length) return true;

  for (let i = 0; i < occurrences.length; i += 1) {
    for (let j = i + 1; j < occurrences.length; j += 1) {
      const a = occurrences[i];
      const b = occurrences[j];
      if (a.recipeId === b.recipeId) continue;
      const explicitBoth =
        hasExplicitNormalizationRule(a.ingredient.normalizedName) &&
        hasExplicitNormalizationRule(b.ingredient.normalizedName);
      if (
        findHighOverlapReason(
          a.ingredient.groupLabel,
          b.ingredient.groupLabel,
          explicitBoth,
        )
      ) {
        return true;
      }
    }
  }
  return false;
}
