"use client";

import { useState } from "react";
import { formatDisplayIngredient } from "@/domain/ingredient-normalization";
import type {
  ComparisonGroup,
  IngredientDistinction,
  IngredientDistinctionKind,
  MatchRelationship,
  Recipe,
} from "@/domain/recipe";

const DISTINCTION_KIND_COPY: Record<IngredientDistinctionKind, string> = {
  technique: "Technique",
  preparation: "Preparation",
  specification: "Specification",
  variety: "Variety",
  form: "Form",
  other: "Other",
};

export type IngredientReviewPanelProps = {
  group: ComparisonGroup;
  allGroups: readonly ComparisonGroup[];
  recipes: readonly Recipe[];
  hasCustomGroupLabel: boolean;
  onClose: () => void;
  onPushUndoSnapshot: () => void;
  onConfirmParsing: (group: ComparisonGroup) => void;
  onSetGroupLabel: (groupId: string, value: string, recordUndo: boolean) => void;
  onRemoveOccurrence: (group: ComparisonGroup, ingredientId: string) => void;
  onUpdateDistinction: (
    ingredientId: string,
    distinctions: IngredientDistinction[],
    distinctionIndex: number,
    field: "label" | "kind",
    value: string,
  ) => void;
  onAddDistinction: (
    ingredientId: string,
    distinctions: IngredientDistinction[],
  ) => void;
  onRemoveDistinction: (
    ingredientId: string,
    distinctions: IngredientDistinction[],
    distinctionIndex: number,
  ) => void;
  onMergeGroups: (
    sourceGroup: ComparisonGroup,
    selectedTargets: readonly ComparisonGroup[],
    keepGroupId: string,
  ) => void;
  onUndoSplit: (group: ComparisonGroup) => void;
  onSplitGroup: (group: ComparisonGroup) => void;
  onDecideRelationship: (
    group: ComparisonGroup,
    relationship: MatchRelationship,
  ) => void;
};

