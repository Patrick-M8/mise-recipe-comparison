"use client";

import { useCallback, useEffect, useReducer, useSyncExternalStore } from "react";
import { SAMPLE_RECIPES } from "@/data/sample-recipes";
import {
  collectMergeGroupOverrides,
  hasNaturalAutoGroupOverlap,
} from "@/domain/comparison";
import { toNormalizedKey } from "@/domain/ingredient-normalization";
import type {
  ComparisonGroup,
  IngredientDistinction,
  IngredientDistinctionKind,
  IngredientGroupOverride,
  MatchDecision,
  MatchRelationship,
  Recipe,
} from "@/domain/recipe";
import {
  clearLocalStudy,
  DEFAULT_STUDY_TITLE,
  type LocalStudy,
  readLocalStudy,
  writeLocalStudy,
} from "@/storage/local-study";

export type StudySnapshot = {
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

type StudyReducerState = {
  study: StudySnapshot;
  undoStack: StudySnapshot[];
};

const MAX_UNDO_STEPS = 30;

type ClientHydrationSnapshot =
  | { hydrated: false; study: null }
  | { hydrated: true; study: LocalStudy | null };

const emptySubscribe = () => () => {};
const SERVER_HYDRATION: ClientHydrationSnapshot = {
  hydrated: false,
  study: null,
};
let cachedClientHydration: ClientHydrationSnapshot | null = null;

function getClientHydrationSnapshot(): ClientHydrationSnapshot {
  if (!cachedClientHydration) {
    cachedClientHydration = {
      hydrated: true,
      study: readLocalStudy(),
    };
  }
  return cachedClientHydration;
}

function getServerHydrationSnapshot(): ClientHydrationSnapshot {
  return SERVER_HYDRATION;
}

export function useStudyHydration(): ClientHydrationSnapshot {
  return useSyncExternalStore(
    emptySubscribe,
    getClientHydrationSnapshot,
    getServerHydrationSnapshot,
  );
}

function snapshotFromLocalStudy(initialStudy: LocalStudy | null): StudySnapshot {
  return {
    studyTitle: initialStudy?.studyTitle || DEFAULT_STUDY_TITLE,
    includeSampleRecipes: initialStudy?.includeSampleRecipes ?? true,
    customRecipes: initialStudy?.customRecipes ?? [],
    selectedRecipeIds:
      initialStudy?.selectedRecipeIds ??
      SAMPLE_RECIPES.map((recipe) => recipe.id),
    matchDecisions: initialStudy?.matchDecisions ?? [],
    distinctionOverrides: initialStudy?.distinctionOverrides ?? {},
    splitIngredientIds: initialStudy?.splitIngredientIds ?? [],
    ingredientGroupOverrides: initialStudy?.ingredientGroupOverrides ?? {},
    groupLabelOverrides: initialStudy?.groupLabelOverrides ?? {},
    confirmedParsedIngredientIds:
      initialStudy?.confirmedParsedIngredientIds ?? [],
    weightOverrides: initialStudy?.weightOverrides ?? {},
  };
}

function withUndo(
  state: StudyReducerState,
  nextStudy: StudySnapshot,
  recordUndo = true,
): StudyReducerState {
  if (!recordUndo) {
    return { ...state, study: nextStudy };
  }
  return {
    study: nextStudy,
    undoStack: [...state.undoStack.slice(-(MAX_UNDO_STEPS - 1)), state.study],
  };
}

function omitKeys<T>(
  record: Record<string, T>,
  keysToOmit: ReadonlySet<string>,
): Record<string, T> {
  if (!keysToOmit.size) return record;
  return Object.fromEntries(
    Object.entries(record).filter(([key]) => !keysToOmit.has(key)),
  );
}

function pruneRemovedIngredients(
  study: StudySnapshot,
  removedIds: ReadonlySet<string>,
): Partial<StudySnapshot> {
  if (!removedIds.size) return {};
  return {
    splitIngredientIds: study.splitIngredientIds.filter(
      (id) => !removedIds.has(id),
    ),
    distinctionOverrides: omitKeys(study.distinctionOverrides, removedIds),
    ingredientGroupOverrides: omitKeys(
      study.ingredientGroupOverrides,
      removedIds,
    ),
    confirmedParsedIngredientIds: study.confirmedParsedIngredientIds.filter(
      (id) => !removedIds.has(id),
    ),
    weightOverrides: omitKeys(study.weightOverrides, removedIds),
  };
}

function confirmParsedOccurrences(
  study: StudySnapshot,
  ingredientIds: ReadonlySet<string>,
): Pick<StudySnapshot, "confirmedParsedIngredientIds" | "customRecipes"> {
  return {
    confirmedParsedIngredientIds: Array.from(
      new Set([...study.confirmedParsedIngredientIds, ...ingredientIds]),
    ),
    customRecipes: study.customRecipes.map((recipe) => ({
      ...recipe,
      ingredients: recipe.ingredients.map((ingredient) =>
        ingredientIds.has(ingredient.id)
          ? {
              ...ingredient,
              parseConfidence: "confirmed",
              parseNote: undefined,
            }
          : ingredient,
      ),
    })),
  };
}

type StudyAction =
  | { type: "PUSH_UNDO" }
  | { type: "UNDO" }
  | { type: "SET_TITLE"; title: string }
  | { type: "TOGGLE_RECIPE"; recipeId: string; totalRecipes: number }
  | { type: "REORDER_RECIPE"; sourceId: string; targetId: string }
  | { type: "SAVE_RECIPE"; recipe: Recipe; existingRecipe?: Recipe }
  | { type: "REMOVE_CUSTOM_RECIPE"; recipeId: string }
  | {
      type: "SET_WEIGHT_OVERRIDE";
      ingredientId: string;
      grams: number | null;
      recordUndo: boolean;
    }
  | {
      type: "DECIDE_GROUP_RELATIONSHIP";
      group: ComparisonGroup;
      relationship: MatchRelationship;
    }
  | {
      type: "UPDATE_DISTINCTION";
      ingredientId: string;
      distinctions: IngredientDistinction[];
      distinctionIndex: number;
      field: "label" | "kind";
      value: string;
    }
  | {
      type: "ADD_DISTINCTION";
      ingredientId: string;
      distinctions: IngredientDistinction[];
    }
  | {
      type: "REMOVE_DISTINCTION";
      ingredientId: string;
      distinctions: IngredientDistinction[];
      distinctionIndex: number;
    }
  | { type: "CONFIRM_GROUP_PARSING"; group: ComparisonGroup }
  | { type: "SPLIT_GROUP"; group: ComparisonGroup }
  | {
      type: "SET_GROUP_LABEL";
      groupId: string;
      rawLabel: string;
      recordUndo: boolean;
    }
  | {
      type: "REMOVE_OCCURRENCE";
      group: ComparisonGroup;
      ingredientId: string;
    }
  | { type: "UNDO_SPLIT_GROUP"; group: ComparisonGroup }
  | {
      type: "MERGE_GROUPS";
      sourceGroup: ComparisonGroup;
      selectedTargets: readonly ComparisonGroup[];
      keepGroupId: string;
      targetKey: string;
    }
  | { type: "START_BLANK_STUDY" }
  | { type: "RESET_TO_DEMO" };

function studyReducer(
  state: StudyReducerState,
  action: StudyAction,
): StudyReducerState {
  const { study } = state;

  switch (action.type) {
    case "PUSH_UNDO":
      return {
        ...state,
        undoStack: [...state.undoStack.slice(-(MAX_UNDO_STEPS - 1)), study],
      };

    case "UNDO": {
      if (!state.undoStack.length) return state;
      const previous = state.undoStack[state.undoStack.length - 1];
      return {
        study: previous,
        undoStack: state.undoStack.slice(0, -1),
      };
    }

    case "SET_TITLE":
      if (!action.title || action.title === study.studyTitle) return state;
      return withUndo(state, { ...study, studyTitle: action.title });

    case "TOGGLE_RECIPE": {
      const { recipeId, totalRecipes } = action;
      const isSelected = study.selectedRecipeIds.includes(recipeId);
      if (isSelected && study.selectedRecipeIds.length <= 2 && totalRecipes >= 2) {
        return state;
      }
      const nextSelected = isSelected
        ? study.selectedRecipeIds.filter((id) => id !== recipeId)
        : [...study.selectedRecipeIds, recipeId];
      return withUndo(state, { ...study, selectedRecipeIds: nextSelected });
    }

    case "REORDER_RECIPE": {
      const { sourceId, targetId } = action;
      if (sourceId === targetId) return state;
      const sourceIndex = study.selectedRecipeIds.indexOf(sourceId);
      const targetIndex = study.selectedRecipeIds.indexOf(targetId);
      if (sourceIndex === -1 || targetIndex === -1) return state;
      const nextSelected = study.selectedRecipeIds.filter((id) => id !== sourceId);
      const insertAt = nextSelected.indexOf(targetId);
      if (insertAt === -1) return state;
      nextSelected.splice(
        sourceIndex < targetIndex ? insertAt + 1 : insertAt,
        0,
        sourceId,
      );
      return withUndo(state, { ...study, selectedRecipeIds: nextSelected });
    }

    case "SAVE_RECIPE": {
      const { recipe, existingRecipe } = action;
      if (existingRecipe) {
        const oldIds = new Set(existingRecipe.ingredients.map((item) => item.id));
        const newIds = new Set(recipe.ingredients.map((item) => item.id));
        const removedIds = new Set(
          Array.from(oldIds).filter((id) => !newIds.has(id)),
        );
        return withUndo(state, {
          ...study,
          customRecipes: study.customRecipes.map((candidate) =>
            candidate.id === existingRecipe.id ? recipe : candidate,
          ),
          ...pruneRemovedIngredients(study, removedIds),
        });
      }
      return withUndo(state, {
        ...study,
        customRecipes: [...study.customRecipes, recipe],
        selectedRecipeIds: [...study.selectedRecipeIds, recipe.id],
      });
    }

    case "REMOVE_CUSTOM_RECIPE": {
      const removedRecipe = study.customRecipes.find(
        (recipe) => recipe.id === action.recipeId,
      );
      const removedIds = new Set(
        removedRecipe?.ingredients.map((ingredient) => ingredient.id) ?? [],
      );
      return withUndo(state, {
        ...study,
        customRecipes: study.customRecipes.filter(
          (recipe) => recipe.id !== action.recipeId,
        ),
        selectedRecipeIds: study.selectedRecipeIds.filter(
          (id) => id !== action.recipeId,
        ),
        ...pruneRemovedIngredients(study, removedIds),
      });
    }

    case "SET_WEIGHT_OVERRIDE": {
      const { ingredientId, grams, recordUndo } = action;
      const next = { ...study.weightOverrides };
      if (grams === null || !Number.isFinite(grams) || grams <= 0) {
        delete next[ingredientId];
      } else {
        next[ingredientId] = Math.round(grams * 10) / 10;
      }
      return withUndo(state, { ...study, weightOverrides: next }, recordUndo);
    }

    case "DECIDE_GROUP_RELATIONSHIP": {
      const { group, relationship } = action;
      const ingredientIds = new Set(
        group.occurrences.map((occurrence) => occurrence.ingredient.id),
      );
      const confirmed = confirmParsedOccurrences(study, ingredientIds);
      const nextGroupOverrides = group.autoMergeReason
        ? { ...study.ingredientGroupOverrides }
        : study.ingredientGroupOverrides;
      if (group.autoMergeReason) {
        for (const item of group.occurrences) {
          if (item.ingredient.groupKey !== group.id) {
            nextGroupOverrides[item.ingredient.id] = {
              groupKey: group.id,
              groupLabel: group.label,
            };
          }
        }
      }
      return withUndo(state, {
        ...study,
        ...confirmed,
        ingredientGroupOverrides: nextGroupOverrides,
        matchDecisions: [
          ...study.matchDecisions.filter((decision) => decision.groupId !== group.id),
          { groupId: group.id, relationship },
        ],
      });
    }

    case "UPDATE_DISTINCTION": {
      const { ingredientId, distinctions, distinctionIndex, field, value } = action;
      const updated = distinctions.map((distinction, index) => {
        if (index !== distinctionIndex) return distinction;
        if (field === "kind") {
          return { ...distinction, kind: value as IngredientDistinctionKind };
        }
        return {
          ...distinction,
          label: value,
          key: toNormalizedKey(value) || distinction.key,
        };
      });
      return withUndo(
        state,
        {
          ...study,
          distinctionOverrides: {
            ...study.distinctionOverrides,
            [ingredientId]: updated,
          },
        },
        field === "kind",
      );
    }

    case "ADD_DISTINCTION":
      return withUndo(state, {
        ...study,
        distinctionOverrides: {
          ...study.distinctionOverrides,
          [action.ingredientId]: [
            ...action.distinctions,
            {
              key: `custom-${crypto.randomUUID()}`,
              label: "",
              kind: "other",
            },
          ],
        },
      });

    case "REMOVE_DISTINCTION":
      return withUndo(state, {
        ...study,
        distinctionOverrides: {
          ...study.distinctionOverrides,
          [action.ingredientId]: action.distinctions.filter(
            (_, index) => index !== action.distinctionIndex,
          ),
        },
      });

    case "CONFIRM_GROUP_PARSING": {
      const ingredientIds = new Set(
        action.group.occurrences.map((occurrence) => occurrence.ingredient.id),
      );
      return withUndo(state, {
        ...study,
        ...confirmParsedOccurrences(study, ingredientIds),
      });
    }

    case "SPLIT_GROUP": {
      const { group } = action;
      const ids = group.occurrences.map((item) => item.ingredient.id);
      const idSet = new Set(ids);
      const confirmed = confirmParsedOccurrences(study, idSet);
      const needsExplicitSplit =
        hasNaturalAutoGroupOverlap(group.occurrences) || !group.isManuallyMerged;
      return withUndo(state, {
        ...study,
        ...confirmed,
        ingredientGroupOverrides: omitKeys(study.ingredientGroupOverrides, idSet),
        splitIngredientIds: needsExplicitSplit
          ? Array.from(new Set([...study.splitIngredientIds, ...ids]))
          : study.splitIngredientIds,
        matchDecisions: study.matchDecisions.filter(
          (decision) => decision.groupId !== group.id,
        ),
      });
    }

    case "SET_GROUP_LABEL": {
      const trimmed = action.rawLabel.trim();
      const next = { ...study.groupLabelOverrides };
      if (!trimmed) {
        delete next[action.groupId];
      } else {
        next[action.groupId] = trimmed;
      }
      return withUndo(
        state,
        { ...study, groupLabelOverrides: next },
        action.recordUndo,
      );
    }

    case "REMOVE_OCCURRENCE": {
      const { group, ingredientId } = action;
      if (group.occurrences.length <= 1) return state;
      const confirmed = confirmParsedOccurrences(study, new Set([ingredientId]));
      const hadManualOverride = Boolean(study.ingredientGroupOverrides[ingredientId]);
      const remaining = group.occurrences.filter(
        (item) => item.ingredient.id !== ingredientId,
      );
      const nextGroupOverrides = { ...study.ingredientGroupOverrides };
      if (hadManualOverride) {
        delete nextGroupOverrides[ingredientId];
      }
      if (remaining.length === 1) {
        const lone = remaining[0];
        if (
          nextGroupOverrides[lone.ingredient.id]?.groupKey === group.id &&
          lone.ingredient.groupKey !== group.id
        ) {
          delete nextGroupOverrides[lone.ingredient.id];
        }
      }
      return withUndo(state, {
        ...study,
        ...confirmed,
        ingredientGroupOverrides: nextGroupOverrides,
        splitIngredientIds: !hadManualOverride
          ? study.splitIngredientIds.includes(ingredientId)
            ? study.splitIngredientIds
            : [...study.splitIngredientIds, ingredientId]
          : study.splitIngredientIds,
        matchDecisions:
          remaining.length <= 1
            ? study.matchDecisions.filter(
                (decision) => decision.groupId !== group.id,
              )
            : study.matchDecisions,
      });
    }

    case "UNDO_SPLIT_GROUP": {
      const idSet = new Set(
        action.group.occurrences.map((item) => item.ingredient.id),
      );
      return withUndo(state, {
        ...study,
        splitIngredientIds: study.splitIngredientIds.filter(
          (id) => !idSet.has(id),
        ),
        ingredientGroupOverrides: omitKeys(study.ingredientGroupOverrides, idSet),
      });
    }

    case "MERGE_GROUPS": {
      const { sourceGroup, selectedTargets, keepGroupId, targetKey } = action;
      if (!selectedTargets.length) return state;
      const involvedGroups = [sourceGroup, ...selectedTargets];
      const keepGroup =
        involvedGroups.find((candidate) => candidate.id === keepGroupId) ??
        selectedTargets[0];
      const allOccurrences = involvedGroups.flatMap(
        (candidate) => candidate.occurrences,
      );
      const allIdSet = new Set(allOccurrences.map((item) => item.ingredient.id));
      const confirmed = confirmParsedOccurrences(study, allIdSet);
      const combinedHasDistinctions = allOccurrences.some((item) =>
        item.ingredient.distinctions.some((distinction) =>
          Boolean(distinction.label.trim()),
        ),
      );
      const involvedIds = new Set(involvedGroups.map((candidate) => candidate.id));
      return withUndo(state, {
        ...study,
        ...confirmed,
        splitIngredientIds: study.splitIngredientIds.filter(
          (id) => !allIdSet.has(id),
        ),
        ingredientGroupOverrides: collectMergeGroupOverrides(
          involvedGroups,
          keepGroup,
          targetKey,
          study.ingredientGroupOverrides,
        ),
        matchDecisions: [
          ...study.matchDecisions.filter(
            (decision) =>
              !involvedIds.has(decision.groupId) && decision.groupId !== targetKey,
          ),
          {
            groupId: targetKey,
            relationship: combinedHasDistinctions ? "variant" : "same",
          },
        ],
      });
    }

    case "START_BLANK_STUDY":
      return withUndo(state, {
        studyTitle: "Untitled comparison",
        includeSampleRecipes: false,
        customRecipes: [],
        selectedRecipeIds: [],
        matchDecisions: [],
        distinctionOverrides: {},
        splitIngredientIds: [],
        ingredientGroupOverrides: {},
        groupLabelOverrides: {},
        confirmedParsedIngredientIds: [],
        weightOverrides: {},
      });

    case "RESET_TO_DEMO":
      return withUndo(state, snapshotFromLocalStudy(null));
  }
}

export function useStudyState(
  initialStudy: LocalStudy | null,
  isHydrated: boolean,
) {
  const [state, dispatch] = useReducer(studyReducer, initialStudy, (seed) => ({
    study: snapshotFromLocalStudy(seed),
    undoStack: [],
  }));
  const { study, undoStack } = state;

  useEffect(() => {
    if (!isHydrated) return;
    const nextStudy: LocalStudy = {
      version: 10,
      ...study,
    };
    cachedClientHydration = { hydrated: true, study: nextStudy };
    writeLocalStudy(nextStudy);
  }, [isHydrated, study]);

  const pushUndoSnapshot = useCallback(() => {
    dispatch({ type: "PUSH_UNDO" });
  }, []);

  const undoLastAction = useCallback(() => {
    dispatch({ type: "UNDO" });
  }, []);

  const setStudyTitle = useCallback((title: string) => {
    dispatch({ type: "SET_TITLE", title });
  }, []);

  const toggleRecipe = useCallback((recipeId: string, totalRecipes: number) => {
    dispatch({ type: "TOGGLE_RECIPE", recipeId, totalRecipes });
  }, []);

  const reorderRecipeColumn = useCallback(
    (sourceId: string, targetId: string) => {
      dispatch({ type: "REORDER_RECIPE", sourceId, targetId });
    },
    [],
  );

  const saveRecipe = useCallback((recipe: Recipe, existingRecipe?: Recipe) => {
    dispatch({ type: "SAVE_RECIPE", recipe, existingRecipe });
  }, []);

  const removeCustomRecipe = useCallback((recipeId: string) => {
    dispatch({ type: "REMOVE_CUSTOM_RECIPE", recipeId });
  }, []);

  const setWeightOverride = useCallback(
    (ingredientId: string, grams: number | null, recordUndo = true) => {
      dispatch({ type: "SET_WEIGHT_OVERRIDE", ingredientId, grams, recordUndo });
    },
    [],
  );

  const decideGroupRelationship = useCallback(
    (group: ComparisonGroup, relationship: MatchRelationship) => {
      dispatch({ type: "DECIDE_GROUP_RELATIONSHIP", group, relationship });
    },
    [],
  );

  const updateIngredientDistinction = useCallback(
    (
      ingredientId: string,
      distinctions: IngredientDistinction[],
      distinctionIndex: number,
      field: "label" | "kind",
      value: string,
    ) => {
      dispatch({
        type: "UPDATE_DISTINCTION",
        ingredientId,
        distinctions,
        distinctionIndex,
        field,
        value,
      });
    },
    [],
  );

  const addIngredientDistinction = useCallback(
    (ingredientId: string, distinctions: IngredientDistinction[]) => {
      dispatch({ type: "ADD_DISTINCTION", ingredientId, distinctions });
    },
    [],
  );

  const removeIngredientDistinction = useCallback(
    (
      ingredientId: string,
      distinctions: IngredientDistinction[],
      distinctionIndex: number,
    ) => {
      dispatch({
        type: "REMOVE_DISTINCTION",
        ingredientId,
        distinctions,
        distinctionIndex,
      });
    },
    [],
  );

  const confirmGroupParsing = useCallback((group: ComparisonGroup) => {
    dispatch({ type: "CONFIRM_GROUP_PARSING", group });
  }, []);

  const splitGroup = useCallback((group: ComparisonGroup) => {
    dispatch({ type: "SPLIT_GROUP", group });
  }, []);

  const setGroupLabelOverride = useCallback(
    (groupId: string, rawLabel: string, recordUndo = true) => {
      dispatch({ type: "SET_GROUP_LABEL", groupId, rawLabel, recordUndo });
    },
    [],
  );

  const removeOccurrenceFromGroup = useCallback(
    (group: ComparisonGroup, ingredientId: string) => {
      dispatch({ type: "REMOVE_OCCURRENCE", group, ingredientId });
    },
    [],
  );

  const undoSplitGroup = useCallback((group: ComparisonGroup) => {
    dispatch({ type: "UNDO_SPLIT_GROUP", group });
  }, []);

  const mergeGroupsTogether = useCallback(
    (
      sourceGroup: ComparisonGroup,
      selectedTargets: readonly ComparisonGroup[],
      keepGroupId: string,
    ): { count: number; targetLabel: string } | null => {
      if (!selectedTargets.length) return null;
      const involvedGroups = [sourceGroup, ...selectedTargets];
      const keepGroup =
        involvedGroups.find((candidate) => candidate.id === keepGroupId) ??
        selectedTargets[0];
      const targetKey = keepGroup.wasSplit
        ? `merged-${toNormalizedKey(keepGroup.label) || "group"}-${crypto.randomUUID().slice(0, 6)}`
        : keepGroup.id;

      dispatch({
        type: "MERGE_GROUPS",
        sourceGroup,
        selectedTargets,
        keepGroupId,
        targetKey,
      });
      return { count: involvedGroups.length, targetLabel: keepGroup.label };
    },
    [],
  );

  const startBlankStudy = useCallback(() => {
    dispatch({ type: "START_BLANK_STUDY" });
  }, []);

  const resetToDemoStudy = useCallback(() => {
    cachedClientHydration = { hydrated: true, study: null };
    clearLocalStudy();
    dispatch({ type: "RESET_TO_DEMO" });
  }, []);

  return {
    study,
    canUndo: undoStack.length > 0,
    pushUndoSnapshot,
    undoLastAction,
    setStudyTitle,
    toggleRecipe,
    reorderRecipeColumn,
    saveRecipe,
    removeCustomRecipe,
    setWeightOverride,
    decideGroupRelationship,
    updateIngredientDistinction,
    addIngredientDistinction,
    removeIngredientDistinction,
    confirmGroupParsing,
    splitGroup,
    setGroupLabelOverride,
    removeOccurrenceFromGroup,
    undoSplitGroup,
    mergeGroupsTogether,
    startBlankStudy,
    resetToDemoStudy,
  };
}
