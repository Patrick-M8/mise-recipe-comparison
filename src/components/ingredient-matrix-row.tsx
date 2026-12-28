"use client";

import { type FormEvent, memo, type ReactNode, type RefObject, useMemo } from "react";
import { computeBaselineCellDiff } from "@/domain/baseline-diff";
import {
  formatDisplayIngredient,
  formatOccurrenceParts,
} from "@/domain/ingredient-normalization";
import type { ComparisonGroup, IngredientOccurrence, Recipe } from "@/domain/recipe";

export type IngredientMatrixRowProps = {
  group: ComparisonGroup;
  displayedRecipes: readonly Recipe[];
  effectiveBaselineId: string | null;
  showOriginalNames: boolean;
  showOriginalQuotes: boolean;
  showGroupVariations: boolean;
  hasVariationDetails: boolean;
  expandedRowQuoteIdsKey: string;
  isReviewing: boolean;
  isEditingHeader: boolean;
  draftHeaderLabel: string;
  isDraggingThis: boolean;
  isDropTarget: boolean;
  draggingSourceLabel: string | null;
  draggingGroupIdRef: RefObject<string | null>;
  reviewPanel: ReactNode;
  onDragStartGroup: (groupId: string) => void;
  onDragEndGroup: () => void;
  onDragOverRow: (groupId: string) => void;
  onDragLeaveRow: (groupId: string) => void;
  onDropRow: (sourceGroupId: string, targetGroupId: string) => void;
  onStartRenameHeader: (group: ComparisonGroup) => void;
  onChangeDraftHeaderLabel: (value: string) => void;
  onCommitRenameHeader: (group: ComparisonGroup) => void;
  onCancelRenameHeader: () => void;
  onSaveRenameHeader: (event: FormEvent<HTMLFormElement>, group: ComparisonGroup) => void;
  onToggleVariations: (groupId: string) => void;
  onToggleReviewPanel: (group: ComparisonGroup) => void;
  onToggleQuoteExpanded: (ingredientId: string) => void;
};

