"use client";

import { memo, useMemo, useRef, useState } from "react";
import { formatRatioDelta } from "@/domain/baseline-diff";
import {
  compareRecipeCompositions,
  COMPOSITION_BUCKET_META,
  COMPOSITION_BUCKET_ORDER,
  type CompositionBucket,
  type CompositionItemBucket,
  type RecipeComposition,
} from "@/domain/composition";
import {
  extractRecipeSiteName,
  type IngredientGroupOverride,
  type Recipe,
} from "@/domain/recipe";
import { FloatingPopover } from "./floating-popover";

type ScaleMode = "percent" | "bakers";

type RatioColumn = {
  key: keyof RecipeComposition["ratios"];
  label: string;
  formulaLabel: string;
  description: string;
};

const RATIO_COLUMNS: readonly RatioColumn[] = [
  {
    key: "fatToFlourPct",
    label: "Fat",
    formulaLabel: "Fat / Flour",
    description: "Grams of fat per 100 g of flour (baker's ratio)",
  },
  {
    key: "sugarToFlourPct",
    label: "Sugar",
    formulaLabel: "Sugar / Flour",
    description: "Grams of sugar per 100 g of flour (baker's ratio)",
  },
  {
    key: "liquidToFlourPct",
    label: "Liquid",
    formulaLabel: "Liquid / Flour",
    description: "Grams of liquid & dairy per 100 g of flour (baker's ratio)",
  },
];

type CompositionViewProps = {
  recipes: readonly Recipe[];
  weightOverrides: Readonly<Record<string, number>>;
  ingredientGroupOverrides?: Readonly<Record<string, IngredientGroupOverride>>;
  highlightedRecipeId?: string | null;
  baselineRecipeId?: string | null;
  activeBucketFilter?: CompositionBucket | null;
  onSelectBucketFilter?: (bucket: CompositionBucket | null) => void;
  onSetWeightOverride: (
    ingredientId: string,
    grams: number | null,
    recordUndo?: boolean,
  ) => void;
};

