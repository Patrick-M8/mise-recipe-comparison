"use client";

import { type RefObject, useEffect, useRef, useState } from "react";
import {
  COMPOSITION_BUCKET_META,
  type CompositionBucket,
} from "@/domain/composition";
import type { ComparisonKind } from "@/domain/recipe";
import { CheckMarkIcon, CloseMarkIcon } from "./comparison-shared";

export type ComparisonFilter = "all" | ComparisonKind | "composition";

export const SOFT_SWEET_SPOT_RECIPES = 6;
export const SOFT_WIDE_WARNING_RECIPES = 12;

const FILTER_COPY: Record<ComparisonFilter, string> = {
  all: "All",
  common: "Every recipe",
  shared: "Shared",
  unique: "Unique",
  composition: "Composition %",
};

type ComparisonCounts = {
  all: number;
  common: number;
  shared: number;
  unique: number;
  suggested: number;
};

type ComparisonToolbarProps = {
  activeFilter: ComparisonFilter;
  counts: ComparisonCounts;
  searchQuery: string;
  searchInputRef: RefObject<HTMLInputElement | null>;
  effectiveReviewOnly: boolean;
  differencesOnly: boolean;
  groupByRole: boolean;
  showOriginalNames: boolean;
  showOriginalQuotes: boolean;
  showVariationDetails: boolean;
  hasEnoughRecipes: boolean;
  selectedRecipeCount: number;
  bucketFilter: CompositionBucket | null;
  onSelectFilter: (filter: ComparisonFilter) => void;
  onChangeSearchQuery: (query: string) => void;
  onToggleReviewOnly: () => void;
  onToggleDifferencesOnly: () => void;
  onToggleGroupByRole: () => void;
  onToggleShowOriginalNames: () => void;
  onToggleShowOriginalQuotes: () => void;
  onToggleShowVariationDetails: () => void;
  onClearBucketFilter: () => void;
};

