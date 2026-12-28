"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  parseIngredientLines,
  type ParsedIngredientLine,
} from "@/domain/ingredient-line-parser";
import { createIngredient } from "@/domain/ingredient-normalization";
import type { Recipe } from "@/domain/recipe";
import { extractIngredientsFromPastedText } from "@/domain/smart-paste";
import type {
  ExtractRecipeErrorResponse,
  ExtractRecipeResponse,
} from "@/ingestion/types";

type AddRecipeStep = "source" | "parse";
type EditableParseField =
  | "quantityText"
  | "unit"
  | "ingredientName"
  | "preparation";

type ParsedIngredientDraft = ParsedIngredientLine & {
  key: string;
  original: string;
  isSplitCopy?: boolean;
  userEditedParse?: boolean;
};

const CUSTOM_COLORS = ["#a45d66", "#3f7b84", "#8b6b45", "#6f6590"];

function buildCustomRecipe(
  title: string,
  sourceLabel: string,
  ingredientDrafts: ParsedIngredientDraft[],
  customIndex: number,
  options: {
    existingRecipe?: Recipe;
    sourceUrl?: string;
    servings?: string;
  } = {},
): Recipe {
  const id = options.existingRecipe?.id ?? `custom-${crypto.randomUUID()}`;
  const accent =
    options.existingRecipe?.accent ??
    CUSTOM_COLORS[customIndex % CUSTOM_COLORS.length];

  return {
    id,
    title,
    sourceLabel: sourceLabel || "Manual entry",
    sourceUrl: options.sourceUrl || undefined,
    servings: options.servings || undefined,
    accent,
    ingredients: ingredientDrafts.map((draft, index) => ({
      ...createIngredient(`${id}-ingredient-${index + 1}`, draft.original, {
        quantityText: draft.quantityText,
        unit: draft.unit,
        ...(draft.additionalMeasurements?.length
          ? { additionalMeasurements: draft.additionalMeasurements }
          : {}),
        alternateMeasurements: draft.alternateMeasurements,
        ingredientName: draft.ingredientName.trim(),
        preparation: draft.preparation,
        parseConfidence: draft.parseConfidence,
        parseNote: draft.parseNote,
      }),
      userEditedParse: Boolean(draft.userEditedParse || draft.isSplitCopy),
    })),
  };
}

function isExtractRecipeResponse(value: unknown): value is ExtractRecipeResponse {
  if (!value || typeof value !== "object") return false;
  const recipe = (value as Partial<ExtractRecipeResponse>).recipe;
  return Boolean(
    recipe &&
      typeof recipe.title === "string" &&
      typeof recipe.sourceLabel === "string" &&
      typeof recipe.sourceUrl === "string" &&
      Array.isArray(recipe.ingredientLines) &&
      recipe.ingredientLines.every((line) => typeof line === "string") &&
      Array.isArray(recipe.warnings) &&
      recipe.warnings.every((warning) => typeof warning === "string"),
  );
}

