import type {
  CompositionBucket,
  RecipeComposition,
} from "./composition";
import {
  describeOccurrenceInGroup,
  formatDisplayIngredient,
} from "./ingredient-normalization";
import type { ComparisonGroup, IngredientRole } from "./recipe";

const BASELINE_NORMALIZED_SAME_GROUPS = new Set(["whole-egg", "salt"]);

export type BaselineDiffKind =
  | "baseline"
  | "same"
  | "changed"
  | "added"
  | "omitted"
  | "absent";

export type BaselineCellDiff = {
  kind: BaselineDiffKind;
  summary: string;
  baselineTerm?: string;
  recipeTerm?: string;
};

export const COMPOSITION_BUCKET_TO_ROLES: Readonly<
  Record<CompositionBucket, readonly IngredientRole[]>
> = {
  flour: ["dry-base"],
  fat: ["fat"],
  sugar: ["sweetener"],
  liquid: ["liquid-dairy"],
  protein: ["protein"],
  vegetable: ["aromatics"],
  egg: ["egg"],
  mixin: ["flavor-mixin"],
  other: ["leavener-salt", "other"],
};

export function groupMatchesCompositionBucket(
  group: Pick<ComparisonGroup, "role">,
  bucket: CompositionBucket,
): boolean {
  return COMPOSITION_BUCKET_TO_ROLES[bucket].includes(group.role);
}

function conciseTerm(group: ComparisonGroup, recipeId: string): string {
  const occurrences = group.occurrences.filter((item) => item.recipeId === recipeId);
  if (!occurrences.length) return "";
  const deltas = occurrences.map((item) => {
    const delta = describeOccurrenceInGroup(group.label, item.ingredient);
    return (
      delta ??
      formatDisplayIngredient(
        item.ingredient.ingredientName || item.ingredient.original,
      )
    );
  });
  return deltas.join(" + ");
}

/**
 * Computes a deterministic factual diff for one recipe cell relative to a
 * user-selected baseline recipe within a comparison group.
 */
export function computeBaselineCellDiff(
  group: ComparisonGroup,
  baselineRecipeId: string,
  targetRecipeId: string,
): BaselineCellDiff {
  const baseOcc = group.occurrences.filter(
    (item) => item.recipeId === baselineRecipeId,
  );
  const targetOcc = group.occurrences.filter(
    (item) => item.recipeId === targetRecipeId,
  );

  if (targetRecipeId === baselineRecipeId) {
    return {
      kind: baseOcc.length ? "baseline" : "absent",
      summary: baseOcc.length ? conciseTerm(group, baselineRecipeId) : "—",
    };
  }

  if (!baseOcc.length && !targetOcc.length) {
    return { kind: "absent", summary: "—" };
  }

  if (!baseOcc.length && targetOcc.length) {
    const term = targetOcc
      .map((item) =>
        formatDisplayIngredient(
          item.ingredient.ingredientName || item.ingredient.original,
        ),
      )
      .join(" + ");
    return { kind: "added", summary: term, recipeTerm: term };
  }

  if (baseOcc.length && !targetOcc.length) {
    return {
      kind: "omitted",
      summary: `Omits ${group.label.toLocaleLowerCase("en")}`,
      baselineTerm: conciseTerm(group, baselineRecipeId),
    };
  }

  // Both baseline and target contain this ingredient group.
  const baseKey = baseOcc
    .map((item) => item.ingredient.normalizedName)
    .sort()
    .join("|");
  const targetKey = targetOcc
    .map((item) => item.ingredient.normalizedName)
    .sort()
    .join("|");
  const baseDistinctions = baseOcc
    .flatMap((item) => item.ingredient.distinctions.map((d) => d.key))
    .sort()
    .join("|");
  const targetDistinctions = targetOcc
    .flatMap((item) => item.ingredient.distinctions.map((d) => d.key))
    .sort()
    .join("|");

  const isBaselineNormalizedSame =
    group.relationshipDecision !== "variant" &&
    baseOcc.length > 0 &&
    targetOcc.length > 0 &&
    baseOcc.every(
      (item) =>
        BASELINE_NORMALIZED_SAME_GROUPS.has(item.ingredient.groupKey) &&
        item.ingredient.groupKey === baseOcc[0].ingredient.groupKey,
    ) &&
    targetOcc.every(
      (item) => item.ingredient.groupKey === baseOcc[0].ingredient.groupKey,
    );

  if (
    isBaselineNormalizedSame ||
    (baseKey === targetKey && baseDistinctions === targetDistinctions) ||
    (group.relationship === "same" &&
      group.relationshipConfidence === "confirmed" &&
      baseDistinctions === targetDistinctions)
  ) {
    return {
      kind: "same",
      summary: "Same",
      baselineTerm: conciseTerm(group, baselineRecipeId),
      recipeTerm: conciseTerm(group, targetRecipeId),
    };
  }

  const baseTerm = conciseTerm(group, baselineRecipeId);
  const targetTerm = conciseTerm(group, targetRecipeId);
  if (baseTerm.toLocaleLowerCase("en") === targetTerm.toLocaleLowerCase("en")) {
    return {
      kind: "same",
      summary: "Same",
      baselineTerm: baseTerm,
      recipeTerm: targetTerm,
    };
  }

  return {
    kind: "changed",
    summary: `${baseTerm} → ${targetTerm}`,
    baselineTerm: baseTerm,
    recipeTerm: targetTerm,
  };
}

export function formatRatioDelta(
  targetValue: number | null,
  baselineValue: number | null,
): string | null {
  if (targetValue === null || baselineValue === null) return null;
  const diff = Math.round(targetValue) - Math.round(baselineValue);
  if (diff === 0) return "0%";
  return diff > 0 ? `+${diff}%` : `${diff}%`;
}

export function getRecipeRatioDeltaSummary(
  target: RecipeComposition,
  baseline: RecipeComposition,
): {
  fatDelta: string | null;
  sugarDelta: string | null;
  liquidDelta: string | null;
} {
  return {
    fatDelta: formatRatioDelta(
      target.ratios.fatToFlourPct,
      baseline.ratios.fatToFlourPct,
    ),
    sugarDelta: formatRatioDelta(
      target.ratios.sugarToFlourPct,
      baseline.ratios.sugarToFlourPct,
    ),
    liquidDelta: formatRatioDelta(
      target.ratios.liquidToFlourPct,
      baseline.ratios.liquidToFlourPct,
    ),
  };
}