function SegmentSubdivisionBreakdown({
  subSegments,
  bucketLabel,
  scaleMode = "percent",
  scopeHeaderLabel = "Of recipe",
}: {
  subSegments: readonly NonNullable<
    RecipeComposition["segments"][number]["subSegments"]
  >[number][];
  bucketLabel: string;
  scaleMode?: ScaleMode;
  scopeHeaderLabel?: string;
}) {
  const bucketShort = bucketLabel.toLowerCase();
  return (
    <div className="segment-popover-split">
      <div className="segment-popover-split-bar" aria-hidden="true">
        {subSegments.map((sub) => (
          <span
            key={sub.key}
            style={{
              flexGrow: sub.grams,
              backgroundColor: sub.color,
            }}
          />
        ))}
      </div>
      <div className="segment-popover-split-grid">
        <span className="segment-popover-split-head">Breakdown</span>
        <span className="segment-popover-split-head segment-popover-split-num">
          {scaleMode === "bakers" ? "Baker's %" : scopeHeaderLabel}
        </span>
        <span className="segment-popover-split-head segment-popover-split-num">
          Of {bucketShort}
        </span>
        {subSegments.map((sub) => {
          const primaryValue =
            scaleMode === "bakers"
              ? sub.bakersPercent ?? 0
              : sub.percentOfTotal;
          return (
            <div className="segment-popover-split-row" key={sub.key}>
              <span className="segment-popover-split-label">
                <i
                  style={{ backgroundColor: sub.color }}
                  aria-hidden="true"
                />
                <span>{sub.label}</span>
              </span>
              <strong className="segment-popover-split-num">
                {primaryValue}%
              </strong>
              <span className="segment-popover-split-share segment-popover-split-num">
                {Math.round(sub.percentOfBucket)}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type FingerprintSegmentProps = {
  segment: RecipeComposition["segments"][number];
  isHovered: boolean;
  isDimmed: boolean;
  isPressed: boolean;
  align: "start" | "center" | "end";
  scopeLabel: string;
  scopeHeaderLabel: string;
  canFilter: boolean;
  onHoverChange: (hovered: boolean) => void;
  onSelect: () => void;
};

function FingerprintSegmentButton({
  segment,
  isHovered,
  isDimmed,
  isPressed,
  align,
  scopeLabel,
  scopeHeaderLabel,
  canFilter,
  onHoverChange,
  onSelect,
}: FingerprintSegmentProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const meta = COMPOSITION_BUCKET_META[segment.bucket];
  const hasSubSegments = Boolean(
    segment.subSegments && segment.subSegments.length >= 2,
  );

  return (
    <button
      ref={buttonRef}
      type="button"
      className={`fingerprint-segment ${hasSubSegments ? "has-subsegments" : ""} ${isHovered ? "is-hovered" : ""} ${isDimmed ? "is-dimmed" : ""}`}
      style={{
        flexGrow: segment.grams,
        backgroundColor: meta.color,
      }}
      aria-label={`${segment.label}: ${Math.round(segment.percentOfTotal)}% (${segment.grams} g)`}
      aria-pressed={isPressed}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      onFocus={() => onHoverChange(true)}
      onBlur={() => onHoverChange(false)}
      onClick={onSelect}
    >
      {hasSubSegments && segment.subSegments ? (
        <span className="fingerprint-subsegments" aria-hidden="true">
          {segment.subSegments.map((sub) => (
            <span
              key={sub.key}
              className="fingerprint-subsegment"
              style={{
                flexGrow: sub.grams,
                backgroundColor: isHovered ? sub.color : meta.color,
              }}
            />
          ))}
        </span>
      ) : null}
      <FloatingPopover
        anchorRef={buttonRef}
        open={isHovered}
        placement="bottom"
        align={align}
        className="segment-popover segment-popover--opaque"
      >
        <div className="segment-popover-head">
          <span className="segment-popover-title">
            <i style={{ backgroundColor: meta.color }} aria-hidden="true" />
            <strong>{segment.label}</strong>
          </span>
          <span className="segment-popover-total">
            {segment.percentOfTotal}% {scopeLabel} · {segment.grams} g
          </span>
        </div>
        {hasSubSegments && segment.subSegments ? (
          <SegmentSubdivisionBreakdown
            subSegments={segment.subSegments}
            bucketLabel={segment.label}
            scopeHeaderLabel={scopeHeaderLabel}
          />
        ) : null}
        <ul className="segment-popover-list">
          {segment.items.map((item) => (
            <li key={item.ingredientId}>
              <span className="segment-popover-item-name">
                {item.displayName}
              </span>
              <span className="segment-popover-item-weight">
                {item.grams} g
                {item.confidence === "estimated" ? (
                  <em> est.</em>
                ) : item.confidence === "override" ? (
                  <em> edited</em>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        {canFilter ? (
          <span className="fingerprint-popover-hint">
            Click to filter matching rows
          </span>
        ) : null}
      </FloatingPopover>
    </button>
  );
}

export const FormulaFingerprint = memo(function FormulaFingerprint({
  composition,
  activeBucket,
  popoverAlign,
  scopeLabel = "of recipe",
  onSelectBucket,
}: {
  composition: RecipeComposition;
  activeBucket?: CompositionBucket | null;
  popoverAlign?: "start" | "center" | "end";
  scopeLabel?: string;
  onSelectBucket?: (bucket: CompositionBucket | null) => void;
}) {
  const [hoveredBucket, setHoveredBucket] = useState<CompositionBucket | null>(null);
  const scopeHeaderLabel =
    scopeLabel.charAt(0).toUpperCase() + scopeLabel.slice(1);

  if (composition.totalChartGrams <= 0 || !composition.segments.length) {
    return (
      <div className="fingerprint-empty" title="No convertible weights yet">
        No weights
      </div>
    );
  }

  return (
    <div className="formula-fingerprint">
      <div
        className="fingerprint-bar"
        role="group"
        aria-label="Macro composition bar"
      >
        {composition.segments.map((segment, segmentIndex) => {
          const isDimmed =
            activeBucket !== null &&
            activeBucket !== undefined &&
            activeBucket !== segment.bucket;
          const isHovered = hoveredBucket === segment.bucket;
          const resolvedAlign =
            popoverAlign ??
            (segmentIndex === 0
              ? "start"
              : segmentIndex === composition.segments.length - 1
                ? "end"
                : "center");

          return (
            <FingerprintSegmentButton
              key={segment.bucket}
              segment={segment}
              isHovered={isHovered}
              isDimmed={isDimmed}
              isPressed={activeBucket === segment.bucket}
              align={resolvedAlign}
              scopeLabel={scopeLabel}
              scopeHeaderLabel={scopeHeaderLabel}
              canFilter={Boolean(onSelectBucket)}
              onHoverChange={(hovered) =>
                setHoveredBucket((current) =>
                  hovered
                    ? segment.bucket
                    : current === segment.bucket
                      ? null
                      : current,
                )
              }
              onSelect={() =>
                onSelectBucket?.(
                  activeBucket === segment.bucket ? null : segment.bucket,
                )
              }
            />
          );
        })}
      </div>
    </div>
  );
});

type RatioHeaderCellProps = {
  column: RatioColumn;
  isHovered: boolean;
  onHoverChange: (hovered: boolean) => void;
};

function RatioHeaderCell({
  column,
  isHovered,
  onHoverChange,
}: RatioHeaderCellProps) {
  const headerRef = useRef<HTMLSpanElement>(null);
  return (
    <span
      ref={headerRef}
      className="composition-ratio-header"
      tabIndex={0}
      aria-label={`${column.formulaLabel}: ${column.description}`}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      onFocus={() => onHoverChange(true)}
      onBlur={() => onHoverChange(false)}
    >
      <span className="composition-ratio-header-label">{column.label}</span>
      <FloatingPopover
        anchorRef={headerRef}
        open={isHovered}
        placement="bottom"
        align="end"
        offset={8}
        className="ratio-header-popover segment-popover segment-popover--opaque"
      >
        <strong>{column.formulaLabel}</strong>
        <span>{column.description}</span>
      </FloatingPopover>
    </span>
  );
}

type CompositionSegmentCellProps = {
  segment: RecipeComposition["segments"][number];
  effectiveScale: ScaleMode;
  barWidthPct: number;
  inlineLabelCutoff: number;
  isHovered: boolean;
  isDimmed: boolean;
  align: "start" | "center" | "end";
  placement: "top" | "bottom";
  onHoverChange: (hovered: boolean) => void;
};

function CompositionSegmentCell({
  segment,
  effectiveScale,
  barWidthPct,
  inlineLabelCutoff,
  isHovered,
  isDimmed,
  align,
  placement,
  onHoverChange,
}: CompositionSegmentCellProps) {
  const segmentRef = useRef<HTMLDivElement>(null);
  const meta = COMPOSITION_BUCKET_META[segment.bucket];
  const displayValue =
    effectiveScale === "bakers"
      ? segment.bakersPercent ?? 0
      : segment.percentOfTotal;
  const itemBreakdown = segment.items
    .map((item) => `${item.displayName}: ${item.grams} g`)
    .join(", ");
  const accessibleSummary = `${segment.label}: ${segment.grams} g (${displayValue}%${effectiveScale === "bakers" ? " baker's" : ""}) — ${itemBreakdown}`;
  const visualSharePct = (segment.percentOfTotal * barWidthPct) / 100;
  const showInlineLabel = visualSharePct >= inlineLabelCutoff;
  const isTightSegment = showInlineLabel && visualSharePct < 4;
  const isNarrowSegment = showInlineLabel && !isTightSegment && visualSharePct < 8;
  const hasSubSegments = Boolean(
    segment.subSegments && segment.subSegments.length >= 2,
  );

  return (
    <div
      ref={segmentRef}
      className={`composition-segment ${hasSubSegments ? "has-subsegments" : ""} ${isTightSegment ? "composition-segment--tight" : ""} ${isNarrowSegment ? "composition-segment--narrow" : ""} ${isHovered ? "is-hovered" : ""} ${isDimmed ? "is-dimmed" : ""}`}
      style={{
        flexGrow: segment.grams,
        backgroundColor: meta.color,
        color: meta.textColor,
      }}
      tabIndex={0}
      aria-label={accessibleSummary}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      onFocus={() => onHoverChange(true)}
      onBlur={() => onHoverChange(false)}
    >
      {hasSubSegments && segment.subSegments ? (
        <>
          <div className="composition-subsegments" aria-hidden="true">
            {segment.subSegments.map((sub) => {
              const subDisplayValue =
                effectiveScale === "bakers"
                  ? sub.bakersPercent ?? 0
                  : sub.percentOfTotal;
              const showSubLabel = isHovered && sub.percentOfTotal >= 5;
              return (
                <span
                  className="composition-subsegment"
                  key={sub.key}
                  style={{
                    flexGrow: sub.grams,
                    backgroundColor: isHovered ? sub.color : meta.color,
                    color: sub.textColor,
                  }}
                >
                  {showSubLabel ? (
                    <span className="composition-subsegment-label">
                      {Math.round(subDisplayValue)}%
                    </span>
                  ) : null}
                </span>
              );
            })}
          </div>
          {showInlineLabel && !isHovered ? (
            <span className="composition-segment-label composition-segment-label--overlay">
              {Math.round(displayValue)}%
            </span>
          ) : null}
        </>
      ) : showInlineLabel ? (
        <span className="composition-segment-label">
          {Math.round(displayValue)}%
        </span>
      ) : null}

      <FloatingPopover
        anchorRef={segmentRef}
        open={isHovered}
        placement={placement}
        align={align}
        className="segment-popover"
      >
        <div className="segment-popover-head">
          <span className="segment-popover-title">
            <i style={{ backgroundColor: meta.color }} aria-hidden="true" />
            <strong>{segment.label}</strong>
          </span>
          <span className="segment-popover-total">
            {displayValue}%
            {effectiveScale === "bakers" ? " baker's" : ""} · {segment.grams} g
          </span>
        </div>
        {hasSubSegments && segment.subSegments ? (
          <SegmentSubdivisionBreakdown
            subSegments={segment.subSegments}
            bucketLabel={segment.label}
            scaleMode={effectiveScale}
          />
        ) : null}
        <ul className="segment-popover-list">
          {segment.items.map((item) => (
            <li key={item.ingredientId}>
              <span className="segment-popover-item-name">
                {item.displayName}
              </span>
              <span className="segment-popover-item-weight">
                {item.grams} g
                {item.confidence === "estimated" ? (
                  <em> est.</em>
                ) : item.confidence === "override" ? (
                  <em> edited</em>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </FloatingPopover>
    </div>
  );
}

function formatBucketTag(
  bucket: CompositionItemBucket,
  includedInChart: boolean,
  isServingItem?: boolean,
): string {
  if (bucket === "micro") return "Micro (excluded)";
  const label = COMPOSITION_BUCKET_META[bucket].label;
  if (includedInChart) return label;
  return isServingItem ? `${label} (for serving — excluded)` : `${label} (excluded)`;
}

function formatCoverageLine(composition: RecipeComposition): string {
  if (composition.totalChartGrams <= 0) {
    return "No convertible quantities yet";
  }
  const parts = [`${Math.round(composition.totalChartGrams)} g`];
  if (composition.unconvertibleCount > 0) {
    parts.push(
      `${composition.convertedCount}/${composition.convertedCount + composition.unconvertibleCount} weighted`,
    );
  } else if (composition.estimatedCount > 0) {
    parts.push(`${composition.estimatedCount} est.`);
  } else {
    parts.push("exact");
  }
  return parts.join(" · ");
}

export function CompositionView({
  recipes,
  weightOverrides,
  ingredientGroupOverrides,
  highlightedRecipeId = null,
  baselineRecipeId = null,
  activeBucketFilter = null,
  onSelectBucketFilter,
  onSetWeightOverride,
}: CompositionViewProps) {
  const [includeMixins, setIncludeMixins] = useState(false);
  const [includeServingItems, setIncludeServingItems] = useState(false);
  const [scaleMode, setScaleMode] = useState<ScaleMode>("percent");
  const [auditingRecipeId, setAuditingRecipeId] = useState<string | null>(null);
  const [hoveredSegment, setHoveredSegment] = useState<{
    recipeId: string;
    bucket: CompositionBucket;
  } | null>(null);
  const [hoveredLegendBucket, setHoveredLegendBucket] =
    useState<CompositionBucket | null>(null);
  const [pinnedLegendBucket, setPinnedLegendBucket] =
    useState<CompositionBucket | null>(null);
  const [hoveredRatioKey, setHoveredRatioKey] = useState<
    RatioColumn["key"] | null
  >(null);
  const [bakersHintOpen, setBakersHintOpen] = useState(false);
  const bakersBtnRef = useRef<HTMLButtonElement>(null);
  const [editingWeight, setEditingWeight] = useState<{
    id: string;
    value: string;
    recordedUndo: boolean;
  } | null>(null);

  const orderedRecipes = useMemo(() => {
    if (!baselineRecipeId) return recipes;
    const base = recipes.find((recipe) => recipe.id === baselineRecipeId);
    if (!base) return recipes;
    return [base, ...recipes.filter((recipe) => recipe.id !== baselineRecipeId)];
  }, [baselineRecipeId, recipes]);

  const compositions = useMemo(
    () =>
      compareRecipeCompositions(orderedRecipes, {
        includeMixins,
        includeServingItems,
        weightOverrides,
        ingredientGroupOverrides,
      }),
    [
      includeMixins,
      includeServingItems,
      ingredientGroupOverrides,
      orderedRecipes,
      weightOverrides,
    ],
  );
  const baselineComposition = baselineRecipeId
    ? compositions.find((item) => item.recipeId === baselineRecipeId) ?? null
    : null;

  const activeBuckets = useMemo(() => {
    const present = new Set<CompositionBucket>();
    for (const composition of compositions) {
      for (const segment of composition.segments) {
        present.add(segment.bucket);
      }
    }
    return COMPOSITION_BUCKET_ORDER.filter((bucket) => present.has(bucket));
  }, [compositions]);

  const anyHasMixins = compositions.some((composition) =>
    composition.items.some(
      (item) =>
        item.bucket === "mixin" &&
        item.weight.grams !== null &&
        (!item.isServingItem || includeServingItems),
    ),
  );
  const anyHasServingItems = compositions.some((composition) =>
    composition.items.some(
      (item) =>
        item.isServingItem &&
        item.weight.grams !== null &&
        item.bucket !== "micro",
    ),
  );
  const anyIsBakingFormula = compositions.some(
    (composition) => composition.isBakingFormula,
  );

  const activeRatioColumns = useMemo(
    () =>
      anyIsBakingFormula
        ? RATIO_COLUMNS.filter((column) =>
            compositions.some((composition) => composition.ratios[column.key] !== null),
          )
        : [],
    [anyIsBakingFormula, compositions],
  );

  const effectiveScale: ScaleMode =
    scaleMode === "bakers" && anyIsBakingFormula ? "bakers" : "percent";

  const maxBakersTotal = useMemo(() => {
    let max = 100;
    for (const composition of compositions) {
      if (composition.flourGrams <= 0) continue;
      const sum = composition.segments.reduce(
        (acc, segment) => acc + (segment.bakersPercent ?? 0),
        0,
      );
      if (sum > max) max = sum;
    }
    return max;
  }, [compositions]);

  function handleWeightInputChange(ingredientId: string, raw: string) {
    const shouldRecordUndo =
      !editingWeight ||
      editingWeight.id !== ingredientId ||
      !editingWeight.recordedUndo;
    setEditingWeight({ id: ingredientId, value: raw, recordedUndo: true });
    const trimmed = raw.trim();
    if (!trimmed) {
      onSetWeightOverride(ingredientId, null, shouldRecordUndo);
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed) && parsed > 0) {
      onSetWeightOverride(ingredientId, parsed, shouldRecordUndo);
    }
  }

  function clearOverride(ingredientId: string) {
    setEditingWeight((current) =>
      current?.id === ingredientId ? null : current,
    );
    onSetWeightOverride(ingredientId, null, true);
  }

  const activePinnedBucket = onSelectBucketFilter
    ? activeBucketFilter
    : pinnedLegendBucket;
  const effectiveLegendBucket =
    hoveredLegendBucket ??
    (activePinnedBucket && activeBuckets.includes(activePinnedBucket)
      ? activePinnedBucket
      : null);

  return (
    <div className="composition-panel">
      <div className="composition-toolbar">
        <div className="composition-legend" aria-label="Composition categories">
          {activeBuckets.map((bucket) => {
            const meta = COMPOSITION_BUCKET_META[bucket];
            const isPinned = activePinnedBucket === bucket;
            const isActiveLegend = effectiveLegendBucket === bucket;
            return (
              <button
                className={`composition-legend-item ${isActiveLegend ? "is-active" : ""} ${isPinned ? "is-pinned" : ""}`}
                type="button"
                key={bucket}
                aria-pressed={isPinned}
                title={
                  onSelectBucketFilter
                    ? isPinned
                      ? `Clear ${meta.label} filter`
                      : `Click to filter matrix rows by ${meta.label}`
                    : isPinned
                      ? `Unpin ${meta.label} highlight`
                      : `Click to pin ${meta.label} across all recipes`
                }
                onClick={() => {
                  const next = isPinned ? null : bucket;
                  if (onSelectBucketFilter) {
                    onSelectBucketFilter(next);
                  } else {
                    setPinnedLegendBucket(next);
                  }
                }}
                onMouseEnter={() => setHoveredLegendBucket(bucket)}
                onMouseLeave={() =>
                  setHoveredLegendBucket((current) =>
                    current === bucket ? null : current,
                  )
                }
                onFocus={() => setHoveredLegendBucket(bucket)}
                onBlur={() =>
                  setHoveredLegendBucket((current) =>
                    current === bucket ? null : current,
                  )
                }
              >
                <i style={{ backgroundColor: meta.color }} aria-hidden="true" />
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>
        <div className="composition-controls">
          {anyHasMixins || includeMixins ? (
            <label className="composition-checkbox">
              <input
                type="checkbox"
                checked={includeMixins}
                onChange={(event) => setIncludeMixins(event.target.checked)}
              />
              <span>Include mix-ins</span>
            </label>
          ) : null}
          {anyHasServingItems || includeServingItems ? (
            <label className="composition-checkbox">
              <input
                type="checkbox"
                checked={includeServingItems}
                onChange={(event) => setIncludeServingItems(event.target.checked)}
              />
              <span>Include serving items</span>
            </label>
          ) : null}
          {anyIsBakingFormula ? (
            <div className="scale-switch-wrap">
              <div className="scale-switch" role="group" aria-label="Composition scale">
                <button
                  type="button"
                  className={effectiveScale === "percent" ? "is-active" : ""}
                  aria-pressed={effectiveScale === "percent"}
                  onClick={() => setScaleMode("percent")}
                >
                  % of total
                </button>
                <button
                  ref={bakersBtnRef}
                  type="button"
                  className={effectiveScale === "bakers" ? "is-active" : ""}
                  aria-pressed={effectiveScale === "bakers"}
                  onMouseEnter={() => setBakersHintOpen(true)}
                  onMouseLeave={() => setBakersHintOpen(false)}
                  onFocus={() => setBakersHintOpen(true)}
                  onBlur={() => setBakersHintOpen(false)}
                  onClick={() => setScaleMode("bakers")}
                >
                  Baker&apos;s %
                </button>
              </div>
              <FloatingPopover
                anchorRef={bakersBtnRef}
                open={bakersHintOpen}
                placement="bottom"
                align="end"
                offset={8}
                className="scale-switch-popover segment-popover segment-popover--opaque"
              >
                <strong>Baker&apos;s %</strong>
                <span>
                  Measures every ingredient as a percentage of total flour weight (flour = 100%) so ratios compare cleanly across batch sizes.
                </span>
              </FloatingPopover>
            </div>
          ) : null}
        </div>
      </div>

      <div
        className={`composition-rows ${activeRatioColumns.length === 0 ? "has-no-ratios" : ""}`}
        style={
          activeRatioColumns.length > 0
            ? ({
                "--ratio-columns": activeRatioColumns.length,
              } as React.CSSProperties)
            : undefined
        }
      >
        <div className="composition-table-header" role="row">
          <span>Recipe</span>
          <span>
            {effectiveScale === "bakers"
              ? "Formula composition (Baker's % vs. flour)"
              : "Formula composition (% by weight)"}
          </span>
          {activeRatioColumns.map((column) => (
            <RatioHeaderCell
              key={column.key}
              column={column}
              isHovered={hoveredRatioKey === column.key}
              onHoverChange={(hovered) =>
                setHoveredRatioKey((current) =>
                  hovered
                    ? column.key
                    : current === column.key
                      ? null
                      : current,
                )
              }
            />
          ))}
        </div>

        {orderedRecipes.map((recipe, index) => {
          const composition = compositions[index];
          const isAuditing = auditingRecipeId === recipe.id;
          const isBaselineRow = Boolean(
            baselineRecipeId && recipe.id === baselineRecipeId,
          );
          const isRecipeHighlighted = highlightedRecipeId === recipe.id;
          const siteName = extractRecipeSiteName(recipe);
          const barTotalPct =
            effectiveScale === "bakers" && composition.flourGrams > 0
              ? (composition.segments.reduce(
                  (acc, segment) => acc + (segment.bakersPercent ?? 0),
                  0,
                ) /
                  maxBakersTotal) *
                100
              : 100;
          const barWidthPct = Math.min(100, barTotalPct);
          const inlineLabelCutoff = effectiveScale === "bakers" ? 3 : 1.5;
          const smallSegments = composition.segments.filter(
            (segment) => (segment.percentOfTotal * barWidthPct) / 100 < inlineLabelCutoff,
          );

          return (
            <div
              className={`composition-row-wrap ${isRecipeHighlighted ? "is-recipe-highlighted" : ""}`}
              data-recipe-id={recipe.id}
              key={recipe.id}
            >
              <div className="composition-row">
                <div
                  className="composition-recipe-cell"
                  style={{ borderLeftColor: recipe.accent }}
                >
                  <div className="composition-recipe-title-row">
                    <strong>{recipe.title}</strong>
                    {isBaselineRow ? (
                      <span className="baseline-pill">Baseline</span>
                    ) : null}
                  </div>
                  {siteName ? (
                    <small className="recipe-site-tag">({siteName})</small>
                  ) : null}
                  <small>{formatCoverageLine(composition)}</small>
                  <button
                    className="variation-inline-toggle"
                    type="button"
                    aria-expanded={isAuditing}
                    onClick={() =>
                      setAuditingRecipeId(isAuditing ? null : recipe.id)
                    }
                  >
                    {isAuditing ? "Hide weights" : "Inspect weights"}
                  </button>
                </div>

                <div className="composition-bar-cell">
                  {composition.totalChartGrams > 0 &&
                  (effectiveScale === "percent" || composition.flourGrams > 0) ? (
                    <>
                    <div
                      className="composition-bar-track"
                      aria-label={`${recipe.title} composition`}
                    >
                      <div
                        className="composition-bar"
                        style={{ width: `${barWidthPct}%` }}
                      >
                        {composition.segments.map((segment, segmentIndex) => (
                          <CompositionSegmentCell
                            key={segment.bucket}
                            segment={segment}
                            effectiveScale={effectiveScale}
                            barWidthPct={barWidthPct}
                            inlineLabelCutoff={inlineLabelCutoff}
                            isHovered={
                              hoveredSegment?.recipeId === recipe.id &&
                              hoveredSegment.bucket === segment.bucket
                            }
                            isDimmed={
                              effectiveLegendBucket !== null &&
                              effectiveLegendBucket !== segment.bucket
                            }
                            align={
                              segmentIndex === 0
                                ? "start"
                                : segmentIndex === composition.segments.length - 1
                                  ? "end"
                                  : "center"
                            }
                            placement={index === 0 ? "bottom" : "top"}
                            onHoverChange={(hovered) =>
                              setHoveredSegment((current) =>
                                hovered
                                  ? { recipeId: recipe.id, bucket: segment.bucket }
                                  : current?.recipeId === recipe.id &&
                                      current.bucket === segment.bucket
                                    ? null
                                    : current,
                              )
                            }
                          />
                        ))}
                      </div>
                    </div>
                    {smallSegments.length ? (
                      <div
                        className="composition-tiny-readout"
                        aria-label={`Small composition slices for ${recipe.title}`}
                      >
                        {smallSegments.map((segment) => {
                          const meta = COMPOSITION_BUCKET_META[segment.bucket];
                          const displayValue =
                            effectiveScale === "bakers"
                              ? segment.bakersPercent ?? 0
                              : segment.percentOfTotal;
                          const isDimmed =
                            effectiveLegendBucket !== null &&
                            effectiveLegendBucket !== segment.bucket;
                          return (
                            <span
                              key={segment.bucket}
                              className={`composition-tiny-item ${isDimmed ? "is-dimmed" : ""}`}
                              tabIndex={0}
                              onMouseEnter={() =>
                                setHoveredSegment({
                                  recipeId: recipe.id,
                                  bucket: segment.bucket,
                                })
                              }
                              onMouseLeave={() =>
                                setHoveredSegment((current) =>
                                  current?.recipeId === recipe.id &&
                                  current.bucket === segment.bucket
                                    ? null
                                    : current,
                                )
                              }
                              onFocus={() =>
                                setHoveredSegment({
                                  recipeId: recipe.id,
                                  bucket: segment.bucket,
                                })
                              }
                              onBlur={() =>
                                setHoveredSegment((current) =>
                                  current?.recipeId === recipe.id &&
                                  current.bucket === segment.bucket
                                    ? null
                                    : current,
                                )
                              }
                            >
                              <i
                                style={{ backgroundColor: meta.color }}
                                aria-hidden="true"
                              />
                              <span>{segment.label}</span>
                              <strong>{Math.round(displayValue)}%</strong>
                            </span>
                          );
                        })}
                      </div>
                    ) : null}
                    </>
                  ) : (
                    <div className="composition-empty-bar">
                      {effectiveScale === "bakers" && composition.flourGrams <= 0
                        ? "No flour weight in this recipe for Baker's %."
                        : "No quantities entered — click Inspect weights to add grams."}
                    </div>
                  )}
                </div>

                {activeRatioColumns.map((column) => {
                  const value = composition.ratios[column.key];
                  const delta =
                    baselineComposition && !isBaselineRow
                      ? formatRatioDelta(
                          value,
                          baselineComposition.ratios[column.key],
                        )
                      : null;
                  return (
                    <div className="composition-ratio-cell" key={column.key}>
                      <small className="composition-ratio-mobile-label">
                        {column.label}
                      </small>
                      {value !== null ? (
                        <>
                          <strong>{Math.round(value)}%</strong>
                          {delta ? (
                            <span
                              className={`ratio-delta ${
                                delta.startsWith("+")
                                  ? "ratio-delta--up"
                                  : delta.startsWith("-")
                                    ? "ratio-delta--down"
                                    : ""
                              }`}
                            >
                              {delta}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="composition-ratio-empty" aria-label="None">
                          —
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {isAuditing ? (
                <div className="weight-audit-drawer">
                  <div className="weight-audit-header">
                    <strong>Weight conversion breakdown — {recipe.title}</strong>
                    <span>
                      Explicit recipe weights take precedence over staple cup/count estimates.
                    </span>
                  </div>
                  <div className="weight-audit-table">
                    {composition.items.map((item) => {
                      const hasOverride = Object.prototype.hasOwnProperty.call(
                        weightOverrides,
                        item.ingredient.id,
                      );
                      const inputValue =
                        editingWeight?.id === item.ingredient.id
                          ? editingWeight.value
                          : item.weight.grams !== null
                            ? String(item.weight.grams)
                            : "";

                      return (
                        <div className="weight-audit-row" key={item.ingredient.id}>
                          <div className="weight-audit-source">
                            <strong>{item.displayName}</strong>
                            <small>{item.ingredient.original}</small>
                          </div>
                          <span className="weight-audit-bucket">
                            {formatBucketTag(
                              item.bucket,
                              item.includedInChart,
                              item.isServingItem,
                            )}
                          </span>
                          <span
                            className={`weight-audit-meta ${
                              item.skippedAsNonFormula
                                ? ""
                                : `weight-audit-meta--${item.weight.confidence}`
                            }`}
                          >
                            {item.skippedAsNonFormula
                              ? "Excluded (garnish / prep)"
                              : item.weight.note
                                ? `${item.weight.source} · ${item.weight.note}`
                                : item.weight.source}
                          </span>
                          <div className="weight-audit-input">
                            <input
                              type="number"
                              min="0.1"
                              step="any"
                              aria-label={`Grams for ${item.displayName} in ${recipe.title}`}
                              value={inputValue}
                              placeholder="g"
                              onFocus={() =>
                                setEditingWeight({
                                  id: item.ingredient.id,
                                  value:
                                    item.weight.grams !== null
                                      ? String(item.weight.grams)
                                      : "",
                                  recordedUndo: false,
                                })
                              }
                              onBlur={() =>
                                setEditingWeight((current) =>
                                  current?.id === item.ingredient.id ? null : current,
                                )
                              }
                              onChange={(event) =>
                                handleWeightInputChange(
                                  item.ingredient.id,
                                  event.target.value,
                                )
                              }
                            />
                            <span>g</span>
                            {hasOverride ? (
                              <button
                                type="button"
                                onClick={() => clearOverride(item.ingredient.id)}
                              >
                                Reset
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
