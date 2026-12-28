"use client";

import {
  FormEvent,
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CompositionView, FormulaFingerprint } from "./composition-view";
import {
  ComparisonToolbar,
  SOFT_SWEET_SPOT_RECIPES,
  type ComparisonFilter,
} from "./comparison-toolbar";
import {
  CheckMarkIcon,
  CloseMarkIcon,
  safeExternalUrl,
} from "./comparison-shared";
import { IngredientMatrixRow } from "./ingredient-matrix-row";
import { IngredientReviewPanel } from "./ingredient-review-panel";
import { RecipeEditorModal } from "./recipe-editor-modal";
import { ThemeToggle } from "./theme-toggle";
import { UniqueIngredientsView } from "./unique-ingredients-view";
import { useStudyHydration, useStudyState } from "./use-study-state";
import { groupMatchesCompositionBucket } from "@/domain/baseline-diff";
import {
  compareRecipes,
  matchesIngredientFilter,
  parseIngredientFilterTerms,
} from "@/domain/comparison";
import {
  compareRecipeCompositions,
  type CompositionBucket,
} from "@/domain/composition";
import {
  INGREDIENT_ROLE_LABELS,
  INGREDIENT_ROLE_ORDER,
} from "@/domain/ingredient-normalization";
import {
  extractRecipeSiteName,
  type ComparisonGroup,
  type MatchRelationship,
  type Recipe,
} from "@/domain/recipe";
import { SAMPLE_RECIPES } from "@/data/sample-recipes";
import type { LocalStudy } from "@/storage/local-study";

type ModalSession = {
  id: number;
  editingRecipeId: string | null;
  initialUrl?: string;
};

function groupHasDifference(group: ComparisonGroup): boolean {
  if (group.kind !== "common") return true;
  return group.confidence === "suggested" || group.relationship === "variant";
}

export function RecipeComparison() {
  const hydration = useStudyHydration();
  return (
    <RecipeComparisonWorkspace
      key={hydration.study ? "saved" : "default"}
      initialStudy={hydration.study}
      isHydrated={hydration.hydrated}
    />
  );
}