export function ComparisonToolbar({
  activeFilter,
  counts,
  searchQuery,
  searchInputRef,
  effectiveReviewOnly,
  differencesOnly,
  groupByRole,
  showOriginalNames,
  showOriginalQuotes,
  showVariationDetails,
  hasEnoughRecipes,
  selectedRecipeCount,
  bucketFilter,
  onSelectFilter,
  onChangeSearchQuery,
  onToggleReviewOnly,
  onToggleDifferencesOnly,
  onToggleGroupByRole,
  onToggleShowOriginalNames,
  onToggleShowOriginalQuotes,
  onToggleShowVariationDetails,
  onClearBucketFilter,
}: ComparisonToolbarProps) {
  const [showViewMenu, setShowViewMenu] = useState(false);
  const viewMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showViewMenu) return;
    const onPointerDown = (event: MouseEvent) => {
      if (
        viewMenuRef.current &&
        !viewMenuRef.current.contains(event.target as Node)
      ) {
        setShowViewMenu(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowViewMenu(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showViewMenu]);

  return (
    <>
      <div className="filter-bar">
        <div className="filter-tabs" role="group" aria-label="Filter ingredient groups">
          {(Object.keys(FILTER_COPY) as ComparisonFilter[]).map((filter) => (
            <button
              className={activeFilter === filter ? "is-active" : ""}
              type="button"
              key={filter}
              onClick={() => onSelectFilter(filter)}
              aria-pressed={activeFilter === filter}
            >
              {FILTER_COPY[filter]}
              {filter !== "composition" ? (
                <span className="tab-count">{counts[filter]}</span>
              ) : null}
            </button>
          ))}
        </div>
        {activeFilter !== "composition" ? (
          <div className="filter-controls">
            <div className="search-filter-box">
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(event) => onChangeSearchQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    onChangeSearchQuery("");
                    searchInputRef.current?.blur();
                  }
                }}
                placeholder="Filter (e.g. flour, butter)…"
                aria-label="Filter ingredients"
              />
              {searchQuery ? (
                <button
                  className="search-filter-clear"
                  type="button"
                  aria-label="Clear ingredient filter"
                  onClick={() => onChangeSearchQuery("")}
                >
                  <CloseMarkIcon size={10} />
                </button>
              ) : null}
            </div>
            {counts.suggested > 0 ? (
              <button
                className={`view-toggle view-toggle--review ${effectiveReviewOnly ? "is-on" : ""}`}
                type="button"
                onClick={onToggleReviewOnly}
                aria-pressed={effectiveReviewOnly}
              >
                Needs review ({counts.suggested})
              </button>
            ) : null}
            {activeFilter !== "unique" ? (
              <button
                className={`view-toggle ${differencesOnly ? "is-on" : ""}`}
                type="button"
                onClick={onToggleDifferencesOnly}
                aria-pressed={differencesOnly}
                title="Hide identical staples shared unchanged by every recipe"
              >
                Differences only
              </button>
            ) : null}
            <div className="view-menu-wrap" ref={viewMenuRef}>
              <button
                className={`view-toggle ${showViewMenu ? "is-customized" : ""}`}
                type="button"
                aria-haspopup="menu"
                aria-expanded={showViewMenu}
                onClick={() => setShowViewMenu((current) => !current)}
              >
                View ▾
              </button>
              {showViewMenu ? (
                <div className="view-menu-popover" role="menu" aria-label="Display options">
                  {activeFilter !== "unique" ? (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={groupByRole}
                      className={`view-menu-item ${groupByRole ? "is-checked" : ""}`}
                      onClick={onToggleGroupByRole}
                    >
                      <span className="view-menu-check" aria-hidden="true">
                        {groupByRole ? <CheckMarkIcon /> : null}
                      </span>
                      <span>Group by role</span>
                    </button>
                  ) : null}
                  {activeFilter !== "unique" ? (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={showOriginalNames}
                      className={`view-menu-item ${showOriginalNames ? "is-checked" : ""}`}
                      title="Show each recipe's own wording on confirmed same-ingredient rows instead of the unified row name"
                      onClick={onToggleShowOriginalNames}
                    >
                      <span className="view-menu-check" aria-hidden="true">
                        {showOriginalNames ? <CheckMarkIcon /> : null}
                      </span>
                      <span>Original names</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={showOriginalQuotes}
                    className={`view-menu-item ${showOriginalQuotes ? "is-checked" : ""}`}
                    onClick={onToggleShowOriginalQuotes}
                  >
                    <span className="view-menu-check" aria-hidden="true">
                      {showOriginalQuotes ? <CheckMarkIcon /> : null}
                    </span>
                    <span>Original quotes</span>
                  </button>
                  {activeFilter !== "unique" ? (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={showVariationDetails}
                      className={`view-menu-item ${showVariationDetails ? "is-checked" : ""}`}
                      onClick={onToggleShowVariationDetails}
                    >
                      <span className="view-menu-check" aria-hidden="true">
                        {showVariationDetails ? <CheckMarkIcon /> : null}
                      </span>
                      <span>Variation details</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {hasEnoughRecipes &&
      activeFilter !== "composition" &&
      (Boolean(bucketFilter) || selectedRecipeCount > SOFT_SWEET_SPOT_RECIPES) ? (
        <div
          className="active-context-strip"
          role="region"
          aria-label="Active comparison lenses"
        >
          {bucketFilter ? (
            <div className="context-pill-group">
              <span className="context-bucket-tag">
                <i
                  style={{
                    backgroundColor: COMPOSITION_BUCKET_META[bucketFilter].color,
                  }}
                  aria-hidden="true"
                />
                Filtered by {COMPOSITION_BUCKET_META[bucketFilter].label}
              </span>
              <button
                className="context-clear-btn"
                type="button"
                onClick={onClearBucketFilter}
              >
                Show all rows
              </button>
            </div>
          ) : null}
          {selectedRecipeCount > SOFT_SWEET_SPOT_RECIPES ? (
            <div className="context-pill-group sweet-spot-hint" role="status">
              <span>
                {selectedRecipeCount >= SOFT_WIDE_WARNING_RECIPES
                  ? `Comparing ${selectedRecipeCount} recipes — matrix gets wide past 12; toggle chips above to focus on 4–6, or compare all vertically.`
                  : `Comparing ${selectedRecipeCount} recipes — scroll sideways, 📌 pin a baseline, or toggle chips above to focus on 4–6.`}
              </span>
              <button
                className="context-clear-btn"
                type="button"
                onClick={() => onSelectFilter("composition")}
              >
                Compare in Composition %
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
