import { createIngredient } from "../domain/ingredient-normalization";
import {
  parseIngredientLines,
  type IngredientMeasurement,
} from "../domain/ingredient-line-parser";
import type {
  Ingredient,
  IngredientDistinction,
  IngredientGroupOverride,
  MatchDecision,
  Recipe,
} from "../domain/recipe";

export const DEFAULT_STUDY_TITLE = "Chocolate chip cookies";

const STORAGE_KEY = "mise.recipe-study.v10";
const LEGACY_STORAGE_KEYS = [
  "mise.recipe-study.v9",
  "mise.recipe-study.v8",
  "mise.recipe-study.v7",
  "mise.recipe-study.v6",
  "mise.recipe-study.v5",
  "mise.recipe-study.v4",
  "mise.recipe-study.v3",
  "mise.recipe-study.v2",
  "mise.recipe-study.v1",
];

export type LocalStudy = {
  version: 10;
  studyTitle: string;
  includeSampleRecipes: boolean;
  customRecipes: Recipe[];
  selectedRecipeIds: string[];
  matchDecisions: MatchDecision[];
  distinctionOverrides: Record<string, IngredientDistinction[]>;
  splitIngredientIds: string[];
  ingredientGroupOverrides: Record<string, IngredientGroupOverride>;
  groupLabelOverrides: Record<string, string>;
  confirmedParsedIngredientIds: string[];
  weightOverrides: Record<string, number>;
};

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isMeasurement(value: unknown): value is IngredientMeasurement {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.quantityText === "string" && typeof candidate.unit === "string";
}

const DISTINCTION_KINDS = new Set([
  "technique",
  "preparation",
  "specification",
  "variety",
  "form",
  "other",
]);

function isDistinction(value: unknown): value is IngredientDistinction {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.key === "string" &&
    typeof candidate.label === "string" &&
    typeof candidate.kind === "string" &&
    DISTINCTION_KINDS.has(candidate.kind)
  );
}

function isMatchDecision(value: unknown): value is MatchDecision {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.groupId === "string" &&
    (candidate.relationship === "same" || candidate.relationship === "variant")
  );
}

function parseDistinctionOverrides(
  value: unknown,
): Record<string, IngredientDistinction[]> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (
    entries.some(
      ([ingredientId, distinctions]) =>
        !ingredientId ||
        !Array.isArray(distinctions) ||
        !distinctions.every(isDistinction),
    )
  ) {
    return null;
  }
  return Object.fromEntries(entries) as Record<string, IngredientDistinction[]>;
}

function parseIngredientGroupOverrides(
  value: unknown,
): Record<string, IngredientGroupOverride> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  for (const [ingredientId, override] of entries) {
    if (!ingredientId || !override || typeof override !== "object") return null;
    const candidate = override as Record<string, unknown>;
    if (
      typeof candidate.groupKey !== "string" ||
      !candidate.groupKey.trim() ||
      typeof candidate.groupLabel !== "string" ||
      !candidate.groupLabel.trim()
    ) {
      return null;
    }
  }
  return Object.fromEntries(entries) as Record<string, IngredientGroupOverride>;
}

function parseWeightOverrides(
  value: unknown,
): Record<string, number> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  for (const [ingredientId, grams] of entries) {
    if (
      !ingredientId ||
      typeof grams !== "number" ||
      !Number.isFinite(grams) ||
      grams <= 0
    ) {
      return null;
    }
  }
  return Object.fromEntries(entries) as Record<string, number>;
}

function parseGroupLabelOverrides(
  value: unknown,
): Record<string, string> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  for (const [groupId, label] of entries) {
    if (!groupId || typeof label !== "string") return null;
  }
  return Object.fromEntries(entries) as Record<string, string>;
}