function RecipeComparisonWorkspace({
  initialStudy,
  isHydrated,
}: {
  initialStudy: LocalStudy | null;
  isHydrated: boolean;
}) {
  const {
    study,
    canUndo,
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
  } = useStudyState(initialStudy, isHydrated);

  const {
    studyTitle,
    includeSampleRecipes,
    customRecipes,
    selectedRecipeIds,
    matchDecisions,
    distinctionOverrides,
    splitIngredientIds,
    ingredientGroupOverrides,
    groupLabelOverrides,
    confirmedParsedIngredientIds,
    weightOverrides,
  } = study;

  const [editingStudyTitle, setEditingStudyTitle] = useState(false);
  const [draftStudyTitle, setDraftStudyTitle] = useState(studyTitle);
  const [editingHeaderGroupId, setEditingHeaderGroupId] = useState<string | null>(
    null,
  );
  const [draftHeaderLabel, setDraftHeaderLabel] = useState("");
  const draftHeaderLabelRef = useRef("");
  const [activeFilter, setActiveFilter] = useState<ComparisonFilter>("all");
  const [bucketFilter, setBucketFilter] = useState<CompositionBucket | null>(null);
  const [baselineRecipeId, setBaselineRecipeId] = useState<string | null>(null);
  const [draggingGroupId, setDraggingGroupId] = useState<string | null>(null);
  const draggingGroupIdRef = useRef<string | null>(null);
  const [dragOverGroupId, setDragOverGroupId] = useState<string | null>(null);
  const [draggingRecipeId, setDraggingRecipeId] = useState<string | null>(null);
  const [dragOverRecipeId, setDragOverRecipeId] = useState<string | null>(null);
  const [groupByRole, setGroupByRole] = useState(true);
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const [reviewOnly, setReviewOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [emptyQuickUrl, setEmptyQuickUrl] = useState("");
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    canUndo: boolean;
  } | null>(null);
  const [isMatrixWide, setIsMatrixWide] = useState(false);
  const [showOriginalNames, setShowOriginalNames] = useState(false);
  const [showOriginalQuotes, setShowOriginalQuotes] = useState(false);
  const [showVariationDetails, setShowVariationDetails] = useState(false);
  const [expandedQuoteIds, setExpandedQuoteIds] = useState<string[]>([]);
  const [expandedVariationGroupIds, setExpandedVariationGroupIds] = useState<
    string[]
  >([]);
  const [reviewingGroupId, setReviewingGroupId] = useState<string | null>(null);
  const [modalSession, setModalSession] = useState<ModalSession | null>(null);

  const comparisonCardRef = useRef<HTMLElement>(null);
  const hoveredRecipeIdRef = useRef<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const matrixScrollRef = useRef<HTMLDivElement>(null);
  const cancelStudyTitleEditRef = useRef(false);
  const cancelHeaderEditRef = useRef(false);
  const nextModalIdRef = useRef(1);
  const groupsRef = useRef<ComparisonGroup[]>([]);
  const groupLabelOverridesRef = useRef(groupLabelOverrides);
  const showAddRecipe = modalSession !== null;

  const recipes = useMemo(
    () =>
      includeSampleRecipes
        ? [...SAMPLE_RECIPES, ...customRecipes]
        : [...customRecipes],
    [customRecipes, includeSampleRecipes],
  );
  const selectedRecipes = useMemo(() => {
    const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
    return selectedRecipeIds
      .map((id) => byId.get(id))
      .filter((recipe): recipe is Recipe => Boolean(recipe));
  }, [recipes, selectedRecipeIds]);
  const hasEnoughRecipes = selectedRecipes.length >= 2;

  const matchDecisionMap = useMemo(
    () =>
      new Map(
        matchDecisions.map((decision) => [
          decision.groupId,
          decision.relationship,
        ]),
      ),
    [matchDecisions],
  );
  const groups = useMemo(
    () =>
      hasEnoughRecipes
        ? compareRecipes(recipes, selectedRecipeIds, {
            matchDecisions: matchDecisionMap,
            distinctionOverrides,
            splitIngredientIds: new Set(splitIngredientIds),
            ingredientGroupOverrides,
            groupLabelOverrides,
            confirmedParsedIngredientIds: new Set(confirmedParsedIngredientIds),
          })
        : [],
    [
      confirmedParsedIngredientIds,
      distinctionOverrides,
      groupLabelOverrides,
      hasEnoughRecipes,
      ingredientGroupOverrides,
      matchDecisionMap,
      recipes,
      selectedRecipeIds,
      splitIngredientIds,
    ],
  );

  useEffect(() => {
    groupsRef.current = groups;
    groupLabelOverridesRef.current = groupLabelOverrides;
  }, [groupLabelOverrides, groups]);

  const counts = {
    all: groups.length,
    common: groups.filter((group) => group.kind === "common").length,
    shared: groups.filter((group) => group.kind === "shared").length,
    unique: groups.filter((group) => group.kind === "unique").length,
    suggested: groups.filter((group) => group.confidence === "suggested").length,
  };
  const effectiveReviewOnly = reviewOnly && counts.suggested > 0;
  const effectiveBaselineId =
    baselineRecipeId &&
    selectedRecipes.some((recipe) => recipe.id === baselineRecipeId)
      ? baselineRecipeId
      : null;
  const displayedRecipes = useMemo(() => {
    if (!effectiveBaselineId) return selectedRecipes;
    const baseline = selectedRecipes.find(
      (recipe) => recipe.id === effectiveBaselineId,
    );
    if (!baseline) return selectedRecipes;
    return [
      baseline,
      ...selectedRecipes.filter((recipe) => recipe.id !== effectiveBaselineId),
    ];
  }, [effectiveBaselineId, selectedRecipes]);

  const recipeCompositionsById = useMemo(() => {
    if (!hasEnoughRecipes) return new Map();
    const targetRecipes =
      activeFilter === "common"
        ? (() => {
            const commonIngredientIds = new Set(
              groups
                .filter((group) => group.kind === "common")
                .flatMap((group) =>
                  group.occurrences.map((occurrence) => occurrence.ingredient.id),
                ),
            );
            return selectedRecipes.map((recipe) => ({
              ...recipe,
              ingredients: recipe.ingredients.filter((ingredient) =>
                commonIngredientIds.has(ingredient.id),
              ),
            }));
          })()
        : selectedRecipes;

    const list = compareRecipeCompositions(targetRecipes, {
      includeMixins: false,
      weightOverrides,
      ingredientGroupOverrides,
    });
    return new Map(list.map((item) => [item.recipeId, item]));
  }, [
    activeFilter,
    groups,
    hasEnoughRecipes,
    ingredientGroupOverrides,
    selectedRecipes,
    weightOverrides,
  ]);

  const filterTerms = useMemo(
    () => parseIngredientFilterTerms(searchQuery),
    [searchQuery],
  );
  const visibleGroups = useMemo(() => {
    return groups.filter((group) => {
      if (
        activeFilter !== "all" &&
        activeFilter !== "composition" &&
        group.kind !== activeFilter
      ) {
        return false;
      }
      if (effectiveReviewOnly && group.confidence !== "suggested") {
        return false;
      }
      if (
        bucketFilter &&
        activeFilter !== "composition" &&
        !groupMatchesCompositionBucket(group, bucketFilter)
      ) {
        return false;
      }
      if (
        differencesOnly &&
        activeFilter !== "unique" &&
        activeFilter !== "composition" &&
        !groupHasDifference(group)
      ) {
        return false;
      }
      if (
        filterTerms.length &&
        !matchesIngredientFilter(
          group,
          searchQuery,
          INGREDIENT_ROLE_LABELS[group.role],
        )
      ) {
        return false;
      }
      return true;
    });
  }, [
    activeFilter,
    bucketFilter,
    differencesOnly,
    effectiveReviewOnly,
    filterTerms.length,
    groups,
    searchQuery,
  ]);
  const hasActiveSubFilters =
    effectiveReviewOnly ||
    Boolean(bucketFilter && activeFilter !== "composition") ||
    (differencesOnly && activeFilter !== "unique" && activeFilter !== "composition") ||
    filterTerms.length > 0;

  const workspaceMaxWidth =
    activeFilter === "composition"
      ? "1600px"
      : selectedRecipes.length >= 4
        ? "1520px"
        : selectedRecipes.length === 3
          ? "1220px"
          : "1040px";

  const showToast = useCallback((message: string, allowUndo = true) => {
    setToast((current) => ({
      id: (current?.id ?? 0) + 1,
      message,
      canUndo: allowUndo,
    }));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    undoLastAction();
    setEditingStudyTitle(false);
    setEditingHeaderGroupId(null);
    setReviewingGroupId(null);
    setToast(null);
  }, [canUndo, undoLastAction]);

  useEffect(() => {
    const container = matrixScrollRef.current;
    if (!container || !hasEnoughRecipes || activeFilter === "composition") {
      return;
    }

    const content = container.firstElementChild as HTMLElement | null;
    const updateOverflowState = () => {
      const neededWidth = content ? content.scrollWidth : container.scrollWidth;
      const wide = neededWidth > container.clientWidth + 1;
      setIsMatrixWide((current) => (current === wide ? current : wide));
    };

    updateOverflowState();
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(updateOverflowState)
        : null;
    observer?.observe(container);
    if (content) observer?.observe(content);
    window.addEventListener("resize", updateOverflowState);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateOverflowState);
    };
  }, [activeFilter, hasEnoughRecipes, selectedRecipes.length]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditableTarget = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable),
      );

      if (
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !showAddRecipe &&
        !isEditableTarget &&
        hasEnoughRecipes &&
        activeFilter !== "composition"
      ) {
        event.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (
        !(event.metaKey || event.ctrlKey) ||
        event.shiftKey ||
        event.key.toLowerCase() !== "z" ||
        showAddRecipe ||
        !canUndo ||
        isEditableTarget
      ) {
        return;
      }
      event.preventDefault();
      handleUndo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeFilter, canUndo, handleUndo, hasEnoughRecipes, showAddRecipe]);

  const setColumnHighlight = useCallback((recipeId: string | null) => {
    const prev = hoveredRecipeIdRef.current;
    if (prev === recipeId) return;
    hoveredRecipeIdRef.current = recipeId;
    const root = comparisonCardRef.current;
    if (!root) return;
    if (prev) {
      root
        .querySelectorAll(".is-recipe-highlighted")
        .forEach((el) => el.classList.remove("is-recipe-highlighted"));
    }
    if (recipeId) {
      root
        .querySelectorAll(`[data-recipe-id="${CSS.escape(recipeId)}"]`)
        .forEach((el) => el.classList.add("is-recipe-highlighted"));
    }
  }, []);

  function startRenamingStudy() {
    cancelStudyTitleEditRef.current = false;
    setDraftStudyTitle(studyTitle);
    setEditingStudyTitle(true);
  }

  function commitStudyTitle() {
    if (cancelStudyTitleEditRef.current) {
      cancelStudyTitleEditRef.current = false;
      setEditingStudyTitle(false);
      return;
    }
    const cleaned = draftStudyTitle.trim();
    if (cleaned && cleaned !== studyTitle) {
      setStudyTitle(cleaned);
    }
    setEditingStudyTitle(false);
  }

  function saveStudyTitle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    commitStudyTitle();
  }

  function handleReorderRecipeColumn(sourceId: string, targetId: string) {
    if (sourceId === targetId) return;
    const movedRecipe = recipes.find((candidate) => candidate.id === sourceId);
    reorderRecipeColumn(sourceId, targetId);
    if (movedRecipe) showToast(`Moved “${movedRecipe.title}”`);
  }

  function openAddRecipe() {
    setModalSession({ id: nextModalIdRef.current++, editingRecipeId: null });
  }

  function openEditRecipe(recipe: Recipe) {
    setModalSession({ id: nextModalIdRef.current++, editingRecipeId: recipe.id });
  }

  function openAddRecipeWithUrl(url: string) {
    setModalSession({
      id: nextModalIdRef.current++,
      editingRecipeId: null,
      initialUrl: url.trim() || undefined,
    });
  }

  const closeAddRecipe = useCallback(() => {
    setModalSession(null);
  }, []);

  function handleSaveModalRecipe(recipe: Recipe, existingRecipe?: Recipe) {
    saveRecipe(recipe, existingRecipe);
    showToast(
      existingRecipe
        ? `Saved changes to “${recipe.title}”`
        : `Added “${recipe.title}”`,
    );
    setModalSession(null);
  }

  function handleRemoveCustomRecipe(recipeId: string) {
    const removedRecipe = customRecipes.find((recipe) => recipe.id === recipeId);
    removeCustomRecipe(recipeId);
    if (removedRecipe) showToast(`Deleted “${removedRecipe.title}”`);
  }

  const toggleQuoteExpanded = useCallback((ingredientId: string) => {
    setExpandedQuoteIds((current) =>
      current.includes(ingredientId)
        ? current.filter((id) => id !== ingredientId)
        : [...current, ingredientId],
    );
  }, []);

  const toggleRowVariations = useCallback((groupId: string) => {
    setExpandedVariationGroupIds((current) =>
      current.includes(groupId)
        ? current.filter((id) => id !== groupId)
        : [...current, groupId],
    );
  }, []);

  const toggleReviewPanel = useCallback((group: ComparisonGroup) => {
    setReviewingGroupId((current) => (current === group.id ? null : group.id));
  }, []);

  const handleConfirmParsing = useCallback(
    (group: ComparisonGroup) => {
      confirmGroupParsing(group);
      setReviewingGroupId(null);
    },
    [confirmGroupParsing],
  );

  const handleDecideRelationship = useCallback(
    (group: ComparisonGroup, relationship: MatchRelationship) => {
      decideGroupRelationship(group, relationship);
      setReviewingGroupId(null);
    },
    [decideGroupRelationship],
  );

  const handleSplitGroup = useCallback(
    (group: ComparisonGroup) => {
      splitGroup(group);
      setReviewingGroupId(null);
      showToast(`Separated “${group.label}”`);
    },
    [showToast, splitGroup],
  );

  const handleUndoSplit = useCallback(
    (group: ComparisonGroup) => {
      undoSplitGroup(group);
      setReviewingGroupId(null);
    },
    [undoSplitGroup],
  );

  const handleRemoveOccurrence = useCallback(
    (group: ComparisonGroup, ingredientId: string) => {
      if (group.occurrences.length <= 1) return;
      removeOccurrenceFromGroup(group, ingredientId);
      if (group.occurrences.length <= 2) {
        setReviewingGroupId(null);
      }
      showToast(`Removed from “${group.label}”`);
    },
    [removeOccurrenceFromGroup, showToast],
  );

  const handleMergeGroups = useCallback(
    (
      sourceGroup: ComparisonGroup,
      selectedTargets: readonly ComparisonGroup[],
      keepGroupId: string,
    ) => {
      const result = mergeGroupsTogether(sourceGroup, selectedTargets, keepGroupId);
      if (!result) return;
      setReviewingGroupId(null);
      showToast(`Merged ${result.count} rows into “${result.targetLabel}”`);
    },
    [mergeGroupsTogether, showToast],
  );

  const startInlineRenameHeader = useCallback((group: ComparisonGroup) => {
    cancelHeaderEditRef.current = false;
    draftHeaderLabelRef.current = group.label;
    setEditingHeaderGroupId(group.id);
    setDraftHeaderLabel(group.label);
  }, []);

  const cancelInlineRenameHeader = useCallback(() => {
    cancelHeaderEditRef.current = true;
    setEditingHeaderGroupId(null);
  }, []);

  const changeDraftHeaderLabel = useCallback((value: string) => {
    draftHeaderLabelRef.current = value;
    setDraftHeaderLabel(value);
  }, []);

  const commitInlineRenameHeader = useCallback(
    (group: ComparisonGroup) => {
      if (cancelHeaderEditRef.current) {
        cancelHeaderEditRef.current = false;
        setEditingHeaderGroupId(null);
        return;
      }
      const cleaned = draftHeaderLabelRef.current.trim();
      if (!cleaned) {
        if (groupLabelOverridesRef.current[group.id]) {
          setGroupLabelOverride(group.id, "", true);
          showToast("Restored default header name");
        }
      } else if (cleaned !== group.label) {
        setGroupLabelOverride(group.id, cleaned, true);
        showToast(`Renamed header to “${cleaned}”`);
      }
      setEditingHeaderGroupId(null);
    },
    [setGroupLabelOverride, showToast],
  );

  const saveInlineRenameHeader = useCallback(
    (event: FormEvent<HTMLFormElement>, group: ComparisonGroup) => {
      event.preventDefault();
      commitInlineRenameHeader(group);
    },
    [commitInlineRenameHeader],
  );

  const handleDragStartGroup = useCallback((groupId: string) => {
    draggingGroupIdRef.current = groupId;
    setDraggingGroupId(groupId);
  }, []);

  const handleDragEndGroup = useCallback(() => {
    draggingGroupIdRef.current = null;
    setDraggingGroupId(null);
    setDragOverGroupId(null);
  }, []);

  const handleDragOverRow = useCallback((groupId: string) => {
    setDragOverGroupId((current) => (current === groupId ? current : groupId));
  }, []);

  const handleDragLeaveRow = useCallback((groupId: string) => {
    setDragOverGroupId((current) => (current === groupId ? null : current));
  }, []);

  const handleDropRow = useCallback(
    (sourceId: string, targetGroupId: string) => {
      draggingGroupIdRef.current = null;
      setDraggingGroupId(null);
      setDragOverGroupId(null);
      if (!sourceId || sourceId === targetGroupId) return;
      const sourceGroup = groupsRef.current.find(
        (candidate) => candidate.id === sourceId,
      );
      const targetGroup = groupsRef.current.find(
        (candidate) => candidate.id === targetGroupId,
      );
      if (sourceGroup && targetGroup) {
        handleMergeGroups(sourceGroup, [targetGroup], targetGroupId);
      }
    },
    [handleMergeGroups],
  );

  function handleStartBlankStudy() {
    startBlankStudy();
    setEditingStudyTitle(false);
    setEditingHeaderGroupId(null);
    setActiveFilter("all");
    setReviewingGroupId(null);
  }

  function handleResetToDemoStudy() {
    resetToDemoStudy();
    setEditingStudyTitle(false);
    setEditingHeaderGroupId(null);
    setActiveFilter("all");
    setReviewingGroupId(null);
  }

  function renderReviewPanel(group: ComparisonGroup) {
    return (
      <IngredientReviewPanel
        key={group.id}
        group={group}
        allGroups={groups}
        recipes={recipes}
        hasCustomGroupLabel={Boolean(groupLabelOverrides[group.id])}
        onClose={() => setReviewingGroupId(null)}
        onPushUndoSnapshot={pushUndoSnapshot}
        onConfirmParsing={handleConfirmParsing}
        onSetGroupLabel={setGroupLabelOverride}
        onRemoveOccurrence={handleRemoveOccurrence}
        onUpdateDistinction={updateIngredientDistinction}
        onAddDistinction={addIngredientDistinction}
        onRemoveDistinction={removeIngredientDistinction}
        onMergeGroups={handleMergeGroups}
        onUndoSplit={handleUndoSplit}
        onSplitGroup={handleSplitGroup}
        onDecideRelationship={handleDecideRelationship}
      />
    );
  }

  const expandedQuoteIdSet = useMemo(
    () => (expandedQuoteIds.length ? new Set(expandedQuoteIds) : null),
    [expandedQuoteIds],
  );
  const draggingSourceLabel = draggingGroupId
    ? groups.find((candidate) => candidate.id === draggingGroupId)?.label ?? null
    : null;

  function renderGroupRow(group: ComparisonGroup) {
    const isReviewing = reviewingGroupId === group.id;
    const hasVariationDetails =
      group.relationship === "variant" &&
      group.distinctionSummaries.some((summary) => summary.options.length);
    const showGroupVariations =
      hasVariationDetails &&
      (showVariationDetails || expandedVariationGroupIds.includes(group.id));
    const isEditingHeader = editingHeaderGroupId === group.id;
    const isDraggingThis = draggingGroupId === group.id;
    const isDropTarget =
      dragOverGroupId === group.id &&
      draggingGroupId !== null &&
      draggingGroupId !== group.id;
    const expandedRowQuoteIdsKey = expandedQuoteIdSet
      ? group.occurrences
          .map((item) => item.ingredient.id)
          .filter((id) => expandedQuoteIdSet.has(id))
          .join("\0")
      : "";

    return (
      <IngredientMatrixRow
        key={group.id}
        group={group}
        displayedRecipes={displayedRecipes}
        effectiveBaselineId={effectiveBaselineId}
        showOriginalNames={showOriginalNames}
        showOriginalQuotes={showOriginalQuotes}
        showGroupVariations={showGroupVariations}
        hasVariationDetails={hasVariationDetails}
        expandedRowQuoteIdsKey={expandedRowQuoteIdsKey}
        isReviewing={isReviewing}
        isEditingHeader={isEditingHeader}
        draftHeaderLabel={isEditingHeader ? draftHeaderLabel : ""}
        isDraggingThis={isDraggingThis}
        isDropTarget={isDropTarget}
        draggingSourceLabel={isDropTarget ? draggingSourceLabel : null}
        draggingGroupIdRef={draggingGroupIdRef}
        reviewPanel={isReviewing ? renderReviewPanel(group) : null}
        onDragStartGroup={handleDragStartGroup}
        onDragEndGroup={handleDragEndGroup}
        onDragOverRow={handleDragOverRow}
        onDragLeaveRow={handleDragLeaveRow}
        onDropRow={handleDropRow}
        onStartRenameHeader={startInlineRenameHeader}
        onChangeDraftHeaderLabel={changeDraftHeaderLabel}
        onCommitRenameHeader={commitInlineRenameHeader}
        onCancelRenameHeader={cancelInlineRenameHeader}
        onSaveRenameHeader={saveInlineRenameHeader}
        onToggleVariations={toggleRowVariations}
        onToggleReviewPanel={toggleReviewPanel}
        onToggleQuoteExpanded={toggleQuoteExpanded}
      />
    );
  }

  return (
    <main
      className="app-shell"
      style={{ "--workspace-max-width": workspaceMaxWidth } as React.CSSProperties}
    >
      <header className="topbar" id="top">
        <a className="brand" href="#top" aria-label="Mise home">
          <span className="brand-symbol" aria-hidden="true">m</span>
          <span>mise</span>
        </a>
        <div className="topbar-actions">
          <span className="save-state" aria-live="polite">
            <span aria-hidden="true" /> Device-local
          </span>
          <ThemeToggle />
          <button
            className="text-button undo-button"
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            title="Undo last change (Ctrl+Z)"
          >
            ↶ Undo
          </button>
          <button
            className="text-button"
            type="button"
            onClick={handleStartBlankStudy}
          >
            Start blank study
          </button>
          <button
            className="text-button"
            type="button"
            onClick={handleResetToDemoStudy}
          >
            {includeSampleRecipes ? "Reset study" : "Load cookie demo"}
          </button>
          <button className="primary-button" type="button" onClick={openAddRecipe}>
            <span aria-hidden="true">＋</span> Add recipe
          </button>
        </div>
      </header>

      <section className="study-heading">
        {editingStudyTitle ? (
          <form className="study-title-form" onSubmit={saveStudyTitle}>
            <input
              aria-label="Study title"
              value={draftStudyTitle}
              onChange={(event) => setDraftStudyTitle(event.target.value)}
              onBlur={commitStudyTitle}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  cancelStudyTitleEditRef.current = true;
                  setEditingStudyTitle(false);
                }
              }}
              autoFocus
              maxLength={80}
            />
          </form>
        ) : (
          <div className="study-title-row">
            <h1>
              <button
                className="study-title-trigger"
                type="button"
                onClick={startRenamingStudy}
                title="Click to rename study"
              >
                {studyTitle}
              </button>
            </h1>
          </div>
        )}
        {!hasEnoughRecipes ? (
          <p className="study-meta">
            Add or select at least two recipes to compare ingredients.
          </p>
        ) : null}
      </section>

      <div className="workspace workspace--full">
        {recipes.length > 0 ? (
          <section className="workbench-recipe-strip" aria-label="Recipes in study">
            <div className="workbench-recipe-chips">
              {recipes.map((recipe) => {
                const selected = selectedRecipeIds.includes(recipe.id);
                const isCustom = recipe.id.startsWith("custom-");
                const siteName = extractRecipeSiteName(recipe);
                return (
                  <div
                    className={`workbench-chip ${selected ? "is-selected" : ""}`}
                    style={{ "--recipe-accent": recipe.accent } as React.CSSProperties}
                    key={recipe.id}
                    onMouseEnter={() => {
                      if (selected) setColumnHighlight(recipe.id);
                    }}
                    onMouseLeave={() => {
                      if (hoveredRecipeIdRef.current === recipe.id) {
                        setColumnHighlight(null);
                      }
                    }}
                  >
                    <button
                      className="workbench-chip-toggle"
                      type="button"
                      onClick={() => toggleRecipe(recipe.id, recipes.length)}
                      aria-pressed={selected}
                      aria-label={`${selected ? "Remove" : "Add"} ${recipe.title} ${selected ? "from" : "to"} comparison`}
                    >
                      <span className="workbench-chip-check" aria-hidden="true">
                        {selected ? <CheckMarkIcon /> : null}
                      </span>
                      <span className="workbench-chip-copy">
                        <span>{recipe.title}</span>
                        {siteName ? (
                          <small className="recipe-site-tag">({siteName})</small>
                        ) : null}
                      </span>
                    </button>
                    {isCustom ? (
                      <span className="workbench-chip-actions">
                        <button
                          type="button"
                          onClick={() => openEditRecipe(recipe)}
                          aria-label={`Edit ${recipe.title}`}
                          title="Edit recipe"
                        >
                          Edit
                        </button>
                        <button
                          className="workbench-chip-delete"
                          type="button"
                          onClick={() => handleRemoveCustomRecipe(recipe.id)}
                          aria-label={`Delete ${recipe.title}`}
                          title="Delete recipe"
                        >
                          <CloseMarkIcon size={10} />
                        </button>
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        <section
          className="comparison-card"
          ref={comparisonCardRef}
          aria-label="Ingredient comparison"
        >
          <ComparisonToolbar
            activeFilter={activeFilter}
            counts={counts}
            searchQuery={searchQuery}
            searchInputRef={searchInputRef}
            effectiveReviewOnly={effectiveReviewOnly}
            differencesOnly={differencesOnly}
            groupByRole={groupByRole}
            showOriginalNames={showOriginalNames}
            showOriginalQuotes={showOriginalQuotes}
            showVariationDetails={showVariationDetails}
            hasEnoughRecipes={hasEnoughRecipes}
            selectedRecipeCount={selectedRecipes.length}
            bucketFilter={bucketFilter}
            onSelectFilter={setActiveFilter}
            onChangeSearchQuery={setSearchQuery}
            onToggleReviewOnly={() => setReviewOnly((current) => !current)}
            onToggleDifferencesOnly={() =>
              setDifferencesOnly((current) => !current)
            }
            onToggleGroupByRole={() => setGroupByRole((current) => !current)}
            onToggleShowOriginalNames={() =>
              setShowOriginalNames((current) => !current)
            }
            onToggleShowOriginalQuotes={() =>
              setShowOriginalQuotes((current) => !current)
            }
            onToggleShowVariationDetails={() =>
              setShowVariationDetails((current) => !current)
            }
            onClearBucketFilter={() => setBucketFilter(null)}
          />

          {hasEnoughRecipes ? (
            activeFilter === "composition" ? (
              <CompositionView
                recipes={selectedRecipes}
                weightOverrides={weightOverrides}
                ingredientGroupOverrides={ingredientGroupOverrides}
                baselineRecipeId={effectiveBaselineId}
                onSetWeightOverride={setWeightOverride}
              />
            ) : activeFilter === "unique" ? (
              <UniqueIngredientsView
                scrollRef={matrixScrollRef}
                isMatrixWide={isMatrixWide}
                selectedRecipes={selectedRecipes}
                visibleGroups={visibleGroups}
                showOriginalQuotes={showOriginalQuotes}
                expandedQuoteIds={expandedQuoteIds}
                reviewingGroupId={reviewingGroupId}
                renderReviewPanel={renderReviewPanel}
                onToggleQuoteExpanded={toggleQuoteExpanded}
                onToggleReviewPanel={toggleReviewPanel}
              />
            ) : (
              <div
                ref={matrixScrollRef}
                className={`matrix-scroll ${isMatrixWide ? "is-wide-scroll" : ""}`}
              >
                <div
                  className={`ingredient-matrix ${selectedRecipes.length > SOFT_SWEET_SPOT_RECIPES ? "ingredient-matrix--wide" : ""}`}
                  style={
                    {
                      "--recipe-columns": selectedRecipes.length,
                    } as React.CSSProperties
                  }
                >
                  <div className="matrix-header matrix-header--ingredient">
                    Ingredient
                  </div>
                  {displayedRecipes.map((recipe, recipeIndex) => {
                    const externalUrl = safeExternalUrl(recipe.sourceUrl);
                    const isBaselineCol = Boolean(
                      effectiveBaselineId && recipe.id === effectiveBaselineId,
                    );
                    const composition = recipeCompositionsById.get(recipe.id);
                    const isDraggingCol = draggingRecipeId === recipe.id;
                    const isColDropTarget =
                      dragOverRecipeId === recipe.id &&
                      draggingRecipeId !== null &&
                      draggingRecipeId !== recipe.id;

                    return (
                      <div
                        className={`matrix-header matrix-header--recipe ${isBaselineCol ? "matrix-header--baseline" : ""} ${isDraggingCol ? "is-dragging" : ""} ${isColDropTarget ? "is-col-drop-target" : ""}`}
                        data-recipe-id={recipe.id}
                        style={{ borderTopColor: recipe.accent }}
                        key={recipe.id}
                        draggable={!isBaselineCol}
                        onDragStart={(event) => {
                          if (isBaselineCol) return;
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/recipe-id", recipe.id);
                          setDraggingRecipeId(recipe.id);
                        }}
                        onDragEnd={() => {
                          setDraggingRecipeId(null);
                          setDragOverRecipeId(null);
                        }}
                        onDragOver={(event) => {
                          if (
                            !draggingRecipeId ||
                            draggingRecipeId === recipe.id ||
                            isBaselineCol
                          ) {
                            return;
                          }
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                          if (dragOverRecipeId !== recipe.id) {
                            setDragOverRecipeId(recipe.id);
                          }
                        }}
                        onDragLeave={(event) => {
                          if (
                            event.currentTarget.contains(
                              event.relatedTarget as Node | null,
                            )
                          ) {
                            return;
                          }
                          if (dragOverRecipeId === recipe.id) {
                            setDragOverRecipeId(null);
                          }
                        }}
                        onDrop={(event) => {
                          event.preventDefault();
                          const sourceId =
                            draggingRecipeId ||
                            event.dataTransfer.getData("text/recipe-id");
                          setDraggingRecipeId(null);
                          setDragOverRecipeId(null);
                          if (sourceId && sourceId !== recipe.id && !isBaselineCol) {
                            handleReorderRecipeColumn(sourceId, recipe.id);
                          }
                        }}
                      >
                        <div className="matrix-header-title-row">
                          <span className="matrix-header-title" title={recipe.title}>
                            {recipe.title}
                          </span>
                          {isBaselineCol ? (
                            <button
                              className="baseline-pill baseline-pill--button"
                              type="button"
                              onClick={(event) => {
                                event.currentTarget.blur();
                                setBaselineRecipeId(null);
                              }}
                              aria-label={`Unpin ${recipe.title} as baseline`}
                              title="Pinned as baseline — click to unpin"
                            >
                              <span aria-hidden="true">📌</span>
                            </button>
                          ) : (
                            <button
                              className="pin-baseline-button"
                              type="button"
                              onClick={(event) => {
                                event.currentTarget.blur();
                                setBaselineRecipeId(recipe.id);
                              }}
                              aria-label={`Pin ${recipe.title} as baseline`}
                              title="Pin as baseline"
                            >
                              <span aria-hidden="true">📌</span>
                            </button>
                          )}
                        </div>
                        <small className="matrix-header-meta">
                          {externalUrl ? (
                            <a
                              className="recipe-source-link"
                              href={externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {recipe.sourceLabel} ↗
                            </a>
                          ) : (
                            recipe.sourceLabel
                          )}
                          {recipe.servings ? ` · ${recipe.servings}` : ""}
                        </small>
                        {composition ? (
                          <FormulaFingerprint
                            composition={composition}
                            activeBucket={bucketFilter}
                            popoverAlign={
                              recipeIndex === 0
                                ? "start"
                                : recipeIndex === displayedRecipes.length - 1
                                  ? "end"
                                  : "center"
                            }
                            scopeLabel={
                              activeFilter === "common" ? "of shared" : "of recipe"
                            }
                            onSelectBucket={setBucketFilter}
                          />
                        ) : null}
                      </div>
                    );
                  })}

                  {!visibleGroups.length ? (
                    <div className="empty-filter-state">
                      <p>
                        {filterTerms.length
                          ? `No ingredients match “${searchQuery.trim()}”.`
                          : "No ingredients match the current filters."}
                      </p>
                      {hasActiveSubFilters ? (
                        <button
                          className="text-button"
                          type="button"
                          onClick={() => {
                            setSearchQuery("");
                            setDifferencesOnly(false);
                            setReviewOnly(false);
                            setBucketFilter(null);
                          }}
                        >
                          Clear filters
                        </button>
                      ) : null}
                    </div>
                  ) : !groupByRole ? (
                    visibleGroups.map(renderGroupRow)
                  ) : (
                    INGREDIENT_ROLE_ORDER.map((role) => {
                      const sectionGroups = visibleGroups.filter(
                        (group) => group.role === role,
                      );
                      if (!sectionGroups.length) return null;
                      return (
                        <Fragment key={role}>
                          <div className="role-section-header" role="row">
                            <span>{INGREDIENT_ROLE_LABELS[role]}</span>
                          </div>
                          {sectionGroups.map(renderGroupRow)}
                        </Fragment>
                      );
                    })
                  )}
                </div>
              </div>
            )
          ) : (
            <div className="empty-comparison">
              <h3>Add at least two recipes to compare</h3>
              <p>
                Paste a public recipe URL to import ingredients right away, or enter them manually.
              </p>
              <form
                className="empty-quick-url"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!emptyQuickUrl.trim()) {
                    openAddRecipe();
                    return;
                  }
                  const url = emptyQuickUrl.trim();
                  setEmptyQuickUrl("");
                  openAddRecipeWithUrl(url);
                }}
              >
                <input
                  type="url"
                  value={emptyQuickUrl}
                  onChange={(event) => setEmptyQuickUrl(event.target.value)}
                  placeholder="https://example.com/recipe"
                  aria-label="Quick import recipe URL"
                />
                <button className="primary-button" type="submit">
                  Import URL
                </button>
              </form>
              <div className="empty-comparison-actions">
                <button className="text-button" type="button" onClick={openAddRecipe}>
                  <span aria-hidden="true">＋</span> Add recipe
                </button>
                {!includeSampleRecipes ? (
                  <button
                    className="text-button"
                    type="button"
                    onClick={handleResetToDemoStudy}
                  >
                    Load cookie demo
                  </button>
                ) : null}
              </div>
            </div>
          )}

          <footer className="comparison-footer">
            <p>
              {activeFilter === "composition"
                ? "Composition uses exact recipe weights first, then explicit staple density estimates. Click Inspect weights to audit or override grams."
                : "Presence only — click any ingredient to inspect exact website wording and quantities, or click an ingredient header to rename it."}
            </p>
          </footer>
        </section>
      </div>

      {modalSession ? (
        <RecipeEditorModal
          key={modalSession.id}
          editingRecipe={
            modalSession.editingRecipeId
              ? customRecipes.find(
                  (candidate) => candidate.id === modalSession.editingRecipeId,
                )
              : undefined
          }
          initialUrl={modalSession.initialUrl}
          customRecipeCount={customRecipes.length}
          onClose={closeAddRecipe}
          onSave={handleSaveModalRecipe}
        />
      ) : null}
      {toast ? (
        <div className="action-toast" role="status" aria-live="polite" key={toast.id}>
          <span>{toast.message}</span>
          {toast.canUndo && canUndo ? (
            <button type="button" onClick={handleUndo}>
              Undo
            </button>
          ) : null}
          <button
            className="action-toast-dismiss"
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
          >
            <CloseMarkIcon size={11} />
          </button>
        </div>
      ) : null}
    </main>
  );
}