export const IngredientMatrixRow = memo(function IngredientMatrixRow({
  group,
  displayedRecipes,
  effectiveBaselineId,
  showOriginalNames,
  showOriginalQuotes,
  showGroupVariations,
  hasVariationDetails,
  expandedRowQuoteIdsKey,
  isReviewing,
  isEditingHeader,
  draftHeaderLabel,
  isDraggingThis,
  isDropTarget,
  draggingSourceLabel,
  draggingGroupIdRef,
  reviewPanel,
  onDragStartGroup,
  onDragEndGroup,
  onDragOverRow,
  onDragLeaveRow,
  onDropRow,
  onStartRenameHeader,
  onChangeDraftHeaderLabel,
  onCommitRenameHeader,
  onCancelRenameHeader,
  onSaveRenameHeader,
  onToggleVariations,
  onToggleReviewPanel,
  onToggleQuoteExpanded,
}: IngredientMatrixRowProps) {
  const occurrencesByRecipeId = useMemo(() => {
    const byRecipe = new Map<string, IngredientOccurrence[]>();
    for (const occurrence of group.occurrences) {
      const list = byRecipe.get(occurrence.recipeId);
      if (list) {
        list.push(occurrence);
      } else {
        byRecipe.set(occurrence.recipeId, [occurrence]);
      }
    }
    return byRecipe;
  }, [group.occurrences]);

  const expandedQuoteSet = useMemo(
    () => (expandedRowQuoteIdsKey ? new Set(expandedRowQuoteIdsKey.split("\0")) : null),
    [expandedRowQuoteIdsKey],
  );

  const canReviewRelationship =
    group.occurrences.length > 1 &&
    (group.reviewReasons.includes("match") ||
      Boolean(group.relationshipDecision) ||
      group.relationship === "variant" ||
      group.isManuallyMerged);

  const rowActionLabel =
    group.confidence === "suggested"
      ? group.reviewReasons.includes("parse")
        ? canReviewRelationship
          ? "Review parse + match"
          : "Review parse"
        : "Review match"
      : group.wasSplit
        ? "Rejoin / merge"
        : "Edit";

  return (
    <div
      className={`ingredient-row ingredient-row--${group.kind} ${group.confidence === "suggested" ? "needs-review" : ""} ${showGroupVariations ? "has-variations" : ""} ${isDraggingThis ? "is-dragging" : ""} ${isDropTarget ? "is-drop-target" : ""}`}
      onDragOver={(event) => {
        if (!draggingGroupIdRef.current || draggingGroupIdRef.current === group.id) {
          return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        onDragOverRow(group.id);
      }}
      onDragLeave={(event) => {
        if (
          !draggingGroupIdRef.current ||
          event.currentTarget.contains(event.relatedTarget as Node | null)
        ) {
          return;
        }
        onDragLeaveRow(group.id);
      }}
      onDrop={(event) => {
        const sourceId =
          draggingGroupIdRef.current || event.dataTransfer.getData("text/group-id");
        if (!sourceId || sourceId === group.id) return;
        event.preventDefault();
        onDropRow(sourceId, group.id);
      }}
    >
      {isDropTarget && draggingSourceLabel ? (
        <div className="drop-merge-ghost" role="status">
          Drop to merge <strong>“{draggingSourceLabel}”</strong> into{" "}
          <strong>“{group.label}”</strong>
        </div>
      ) : null}

      <div className={`ingredient-name ${isEditingHeader ? "is-editing-header" : ""}`}>
        {isEditingHeader ? (
          <form
            className="inline-header-form"
            onSubmit={(event) => onSaveRenameHeader(event, group)}
          >
            <input
              aria-label={`Rename header ${group.id}`}
              value={draftHeaderLabel}
              onChange={(event) => onChangeDraftHeaderLabel(event.target.value)}
              onBlur={() => onCommitRenameHeader(group)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  onCancelRenameHeader();
                }
              }}
              placeholder="Default name (Enter to save, Esc to cancel)"
              title="Press Enter or click outside to save, Esc to cancel"
              maxLength={80}
              autoFocus
            />
          </form>
        ) : (
          <>
            <span
              className="drag-grip"
              draggable
              aria-label={`Drag ${group.label} onto another row to merge`}
              title="Drag onto another row to merge"
              onDragStart={(event) => {
                event.stopPropagation();
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/group-id", group.id);
                onDragStartGroup(group.id);
              }}
              onDragEnd={onDragEndGroup}
            >
              ⋮⋮
            </span>
            <div className="ingredient-name-content">
              <div className="ingredient-title-wrap">
                <button
                  className="ingredient-title-trigger"
                  type="button"
                  aria-label={`Rename ${group.label}`}
                  title="Click to rename ingredient header"
                  onClick={() => onStartRenameHeader(group)}
                >
                  <strong>{group.label}</strong>
                </button>
                {hasVariationDetails ? (
                  <button
                    className={`detail-disclosure-arrow ${showGroupVariations ? "is-open" : ""}`}
                    type="button"
                    onClick={() => onToggleVariations(group.id)}
                    aria-expanded={showGroupVariations}
                    aria-label={
                      showGroupVariations
                        ? `Hide details for ${group.label}`
                        : `Show details for ${group.label}`
                    }
                    title={
                      showGroupVariations
                        ? "Hide ingredient details"
                        : "Show ingredient details"
                    }
                  >
                    <span aria-hidden="true">{showGroupVariations ? "▴" : "▾"}</span>
                  </button>
                ) : null}
              </div>
              <button
                className={
                  group.confidence === "suggested"
                    ? "row-action"
                    : "row-action row-action--quiet"
                }
                type="button"
                onClick={() => onToggleReviewPanel(group)}
                aria-expanded={isReviewing}
              >
                {rowActionLabel}
              </button>
            </div>
          </>
        )}
      </div>

      {displayedRecipes.map((recipe) => {
        const occurrences = occurrencesByRecipeId.get(recipe.id) ?? [];
        const isBaselineCol = Boolean(
          effectiveBaselineId && recipe.id === effectiveBaselineId,
        );
        const cellDiff = effectiveBaselineId
          ? computeBaselineCellDiff(group, effectiveBaselineId, recipe.id)
          : null;

        return (
          <div
            className={`presence-cell ${isBaselineCol ? "presence-cell--baseline" : ""} ${cellDiff ? `presence-cell--diff-${cellDiff.kind}` : ""}`}
            data-recipe-id={recipe.id}
            key={recipe.id}
          >
            {cellDiff && !isBaselineCol ? (
              cellDiff.kind === "omitted" ? (
                <span className="diff-omitted">
                  <span className="diff-symbol diff-symbol--omitted" aria-hidden="true">
                    <svg viewBox="0 0 12 12" width="11" height="11" focusable="false">
                      <path
                        d="M2.5 6h7"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                  <span>Omitted</span>
                </span>
              ) : cellDiff.kind === "absent" ? (
                <span className="not-present" aria-label="Not present">
                  —
                </span>
              ) : (
                <span className="presence-copy">
                  {occurrences.map((item, occIndex) => {
                    const displayName = formatDisplayIngredient(
                      item.ingredient.ingredientName || item.ingredient.original,
                    );
                    const hasDistinctOriginal =
                      item.ingredient.original.trim().toLowerCase() !==
                      displayName.trim().toLowerCase();
                    const quoteOpen =
                      hasDistinctOriginal &&
                      (showOriginalQuotes ||
                        Boolean(expandedQuoteSet?.has(item.ingredient.id)));
                    const diffLabelNode =
                      cellDiff.kind === "same" ? (
                        <span className="diff-same">Same</span>
                      ) : cellDiff.kind === "added" ? (
                        <span className="diff-added">
                          <span
                            className="diff-symbol diff-symbol--added"
                            aria-hidden="true"
                          >
                            <svg
                              viewBox="0 0 12 12"
                              width="11"
                              height="11"
                              focusable="false"
                            >
                              <path
                                d="M6 2v8M2 6h8"
                                stroke="currentColor"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                              />
                            </svg>
                          </span>
                          <strong>{displayName}</strong>
                        </span>
                      ) : occIndex === 0 &&
                        cellDiff.baselineTerm &&
                        cellDiff.recipeTerm ? (
                        <span className="diff-changed">
                          <span className="diff-from">{cellDiff.baselineTerm}</span>
                          <span className="diff-arrow" aria-hidden="true">
                            →
                          </span>
                          <strong className="diff-to">{cellDiff.recipeTerm}</strong>
                        </span>
                      ) : (
                        <strong className="diff-to">{displayName}</strong>
                      );

                    return (
                      <span className="occurrence-term" key={item.ingredient.id}>
                        {hasDistinctOriginal && !showOriginalQuotes ? (
                          <button
                            className={`source-term source-term-trigger ${quoteOpen ? "is-open" : ""}`}
                            type="button"
                            onClick={() => onToggleQuoteExpanded(item.ingredient.id)}
                            aria-expanded={quoteOpen}
                            aria-label={`Original quote for ${displayName} in ${recipe.title}`}
                            title="Click to inspect exact recipe quote"
                          >
                            {diffLabelNode}
                          </button>
                        ) : (
                          <span className="source-term">{diffLabelNode}</span>
                        )}
                        {quoteOpen ? (
                          <span className="original-quote">
                            “{item.ingredient.original}”
                          </span>
                        ) : null}
                      </span>
                    );
                  })}
                </span>
              )
            ) : occurrences.length ? (
              <span className="presence-copy">
                {occurrences.map((item) => {
                  const shouldUnifyName =
                    !showOriginalNames &&
                    group.relationship === "same" &&
                    group.relationshipConfidence === "confirmed";
                  const sourceDisplayName = formatDisplayIngredient(
                    item.ingredient.ingredientName || item.ingredient.original,
                  );
                  const displayName = shouldUnifyName ? group.label : sourceDisplayName;
                  const parts = shouldUnifyName
                    ? [{ text: group.label, emphasize: false }]
                    : formatOccurrenceParts(group.label, item.ingredient, {
                        isUnique: group.kind === "unique",
                      });
                  const hasEmphasis = parts.some((part) => part.emphasize);
                  const hasDistinctOriginal =
                    item.ingredient.original.trim().toLowerCase() !==
                    displayName.trim().toLowerCase();
                  const quoteOpen =
                    hasDistinctOriginal &&
                    (showOriginalQuotes ||
                      Boolean(expandedQuoteSet?.has(item.ingredient.id)));
                  const renderedParts = parts.map((part, partIndex) =>
                    part.emphasize ? (
                      <strong className="source-term-diff" key={partIndex}>
                        {part.text}
                      </strong>
                    ) : (
                      <span className="source-term-shared" key={partIndex}>
                        {part.text}
                      </span>
                    ),
                  );
                  return (
                    <span className="occurrence-term" key={item.ingredient.id}>
                      {hasDistinctOriginal && !showOriginalQuotes ? (
                        <button
                          className={`source-term source-term-trigger ${hasEmphasis ? "source-term--has-diff" : "source-term--base"} ${quoteOpen ? "is-open" : ""}`}
                          type="button"
                          onClick={() => onToggleQuoteExpanded(item.ingredient.id)}
                          aria-expanded={quoteOpen}
                          aria-label={`Original quote for ${displayName} in ${recipe.title}`}
                          title="Click to inspect exact recipe quote"
                        >
                          {renderedParts}
                        </button>
                      ) : (
                        <span
                          className={`source-term ${hasEmphasis ? "source-term--has-diff" : "source-term--base"}`}
                        >
                          {renderedParts}
                        </span>
                      )}
                      {quoteOpen ? (
                        <span className="original-quote">
                          “{item.ingredient.original}”
                        </span>
                      ) : null}
                      {showGroupVariations && item.ingredient.distinctions.length ? (
                        <span className="distinction-tags">
                          {item.ingredient.distinctions
                            .filter((distinction) => distinction.label.trim())
                            .map((distinction, distinctionIndex) => (
                              <span
                                key={`${distinction.kind}:${distinction.key}:${distinctionIndex}`}
                              >
                                {distinction.label}
                              </span>
                            ))}
                        </span>
                      ) : null}
                    </span>
                  );
                })}
              </span>
            ) : (
              <span className="not-present" aria-label="Not present">
                —
              </span>
            )}
          </div>
        );
      })}

      {isReviewing ? reviewPanel : null}
    </div>
  );
});