const LOOKS_UNPARSED_NAME = /\(\(|^[\d¼½¾⅓⅔⅛⅜⅝⅞]/;

function upgradeIngredient(value: unknown, fromLegacyVersion: boolean): Ingredient | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== "string" || typeof candidate.original !== "string") {
    return null;
  }

  const isCurrent =
    typeof candidate.quantityText === "string" &&
    typeof candidate.unit === "string" &&
    (candidate.additionalMeasurements === undefined ||
      (Array.isArray(candidate.additionalMeasurements) &&
        candidate.additionalMeasurements.every(isMeasurement))) &&
    Array.isArray(candidate.alternateMeasurements) &&
    candidate.alternateMeasurements.every(isMeasurement) &&
    typeof candidate.ingredientName === "string" &&
    typeof candidate.preparation === "string" &&
    (candidate.parseConfidence === "confirmed" ||
      candidate.parseConfidence === "suggested") &&
    (candidate.parseNote === undefined || typeof candidate.parseNote === "string") &&
    typeof candidate.normalizedName === "string" &&
    typeof candidate.groupKey === "string" &&
    typeof candidate.groupLabel === "string" &&
    (candidate.confidence === "confirmed" || candidate.confidence === "suggested") &&
    Array.isArray(candidate.distinctions) &&
    candidate.distinctions.every(isDistinction);

  if (isCurrent) {
    const userEditedParse =
      typeof candidate.userEditedParse === "boolean"
        ? candidate.userEditedParse
        : undefined;

    if (fromLegacyVersion && LOOKS_UNPARSED_NAME.test(candidate.ingredientName as string)) {
      return {
        ...createIngredient(candidate.id, candidate.original),
        userEditedParse: false,
      };
    }

    // Safely auto-reparse untouched imports whenever parser capabilities improve:
    // - explicitly untouched (`userEditedParse === false`) single-line imports re-parse cleanly;
    // - legacy v10 rows (`userEditedParse === undefined`) also upgrade when a newly recognized
    //   unit (e.g. "servings", "knob", "Tl", "El") was previously stuck at the start of ingredientName.
    if (userEditedParse !== true) {
      const freshParts = parseIngredientLines(candidate.original);
      if (freshParts.length === 1) {
        const fresh = freshParts[0];
        const savedUnit = (candidate.unit as string).trim();
        const savedNameLower = (candidate.ingredientName as string)
          .trim()
          .toLocaleLowerCase("en");
        const unitWasStuckInName =
          !savedUnit &&
          Boolean(fresh.unit.trim()) &&
          savedNameLower.startsWith(`${fresh.unit.trim().toLocaleLowerCase("en")} `);

        if (userEditedParse === false || unitWasStuckInName) {
          const preservedConfirmed =
            candidate.parseConfidence === "confirmed" &&
            fresh.parseConfidence === "suggested";
          return {
            ...createIngredient(
              candidate.id,
              candidate.original,
              preservedConfirmed
                ? { ...fresh, parseConfidence: "confirmed", parseNote: undefined }
                : fresh,
            ),
            userEditedParse: false,
          };
        }
      }
    }

    return {
      ...createIngredient(candidate.id, candidate.original, {
        quantityText: candidate.quantityText as string,
        unit: candidate.unit as string,
        ...(Array.isArray(candidate.additionalMeasurements) &&
        candidate.additionalMeasurements.length
          ? {
              additionalMeasurements:
                candidate.additionalMeasurements as IngredientMeasurement[],
            }
          : {}),
        alternateMeasurements: candidate.alternateMeasurements as IngredientMeasurement[],
        ingredientName: candidate.ingredientName as string,
        preparation: candidate.preparation as string,
        parseConfidence: candidate.parseConfidence as "confirmed" | "suggested",
        parseNote: candidate.parseNote as string | undefined,
      }),
      ...(userEditedParse !== undefined ? { userEditedParse } : {}),
    };
  }

  const hasLegacyParsedShape =
    typeof candidate.quantityText === "string" &&
    typeof candidate.unit === "string" &&
    typeof candidate.ingredientName === "string" &&
    typeof candidate.preparation === "string" &&
    (candidate.parseConfidence === "confirmed" ||
      candidate.parseConfidence === "suggested") &&
    (candidate.parseNote === undefined || typeof candidate.parseNote === "string");

  if (hasLegacyParsedShape) {
    const alternateMeasurements =
      typeof candidate.alternateQuantityText === "string" &&
      typeof candidate.alternateUnit === "string" &&
      (candidate.alternateQuantityText || candidate.alternateUnit)
        ? [
            {
              quantityText: candidate.alternateQuantityText,
              unit: candidate.alternateUnit,
            },
          ]
        : [];
    return createIngredient(candidate.id, candidate.original, {
      quantityText: candidate.quantityText as string,
      unit: candidate.unit as string,
      alternateMeasurements,
      ingredientName: candidate.ingredientName as string,
      preparation: candidate.preparation as string,
      parseConfidence: candidate.parseConfidence as "confirmed" | "suggested",
      parseNote: candidate.parseNote as string | undefined,
    });
  }

  return createIngredient(candidate.id, candidate.original);
}

function upgradeRecipe(value: unknown, fromLegacyVersion: boolean): Recipe | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.id !== "string" ||
    typeof candidate.title !== "string" ||
    typeof candidate.sourceLabel !== "string" ||
    (candidate.sourceUrl !== undefined && typeof candidate.sourceUrl !== "string") ||
    (candidate.servings !== undefined && typeof candidate.servings !== "string") ||
    typeof candidate.accent !== "string" ||
    !Array.isArray(candidate.ingredients)
  ) {
    return null;
  }

  const ingredients = candidate.ingredients.map((item) =>
    upgradeIngredient(item, fromLegacyVersion),
  );
  if (ingredients.some((ingredient) => ingredient === null)) return null;

  return {
    id: candidate.id,
    title: candidate.title,
    sourceLabel: candidate.sourceLabel,
    sourceUrl: candidate.sourceUrl as string | undefined,
    servings: candidate.servings as string | undefined,
    accent: candidate.accent,
    ingredients: ingredients as Ingredient[],
  };
}