function buildParsedDrafts(
  ingredientLines: string[],
  existingRecipe?: Recipe,
): ParsedIngredientDraft[] {
  const existingByLine = new Map<string, ParsedIngredientDraft[]>();
  if (existingRecipe) {
    for (const item of existingRecipe.ingredients) {
      if (/\(\(|^[\d¼½¾⅓⅔⅛⅜⅝⅞]/.test(item.ingredientName.trim())) continue;
      const list = existingByLine.get(item.original) ?? [];
      list.push({
        key: `edit-${item.id}`,
        original: item.original,
        quantityText: item.quantityText,
        unit: item.unit,
        ...(item.additionalMeasurements?.length
          ? {
              additionalMeasurements: item.additionalMeasurements.map((m) => ({ ...m })),
            }
          : {}),
        alternateMeasurements: item.alternateMeasurements.map((m) => ({ ...m })),
        ingredientName: item.ingredientName,
        preparation: item.preparation,
        parseConfidence: item.parseConfidence,
        parseNote: item.parseNote,
        userEditedParse: item.userEditedParse,
      });
      existingByLine.set(item.original, list);
    }
  }

  return ingredientLines.flatMap((original, index) => {
    const preserved = existingByLine.get(original);
    if (preserved && preserved.length > 0) {
      return preserved.splice(0, preserved.length);
    }
    const parsedList = parseIngredientLines(original);
    return parsedList.map((parsed, partIndex) => ({
      key: `draft-${index}-${partIndex}-${crypto.randomUUID().slice(0, 8)}`,
      original,
      ...parsed,
      isSplitCopy: partIndex > 0,
      userEditedParse: false,
    }));
  });
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 12 12" width={12} height={12} aria-hidden="true" focusable="false">
      <path
        d="M3 3 9 9M9 3 3 9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

export type RecipeEditorModalProps = {
  editingRecipe?: Recipe;
  initialUrl?: string;
  customRecipeCount: number;
  onClose: () => void;
  onSave: (recipe: Recipe, existingRecipe?: Recipe) => void;
};

export function RecipeEditorModal({
  editingRecipe,
  initialUrl,
  customRecipeCount,
  onClose,
  onSave,
}: RecipeEditorModalProps) {
  const [step, setStep] = useState<AddRecipeStep>("source");
  const [draftUrl, setDraftUrl] = useState(
    () => initialUrl?.trim() || editingRecipe?.sourceUrl || "",
  );
  const [draftSourceUrl, setDraftSourceUrl] = useState(
    () => editingRecipe?.sourceUrl || "",
  );
  const [draftTitle, setDraftTitle] = useState(() => editingRecipe?.title || "");
  const [draftSource, setDraftSource] = useState(() =>
    editingRecipe && editingRecipe.sourceLabel !== "Manual entry"
      ? editingRecipe.sourceLabel
      : "",
  );
  const [draftServings, setDraftServings] = useState(
    () => editingRecipe?.servings || "",
  );
  const [draftIngredients, setDraftIngredients] = useState(() =>
    editingRecipe
      ? editingRecipe.ingredients.map((item) => item.original).join("\n")
      : "",
  );
  const [importStatus, setImportStatus] = useState<
    "idle" | "loading" | "success" | "error"
  >("idle");
  const [importMessage, setImportMessage] = useState("");
  const [parsedIngredientDrafts, setParsedIngredientDrafts] = useState<
    ParsedIngredientDraft[]
  >([]);
  const didAutoImportRef = useRef(false);

  const importRecipe = useCallback(async (urlToFetch: string) => {
    const url = urlToFetch.trim();
    if (!url) {
      setImportStatus("error");
      setImportMessage("Enter a recipe URL first.");
      return;
    }

    setImportStatus("loading");
    setImportMessage("Fetching structured recipe data…");

    try {
      const response = await fetch("/api/recipes/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const payload: unknown = await response.json();

      if (!response.ok) {
        const error = payload as Partial<ExtractRecipeErrorResponse>;
        throw new Error(
          typeof error.error?.message === "string"
            ? error.error.message
            : "The recipe could not be imported.",
        );
      }
      if (!isExtractRecipeResponse(payload)) {
        throw new Error("The importer returned an unexpected response.");
      }

      const { recipe } = payload;
      setDraftSourceUrl(recipe.sourceUrl);
      setDraftTitle(recipe.title);
      setDraftSource(recipe.sourceLabel);
      setDraftServings(recipe.servings ?? "");
      setDraftIngredients(recipe.ingredientLines.join("\n"));
      setImportStatus("success");
      const servingNote = recipe.servings ? ` Serves or yields: ${recipe.servings}.` : "";
      setImportMessage(
        `${recipe.ingredientLines.length} ingredient lines imported.${servingNote}${
          recipe.warnings.length ? ` ${recipe.warnings.join(" ")}` : ""
        } Add directly or review parsing below.`,
      );
    } catch (error) {
      setImportStatus("error");
      setImportMessage(
        error instanceof Error
          ? error.message
          : "The recipe could not be imported. Enter it manually instead.",
      );
    }
  }, []);

  useEffect(() => {
    if (!initialUrl?.trim() || didAutoImportRef.current) return;
    didAutoImportRef.current = true;
    const timer = window.setTimeout(() => {
      void importRecipe(initialUrl);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [importRecipe, initialUrl]);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && importStatus !== "loading") {
        onClose();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [importStatus, onClose]);

  function handleBackdropClose() {
    if (importStatus === "loading") return;
    onClose();
  }

  function reviewIngredientParsing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = draftTitle.trim();
    const { ingredientLines } = extractIngredientsFromPastedText(draftIngredients);
    if (!title || ingredientLines.length < 2) return;

    setParsedIngredientDrafts(buildParsedDrafts(ingredientLines, editingRecipe));
    setStep("parse");
  }

  function updateParsedIngredient(
    index: number,
    field: EditableParseField,
    value: string,
  ) {
    setParsedIngredientDrafts((current) =>
      current.map((draft, draftIndex) =>
        draftIndex === index
          ? {
              ...draft,
              [field]: value,
              parseConfidence: "confirmed",
              parseNote: undefined,
              userEditedParse: true,
            }
          : draft,
      ),
    );
  }

  function updateAlternateMeasurement(
    ingredientIndex: number,
    measurementIndex: number,
    field: "quantityText" | "unit",
    value: string,
  ) {
    setParsedIngredientDrafts((current) =>
      current.map((draft, draftIndex) =>
        draftIndex === ingredientIndex
          ? {
              ...draft,
              alternateMeasurements: draft.alternateMeasurements.map(
                (measurement, alternateIndex) =>
                  alternateIndex === measurementIndex
                    ? { ...measurement, [field]: value }
                    : measurement,
              ),
              parseConfidence: "confirmed",
              parseNote: undefined,
              userEditedParse: true,
            }
          : draft,
      ),
    );
  }

  function confirmParsedIngredient(index: number) {
    setParsedIngredientDrafts((current) =>
      current.map((draft, draftIndex) =>
        draftIndex === index
          ? { ...draft, parseConfidence: "confirmed", parseNote: undefined }
          : draft,
      ),
    );
  }

  function splitParsedDraftLine(index: number) {
    setParsedIngredientDrafts((current) => {
      const target = current[index];
      if (!target) return current;
      const copy: ParsedIngredientDraft = {
        key: `split-${crypto.randomUUID().slice(0, 8)}`,
        original: target.original,
        quantityText: "",
        unit: "",
        alternateMeasurements: [],
        ingredientName: "",
        preparation: target.preparation,
        parseConfidence: "suggested",
        parseNote: "Split from original line—enter the second ingredient identity.",
        isSplitCopy: true,
        userEditedParse: true,
      };
      return [
        ...current.slice(0, index),
        { ...target, userEditedParse: true },
        copy,
        ...current.slice(index + 1),
      ];
    });
  }

  function removeParsedDraftLine(index: number) {
    setParsedIngredientDrafts((current) =>
      current.length <= 2 ? current : current.filter((_, itemIndex) => itemIndex !== index),
    );
  }

  function commitParsedRecipe(drafts: ParsedIngredientDraft[]) {
    if (
      !draftTitle.trim() ||
      drafts.length < 2 ||
      drafts.some((draft) => !draft.ingredientName.trim())
    ) {
      return;
    }

    const recipe = buildCustomRecipe(
      draftTitle.trim(),
      draftSource.trim(),
      drafts,
      customRecipeCount,
      {
        existingRecipe: editingRecipe,
        sourceUrl: draftSourceUrl.trim() || undefined,
        servings: draftServings.trim() || undefined,
      },
    );

    onSave(recipe, editingRecipe);
  }

  function saveReviewedRecipe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    commitParsedRecipe(parsedIngredientDrafts);
  }

  function quickSaveRecipe() {
    const title = draftTitle.trim();
    const { ingredientLines } = extractIngredientsFromPastedText(draftIngredients);
    if (!title || ingredientLines.length < 2) return;

    const drafts = buildParsedDrafts(ingredientLines, editingRecipe);
    commitParsedRecipe(drafts);
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={handleBackdropClose}>
      <section
        className={`recipe-modal ${step === "parse" ? "recipe-modal--parse" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-recipe-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button
          className="modal-close"
          type="button"
          onClick={handleBackdropClose}
          aria-label="Close"
        >
          <CloseIcon />
        </button>
        <p className="eyebrow">
          {step === "source"
            ? editingRecipe
              ? "Edit recipe"
              : "Add recipe"
            : `Parsing review · ${parsedIngredientDrafts.length} lines`}
        </p>
        <h2 id="add-recipe-title">
          {step === "source"
            ? editingRecipe
              ? "Edit recipe"
              : "Add a recipe"
            : "Check ingredient identities"}
        </h2>
        <p className="modal-intro">
          {step === "source"
            ? "Import structured data from a public recipe URL, or paste ingredients manually."
            : "Original wording stays preserved in quotes; only the parsed identity is used for matching."}
        </p>
        {step === "source" ? (
          <>
            <div className="url-importer">
              <label htmlFor="recipe-url">
                Recipe URL <span>optional</span>
              </label>
              <div className="url-importer-row">
                <input
                  id="recipe-url"
                  type="url"
                  value={draftUrl}
                  onChange={(event) => {
                    setDraftUrl(event.target.value);
                    setDraftSourceUrl("");
                    if (importStatus !== "loading") {
                      setImportStatus("idle");
                      setImportMessage("");
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && importStatus !== "loading") {
                      event.preventDefault();
                      void importRecipe(draftUrl);
                    }
                  }}
                  placeholder="https://example.com/recipe"
                  autoFocus
                  disabled={importStatus === "loading"}
                />
                <button
                  className="import-button"
                  type="button"
                  onClick={() => void importRecipe(draftUrl)}
                  disabled={importStatus === "loading"}
                >
                  {importStatus === "loading" ? "Importing…" : "Import recipe"}
                </button>
              </div>
              {importMessage ? (
                <p className={`import-message import-message--${importStatus}`} aria-live="polite">
                  {importMessage}
                </p>
              ) : null}
            </div>
            <div className="form-divider">
              <span>Review or enter manually</span>
            </div>
            <form onSubmit={reviewIngredientParsing}>
              <label>
                Recipe name
                <input
                  name="title"
                  required
                  value={draftTitle}
                  onChange={(event) => setDraftTitle(event.target.value)}
                  placeholder="e.g. Weekend version"
                />
              </label>
              <div className="modal-meta-grid">
                <label>
                  Source label <span>optional</span>
                  <input
                    name="source"
                    value={draftSource}
                    onChange={(event) => setDraftSource(event.target.value)}
                    placeholder="Book, person, or website"
                  />
                </label>
                <label>
                  Yield / servings <span>optional</span>
                  <input
                    name="servings"
                    value={draftServings}
                    onChange={(event) => setDraftServings(event.target.value)}
                    placeholder="e.g. 16 cookies"
                  />
                </label>
              </div>
              <label>
                Ingredients <span>one per line</span>
                <textarea
                  name="ingredients"
                  required
                  rows={9}
                  value={draftIngredients}
                  onChange={(event) => setDraftIngredients(event.target.value)}
                  placeholder={
                    "2 cups all-purpose flour\n1 tsp baking soda\n1 cup brown sugar\n225 g butter, softened\n2 large eggs\n200 g dark chocolate chunks"
                  }
                />
              </label>
              <div className="modal-actions">
                <button type="button" onClick={handleBackdropClose}>
                  Cancel
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={
                    !draftTitle.trim() ||
                    extractIngredientsFromPastedText(draftIngredients).ingredientLines.length < 2
                  }
                  onClick={quickSaveRecipe}
                >
                  {editingRecipe ? "Save directly" : "Add directly"}
                </button>
                <button className="primary-button" type="submit">
                  Review ingredient parsing
                </button>
              </div>
            </form>
          </>
        ) : (
          <form className="parse-review-form" onSubmit={saveReviewedRecipe}>
            <div className="parse-review-summary">
              <span>
                <strong>
                  {
                    parsedIngredientDrafts.filter(
                      (draft) => draft.parseConfidence === "suggested",
                    ).length
                  }
                </strong>
                need attention
              </span>
              <p>
                Editing any field confirms that row. Use “Split line” for composite lines like “1 egg + 1 egg yolk”.
              </p>
            </div>
            <div className="parse-review-list">
              {parsedIngredientDrafts.map((draft, index) => (
                <section
                  className={`parse-review-item ${
                    draft.parseConfidence === "suggested" ? "needs-review" : ""
                  }`}
                  key={draft.key}
                >
                  <div className="parse-source-line">
                    <span>Line {index + 1}</span>
                    <strong>{draft.original}</strong>
                    <div className="parse-line-controls">
                      <button
                        className="parse-split-button"
                        type="button"
                        onClick={() => splitParsedDraftLine(index)}
                        aria-label={`Split line ${index + 1}`}
                      >
                        Split line
                      </button>
                      {draft.isSplitCopy && parsedIngredientDrafts.length > 2 ? (
                        <button
                          className="parse-split-button"
                          type="button"
                          onClick={() => removeParsedDraftLine(index)}
                          aria-label={`Remove split line ${index + 1}`}
                        >
                          Remove
                        </button>
                      ) : null}
                      {draft.parseConfidence === "suggested" ? (
                        <button
                          className="parse-confirm-button"
                          type="button"
                          onClick={() => confirmParsedIngredient(index)}
                        >
                          Looks right
                        </button>
                      ) : (
                        <small>Parsed</small>
                      )}
                    </div>
                  </div>
                  {draft.parseNote ? <p className="parse-note">{draft.parseNote}</p> : null}
                  <div className="parse-fields">
                    <div className="parse-measurements-row">
                      <div className="parse-measurement-pair">
                        <label>
                          Quantity
                          <input
                            aria-label={`Quantity ${index + 1}`}
                            value={draft.quantityText}
                            onChange={(event) =>
                              updateParsedIngredient(index, "quantityText", event.target.value)
                            }
                          />
                        </label>
                        <label>
                          Unit
                          <input
                            aria-label={`Unit ${index + 1}`}
                            value={draft.unit}
                            onChange={(event) =>
                              updateParsedIngredient(index, "unit", event.target.value)
                            }
                          />
                        </label>
                      </div>
                      {draft.alternateMeasurements.map((measurement, measurementIndex) => (
                        <div
                          className="parse-measurement-pair parse-measurement-pair--alt"
                          key={`${draft.key}-measurement-${measurementIndex}`}
                        >
                          <label>
                            {draft.alternateMeasurements.length > 1
                              ? `Alt. qty ${measurementIndex + 1}`
                              : "Alt. quantity"}
                            <input
                              aria-label={`Alternate quantity ${index + 1}.${measurementIndex + 1}`}
                              value={measurement.quantityText}
                              onChange={(event) =>
                                updateAlternateMeasurement(
                                  index,
                                  measurementIndex,
                                  "quantityText",
                                  event.target.value,
                                )
                              }
                            />
                          </label>
                          <label>
                            {draft.alternateMeasurements.length > 1
                              ? `Alt. unit ${measurementIndex + 1}`
                              : "Alt. unit"}
                            <input
                              aria-label={`Alternate unit ${index + 1}.${measurementIndex + 1}`}
                              value={measurement.unit}
                              onChange={(event) =>
                                updateAlternateMeasurement(
                                  index,
                                  measurementIndex,
                                  "unit",
                                  event.target.value,
                                )
                              }
                            />
                          </label>
                        </div>
                      ))}
                    </div>
                    <div className="parse-identity-row">
                      <label className="parse-identity-field">
                        <span className="parse-field-heading">
                          Ingredient identity <small>used for comparison</small>
                        </span>
                        <input
                          aria-label={`Ingredient identity ${index + 1}`}
                          required
                          value={draft.ingredientName}
                          onChange={(event) =>
                            updateParsedIngredient(index, "ingredientName", event.target.value)
                          }
                        />
                      </label>
                      <label>
                        Prep / notes
                        <input
                          aria-label={`Prep / notes ${index + 1}`}
                          value={draft.preparation}
                          onChange={(event) =>
                            updateParsedIngredient(index, "preparation", event.target.value)
                          }
                        />
                      </label>
                    </div>
                  </div>
                </section>
              ))}
            </div>
            <div className="modal-actions parse-review-actions">
              <button type="button" onClick={() => setStep("source")}>
                ← Edit source list
              </button>
              <button className="primary-button" type="submit">
                {editingRecipe ? "Save recipe changes" : "Add to comparison"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
