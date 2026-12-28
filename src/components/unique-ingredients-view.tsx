"use client";

import type { ReactNode, RefObject } from "react";
import { formatDisplayIngredient } from "@/domain/ingredient-normalization";
import type { ComparisonGroup, Recipe } from "@/domain/recipe";
import { safeExternalUrl } from "./comparison-shared";

type UniqueIngredientsViewProps = {
  scrollRef: RefObject<HTMLDivElement | null>;
  isMatrixWide: boolean;
  selectedRecipes: readonly Recipe[];
  visibleGroups: readonly ComparisonGroup[];
  showOriginalQuotes: boolean;
  expandedQuoteIds: readonly string[];
  reviewingGroupId: string | null;
  renderReviewPanel: (group: ComparisonGroup) => ReactNode;
  onToggleQuoteExpanded: (ingredientId: string) => void;
  onToggleReviewPanel: (group: ComparisonGroup) => void;
};

export function UniqueIngredientsView({
  scrollRef,
  isMatrixWide,
  selectedRecipes,
  visibleGroups,
  showOriginalQuotes,
  expandedQuoteIds,
  reviewingGroupId,
  renderReviewPanel,
  onToggleQuoteExpanded,
  onToggleReviewPanel,
}: UniqueIngredientsViewProps) {
  return (
    <div
      ref={scrollRef}
      className={`unique-scroll ${isMatrixWide ? "is-wide-scroll" : ""}`}
    >
      <div
        className="unique-grid"
        style={{ "--recipe-columns": selectedRecipes.length } as React.CSSProperties}
      >
        {selectedRecipes.map((recipe) => {
          const externalUrl = safeExternalUrl(recipe.sourceUrl);
          return (
            <div
              className="matrix-header matrix-header--recipe unique-header"
              data-recipe-id={recipe.id}
              style={{ borderTopColor: recipe.accent }}
              key={`unique-header-${recipe.id}`}
            >
              <span className="matrix-header-title" title={recipe.title}>
                {recipe.title}
              </span>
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
            </div>
          );
        })}

        {selectedRecipes.map((recipe) => {
          const uniqueForRecipe = visibleGroups.filter((group) =>
            group.occurrences.some((item) => item.recipeId === recipe.id),
          );
          return (
            <div
              className="unique-column-body"
              data-recipe-id={recipe.id}
              key={`unique-body-${recipe.id}`}
            >
              {uniqueForRecipe.length ? (
                uniqueForRecipe.map((group) => {
                  const isReviewing = reviewingGroupId === group.id;
                  const item = group.occurrences[0];
                  const displayName = formatDisplayIngredient(
                    item.ingredient.ingredientName || group.label,
                  );
                  const hasDistinctOriginal =
                    item.ingredient.original.trim().toLowerCase() !==
                    displayName.trim().toLowerCase();
                  const quoteOpen =
                    hasDistinctOriginal &&
                    (showOriginalQuotes ||
                      expandedQuoteIds.includes(item.ingredient.id));
                  return (
                    <div
                      className={`unique-item ${group.confidence === "suggested" ? "needs-review" : ""}`}
                      key={group.id}
                    >
                      <div className="unique-item-main">
                        <span className="unique-item-copy">
                          {hasDistinctOriginal && !showOriginalQuotes ? (
                            <button
                              className={`unique-item-trigger ${quoteOpen ? "is-open" : ""}`}
                              type="button"
                              onClick={() =>
                                onToggleQuoteExpanded(item.ingredient.id)
                              }
                              aria-expanded={quoteOpen}
                              aria-label={`Original quote for ${displayName} in ${recipe.title}`}
                              title="Click to inspect exact recipe quote"
                            >
                              <span className="unique-item-name">
                                {displayName}
                              </span>
                            </button>
                          ) : (
                            <span className="unique-item-name">
                              {displayName}
                            </span>
                          )}
                          {quoteOpen ? (
                            <span className="original-quote">
                              “{item.ingredient.original}”
                            </span>
                          ) : null}
                        </span>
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
                          {group.confidence === "suggested"
                            ? "Review"
                            : group.wasSplit
                              ? "Rejoin"
                              : "Merge"}
                        </button>
                      </div>
                      {isReviewing ? renderReviewPanel(group) : null}
                    </div>
                  );
                })
              ) : (
                <p className="unique-empty">No unique ingredients</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