export function IngredientReviewPanel({
  group,
  allGroups,
  recipes,
  hasCustomGroupLabel,
  onClose,
  onPushUndoSnapshot,
  onConfirmParsing,
  onSetGroupLabel,
  onRemoveOccurrence,
  onUpdateDistinction,
  onAddDistinction,
  onRemoveDistinction,
  onMergeGroups,
  onUndoSplit,
  onSplitGroup,
  onDecideRelationship,
}: IngredientReviewPanelProps) {
  const [selectedMergeIds, setSelectedMergeIds] = useState<string[]>([]);
  const [mergeKeepGroupId, setMergeKeepGroupId] = useState<string>("");
  const [mergeFilter, setMergeFilter] = useState("");
  const [editingLabel, setEditingLabel] = useState<{
    value: string;
    recordedUndo: boolean;
  } | null>(null);

  const canReviewRelationship =
    group.occurrences.length > 1 &&
    (group.reviewReasons.includes("match") ||
      Boolean(group.relationshipDecision) ||
      group.relationship === "variant" ||
      group.isManuallyMerged);
  const canConfirmVariant = group.occurrences.some((occurrence) =>
    occurrence.ingredient.distinctions.some((distinction) =>
      Boolean(distinction.label.trim()),
    ),
  );
  const mergeTargets = allGroups
    .filter((candidate) => candidate.id !== group.id)
    .sort((left, right) => left.label.localeCompare(right.label));
  const activeMergeTargets = mergeTargets.filter((candidate) =>
    selectedMergeIds.includes(candidate.id),
  );
  const involvedForMerge = [group, ...activeMergeTargets];
  const defaultKeepId =
    activeMergeTargets.length === 1 && group.occurrences.length === 1
      ? activeMergeTargets[0].id
      : group.id;
  const effectiveKeepGroupId = involvedForMerge.some(
    (candidate) => candidate.id === mergeKeepGroupId,
  )
    ? mergeKeepGroupId
    : defaultKeepId;

  function toggleMergeCandidate(groupId: string) {
    setSelectedMergeIds((current) =>
      current.includes(groupId)
        ? current.filter((id) => id !== groupId)
        : [...current, groupId],
    );
  }

  function handleLabelChange(value: string) {
    const shouldRecordUndo = !editingLabel || !editingLabel.recordedUndo;
    setEditingLabel({ value, recordedUndo: true });
    onSetGroupLabel(group.id, value, shouldRecordUndo);
  }

  return (
    <div className="review-panel">
      <div className="review-content">
        <div className="review-header-row">
          <strong>
            {canReviewRelationship
              ? `How are these terms related within “${group.label}”?`
              : group.reviewReasons.includes("parse")
                ? `Check the parsed identity for “${group.label}”.`
                : `Local grouping for “${group.label}”`}
          </strong>
          <div className="review-header-actions">
            {group.reviewReasons.includes("parse") && !canReviewRelationship ? (
              <button
                className="review-close review-close--confirm"
                type="button"
                title="Confirm the parsed ingredient wording"
                onClick={() => onConfirmParsing(group)}
              >
                Looks right
              </button>
            ) : (
              <button className="review-close" type="button" onClick={onClose}>
                Done
              </button>
            )}
          </div>
        </div>
        {group.autoMergeReason ? (
          <p className="auto-merge-reason">
            Suggested merge: {group.autoMergeReason}. Confirm below or separate them.
          </p>
        ) : null}
        <div className="row-rename-bar">
          <label>
            <span>Ingredient header name</span>
            <input
              aria-label={`Ingredient header name for ${group.id}`}
              value={editingLabel ? editingLabel.value : group.label}
              maxLength={80}
              onFocus={() =>
                setEditingLabel({ value: group.label, recordedUndo: false })
              }
              onBlur={() => setEditingLabel(null)}
              onChange={(event) => handleLabelChange(event.target.value)}
            />
          </label>
          {hasCustomGroupLabel ? (
            <button
              className="row-rename-reset"
              type="button"
              onClick={() => {
                setEditingLabel(null);
                onSetGroupLabel(group.id, "", true);
              }}
            >
              Reset name
            </button>
          ) : null}
        </div>
        <div className="review-occurrences">
          {group.occurrences.map((item) => {
            const recipe = recipes.find((candidate) => candidate.id === item.recipeId);
            return (
              <div className="review-occurrence" key={item.ingredient.id}>
                <div className="review-occurrence-source">
                  <div className="review-occurrence-main">
                    <span
                      className="review-occurrence-dot"
                      style={{ backgroundColor: recipe?.accent }}
                    />
                    <span className="review-occurrence-quote">
                      “{item.ingredient.original}”
                      {group.reviewReasons.includes("parse") ? (
                        <em> → {formatDisplayIngredient(item.ingredient.ingredientName)}</em>
                      ) : null}
                    </span>
                  </div>
                  <div className="review-occurrence-meta">
                    <small>{recipe?.title}</small>
                    {group.occurrences.length > 1 ? (
                      <button
                        className="remove-occurrence-button"
                        type="button"
                        aria-label={`Remove ${item.ingredient.original} from ${group.label}`}
                        onClick={() =>
                          onRemoveOccurrence(group, item.ingredient.id)
                        }
                      >
                        Remove from group
                      </button>
                    ) : null}
                  </div>
                </div>
                {canReviewRelationship ? (
                  <div className="distinction-editor">
                    {item.ingredient.distinctions.map(
                      (distinction, distinctionIndex) => (
                        <div
                          className="distinction-editor-row"
                          key={`${item.ingredient.id}-distinction-${distinctionIndex}`}
                        >
                          <label>
                            <span>Difference</span>
                            <input
                              aria-label={`Distinction label ${distinctionIndex + 1} for ${item.ingredient.original}`}
                              value={distinction.label}
                              onFocus={onPushUndoSnapshot}
                              onChange={(event) =>
                                onUpdateDistinction(
                                  item.ingredient.id,
                                  item.ingredient.distinctions,
                                  distinctionIndex,
                                  "label",
                                  event.target.value,
                                )
                              }
                            />
                          </label>
                          <label>
                            <span>Type</span>
                            <select
                              aria-label={`Distinction type ${distinctionIndex + 1} for ${item.ingredient.original}`}
                              value={distinction.kind}
                              onChange={(event) =>
                                onUpdateDistinction(
                                  item.ingredient.id,
                                  item.ingredient.distinctions,
                                  distinctionIndex,
                                  "kind",
                                  event.target.value,
                                )
                              }
                            >
                              {Object.entries(DISTINCTION_KIND_COPY).map(
                                ([kind, label]) => (
                                  <option value={kind} key={kind}>{label}</option>
                                ),
                              )}
                            </select>
                          </label>
                          <button
                            type="button"
                            aria-label={`Remove distinction ${distinctionIndex + 1} from ${item.ingredient.original}`}
                            onClick={() =>
                              onRemoveDistinction(
                                item.ingredient.id,
                                item.ingredient.distinctions,
                                distinctionIndex,
                              )
                            }
                          >
                            Remove
                          </button>
                        </div>
                      ),
                    )}
                    <button
                      className="add-distinction"
                      type="button"
                      onClick={() =>
                        onAddDistinction(
                          item.ingredient.id,
                          item.ingredient.distinctions,
                        )
                      }
                    >
                      + Add distinction
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {mergeTargets.length ? (
          <div className="merge-group-bar">
            <div className="merge-group-header">
              <span>Merge with one or more rows</span>
              {activeMergeTargets.length ? (
                <small>{activeMergeTargets.length} selected</small>
              ) : null}
            </div>
            {mergeTargets.length > 8 ? (
              <input
                className="merge-filter-input"
                type="search"
                value={mergeFilter}
                onChange={(event) => setMergeFilter(event.target.value)}
                placeholder="Filter rows to merge…"
                aria-label={`Filter rows to merge with ${group.label}`}
              />
            ) : null}
            <div
              className="merge-checklist"
              role="group"
              aria-label={`Select rows to merge with ${group.label}`}
            >
              {mergeTargets
                .filter((candidate) => {
                  const q = mergeFilter.trim().toLowerCase();
                  if (!q || selectedMergeIds.includes(candidate.id)) return true;
                  return candidate.label.toLowerCase().includes(q);
                })
                .map((candidate) => {
                  const checked = selectedMergeIds.includes(candidate.id);
                  return (
                    <label
                      className={`merge-option ${checked ? "is-checked" : ""}`}
                      key={candidate.id}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMergeCandidate(candidate.id)}
                      />
                      <span>{candidate.label}</span>
                    </label>
                  );
                })}
            </div>
            {activeMergeTargets.length ? (
              <div className="merge-commit-row">
                <label>
                  <span>Keep row name</span>
                  <select
                    aria-label={`Keep row name when merging ${group.label}`}
                    value={effectiveKeepGroupId}
                    onChange={(event) => setMergeKeepGroupId(event.target.value)}
                  >
                    {involvedForMerge.map((candidate) => (
                      <option value={candidate.id} key={candidate.id}>
                        {candidate.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="confirm-match"
                  type="button"
                  onClick={() =>
                    onMergeGroups(group, activeMergeTargets, effectiveKeepGroupId)
                  }
                >
                  Merge {activeMergeTargets.length + 1} rows
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {group.wasSplit || canReviewRelationship ? (
        <div className="review-actions-column">
          <div className="review-actions">
            {group.wasSplit ? (
              <button
                className="confirm-match"
                type="button"
                onClick={() => onUndoSplit(group)}
              >
                Rejoin “{group.defaultGroupLabel}”
              </button>
            ) : null}
            {canReviewRelationship ? (
              <>
                <button
                  type="button"
                  title="Split into separate ingredient rows"
                  onClick={() => onSplitGroup(group)}
                >
                  Different ingredients
                </button>
                <button
                  type="button"
                  title="Treat as identical across recipes (hides differences)"
                  onClick={() => onDecideRelationship(group, "same")}
                >
                  Same ingredient
                </button>
                <button
                  className="confirm-match"
                  type="button"
                  title="Keep in one row and highlight differences"
                  disabled={!canConfirmVariant}
                  onClick={() => onDecideRelationship(group, "variant")}
                >
                  Related variant
                </button>
              </>
            ) : null}
          </div>
          {canReviewRelationship ? (
            <p className="review-hint">
              {!canConfirmVariant
                ? "Add a distinction above to enable “Related variant”."
                : "Same hides differences · Related variant keeps them visible · Different splits rows"}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