export function parseStoredStudy(raw: string): LocalStudy | null {
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const version = value.version;
    const isPreV6Legacy =
      version === 1 || version === 2 || version === 3 || version === 4 || version === 5;
    const isLegacyVersion =
      isPreV6Legacy || version === 6 || version === 7 || version === 8 || version === 9;
    if (
      (!isLegacyVersion && version !== 10) ||
      !Array.isArray(value.customRecipes) ||
      !isStringArray(value.selectedRecipeIds) ||
      (isPreV6Legacy && value.selectedRecipeIds.length < 2) ||
      !isStringArray(value.splitIngredientIds)
    ) {
      return null;
    }

    const matchDecisions =
      version === 5 ||
      version === 6 ||
      version === 7 ||
      version === 8 ||
      version === 9 ||
      version === 10
        ? Array.isArray(value.matchDecisions) &&
          value.matchDecisions.every(isMatchDecision)
          ? value.matchDecisions
          : null
        : isStringArray(value.confirmedGroupIds)
          ? value.confirmedGroupIds.map((groupId) => ({
              groupId,
              relationship: "same" as const,
            }))
          : null;
    const rawDistinctionOverrides =
      version === 5 ||
      version === 6 ||
      version === 7 ||
      version === 8 ||
      version === 9 ||
      version === 10
        ? parseDistinctionOverrides(value.distinctionOverrides)
        : {};
    const ingredientGroupOverrides =
      version === 6 ||
      version === 7 ||
      version === 8 ||
      version === 9 ||
      version === 10
        ? parseIngredientGroupOverrides(value.ingredientGroupOverrides)
        : {};
    const groupLabelOverrides =
      version === 10 ? parseGroupLabelOverrides(value.groupLabelOverrides) : {};
    const confirmedParsedIngredientIds =
      version === 8 || version === 9 || version === 10
        ? isStringArray(value.confirmedParsedIngredientIds)
          ? value.confirmedParsedIngredientIds
          : null
        : [];
    const weightOverrides =
      version === 9 || version === 10
        ? parseWeightOverrides(value.weightOverrides)
        : {};
    const studyTitle =
      version === 6 ||
      version === 7 ||
      version === 8 ||
      version === 9 ||
      version === 10
        ? typeof value.studyTitle === "string"
          ? value.studyTitle
          : null
        : DEFAULT_STUDY_TITLE;
    const includeSampleRecipes =
      version === 6 ||
      version === 7 ||
      version === 8 ||
      version === 9 ||
      version === 10
        ? typeof value.includeSampleRecipes === "boolean"
          ? value.includeSampleRecipes
          : null
        : true;

    if (
      !matchDecisions ||
      !rawDistinctionOverrides ||
      !ingredientGroupOverrides ||
      !groupLabelOverrides ||
      !confirmedParsedIngredientIds ||
      !weightOverrides ||
      studyTitle === null ||
      includeSampleRecipes === null
    ) {
      return null;
    }

    const needsIngredientMigration =
      isLegacyVersion && version !== 8 && version !== 9;
    const distinctionOverrides = needsIngredientMigration
      ? Object.fromEntries(
          Object.entries(rawDistinctionOverrides).filter(([, distinctions]) =>
            distinctions.some((distinction) => Boolean(distinction.label.trim())),
          ),
        )
      : rawDistinctionOverrides;

    const customRecipes = value.customRecipes.map((recipe) =>
      upgradeRecipe(recipe, needsIngredientMigration),
    );
    if (customRecipes.some((recipe) => recipe === null)) return null;

    return {
      version: 10,
      studyTitle,
      includeSampleRecipes,
      customRecipes: customRecipes as Recipe[],
      selectedRecipeIds: value.selectedRecipeIds,
      matchDecisions,
      distinctionOverrides,
      splitIngredientIds: value.splitIngredientIds,
      ingredientGroupOverrides,
      groupLabelOverrides,
      confirmedParsedIngredientIds,
      weightOverrides,
    };
  } catch {
    return null;
  }
}

export function readLocalStudy(): LocalStudy | null {
  try {
    const current = window.localStorage.getItem(STORAGE_KEY);
    if (current) return parseStoredStudy(current);

    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      const legacy = window.localStorage.getItem(legacyKey);
      if (legacy) return parseStoredStudy(legacy);
    }
  } catch {
    // Storage access can throw in strict privacy modes or sandboxed iframes.
    return null;
  }
  return null;
}

export function writeLocalStudy(study: LocalStudy): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(study));
  } catch {
    // Browser storage is a disposable convenience. A quota or privacy-mode
    // failure must not break the comparison itself.
  }
}

export function clearLocalStudy(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      window.localStorage.removeItem(legacyKey);
    }
  } catch {
    // Ignore storage access failures during reset.
  }
}
