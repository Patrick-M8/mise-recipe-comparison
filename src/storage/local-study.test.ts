import { describe, expect, it } from "vitest";
import { parseStoredStudy } from "./local-study";

describe("parseStoredStudy", () => {
  it("migrates version 1 ingredients through the current parser", () => {
    const stored = JSON.stringify({
      version: 1,
      customRecipes: [
        {
          id: "custom-1",
          title: "Legacy recipe",
          sourceLabel: "Manual",
          accent: "#000000",
          ingredients: [
            {
              id: "ingredient-1",
              original: "225 g all-purpose flour",
              normalizedName: "225 g all-purpose flour",
              groupKey: "225-g-all-purpose-flour",
              groupLabel: "225 g all-purpose flour",
              confidence: "confirmed",
            },
          ],
        },
      ],
      selectedRecipeIds: ["sample-1", "custom-1"],
      confirmedGroupIds: [],
      splitIngredientIds: [],
    });

    const migrated = parseStoredStudy(stored);
    expect(migrated?.version).toBe(10);
    expect(migrated?.studyTitle).toBe("Chocolate chip cookies");
    expect(migrated?.includeSampleRecipes).toBe(true);
    expect(migrated?.customRecipes[0].ingredients[0]).toMatchObject({
      original: "225 g all-purpose flour",
      quantityText: "225",
      unit: "g",
      alternateMeasurements: [],
      ingredientName: "all-purpose flour",
      groupKey: "all-purpose-flour",
    });
  });

  it("migrates the version 3 single alternate measurement into a list", () => {
    const stored = JSON.stringify({
      version: 3,
      customRecipes: [
        {
          id: "custom-3",
          title: "Version 3 recipe",
          sourceLabel: "Fixture",
          accent: "#000000",
          ingredients: [
            {
              id: "ingredient-3",
              original: "2 cups (240g) flour",
              quantityText: "2",
              unit: "cups",
              alternateQuantityText: "240",
              alternateUnit: "g",
              ingredientName: "flour",
              preparation: "",
              parseConfidence: "confirmed",
              normalizedName: "flour",
              groupKey: "flour",
              groupLabel: "flour",
              confidence: "confirmed",
            },
          ],
        },
      ],
      selectedRecipeIds: ["sample-1", "custom-3"],
      confirmedGroupIds: [],
      splitIngredientIds: [],
    });

    expect(parseStoredStudy(stored)?.customRecipes[0].ingredients[0]).toMatchObject({
      alternateMeasurements: [{ quantityText: "240", unit: "g" }],
    });
  });

  it("migrates version 4 keep-together decisions as exact local decisions", () => {
    const stored = JSON.stringify({
      version: 4,
      customRecipes: [],
      selectedRecipeIds: ["classic", "brown-butter"],
      confirmedGroupIds: ["butter"],
      splitIngredientIds: [],
    });

    expect(parseStoredStudy(stored)).toMatchObject({
      version: 10,
      studyTitle: "Chocolate chip cookies",
      includeSampleRecipes: true,
      matchDecisions: [{ groupId: "butter", relationship: "same" }],
      distinctionOverrides: {},
      ingredientGroupOverrides: {},
      groupLabelOverrides: {},
      confirmedParsedIngredientIds: [],
      weightOverrides: {},
    });
  });

  it("migrates version 5 studies into version 10", () => {
    const stored = JSON.stringify({
      version: 5,
      customRecipes: [],
      selectedRecipeIds: ["classic", "brown-butter"],
      matchDecisions: [{ groupId: "butter", relationship: "variant" }],
      distinctionOverrides: {
        "brown-butter-ingredient-4": [
          { key: "browned", label: "Browned", kind: "technique" },
        ],
      },
      splitIngredientIds: [],
    });

    expect(parseStoredStudy(stored)).toMatchObject({
      version: 10,
      studyTitle: "Chocolate chip cookies",
      includeSampleRecipes: true,
      matchDecisions: [{ groupId: "butter", relationship: "variant" }],
      distinctionOverrides: {
        "brown-butter-ingredient-4": [
          { key: "browned", label: "Browned", kind: "technique" },
        ],
      },
      ingredientGroupOverrides: {},
      groupLabelOverrides: {},
      confirmedParsedIngredientIds: [],
      weightOverrides: {},
    });
  });

  it("migrates version 6/7 studies, re-parses double parens, and drops stale empty distinction overrides", () => {
    const stored = JSON.stringify({
      version: 7,
      studyTitle: "Weeknight pasta",
      includeSampleRecipes: false,
      customRecipes: [
        {
          id: "custom-1",
          title: "Imported cookies",
          sourceLabel: "example.com",
          sourceUrl: "https://example.com/cookies",
          servings: "12 cookies",
          accent: "#a45d66",
          ingredients: [
            {
              id: "custom-1-ingredient-1",
              original: "2 cups semisweet chocolate chips ((12oz))",
              quantityText: "2",
              unit: "cups",
              alternateMeasurements: [],
              ingredientName: "semisweet chocolate chips ((12oz))",
              preparation: "",
              parseConfidence: "confirmed",
              normalizedName: "semisweet chocolate chips ((12oz))",
              groupKey: "semisweet-chocolate-chips-12oz",
              groupLabel: "semisweet chocolate chips ((12oz))",
              confidence: "confirmed",
              distinctions: [],
            },
          ],
        },
      ],
      selectedRecipeIds: ["custom-1"],
      matchDecisions: [],
      distinctionOverrides: {
        "custom-1-ingredient-1": [{ key: "custom-1", label: "", kind: "other" }],
      },
      splitIngredientIds: [],
      ingredientGroupOverrides: {},
    });

    const migrated = parseStoredStudy(stored);
    expect(migrated).toMatchObject({
      version: 10,
      studyTitle: "Weeknight pasta",
      includeSampleRecipes: false,
      selectedRecipeIds: ["custom-1"],
      distinctionOverrides: {},
      groupLabelOverrides: {},
      confirmedParsedIngredientIds: [],
      weightOverrides: {},
    });
    expect(migrated?.customRecipes[0].ingredients[0]).toMatchObject({
      ingredientName: "semisweet chocolate chips",
      groupKey: "chocolate",
      alternateMeasurements: [{ quantityText: "12", unit: "oz" }],
      distinctions: [
        { key: "semisweet", label: "Semisweet", kind: "variety" },
        { key: "chips", label: "Chips", kind: "form" },
      ],
    });
  });

  it("migrates version 9 studies and validates version 10 groupLabelOverrides and weightOverrides", () => {
    const validV9 = JSON.stringify({
      version: 9,
      studyTitle: "Cookies",
      includeSampleRecipes: true,
      customRecipes: [],
      selectedRecipeIds: ["classic", "brown-butter"],
      matchDecisions: [],
      distinctionOverrides: {},
      splitIngredientIds: [],
      ingredientGroupOverrides: {},
      confirmedParsedIngredientIds: [],
      weightOverrides: { "classic-ingredient-1": 280 },
    });
    expect(parseStoredStudy(validV9)).toMatchObject({
      version: 10,
      groupLabelOverrides: {},
      weightOverrides: { "classic-ingredient-1": 280 },
    });

    const validV10 = JSON.stringify({
      version: 10,
      studyTitle: "Cookies",
      includeSampleRecipes: true,
      customRecipes: [],
      selectedRecipeIds: ["classic", "brown-butter"],
      matchDecisions: [],
      distinctionOverrides: {},
      splitIngredientIds: [],
      ingredientGroupOverrides: {},
      groupLabelOverrides: { "all-purpose-flour": "Base flour" },
      confirmedParsedIngredientIds: [],
      weightOverrides: { "classic-ingredient-1": 280 },
    });
    expect(parseStoredStudy(validV10)?.groupLabelOverrides).toEqual({
      "all-purpose-flour": "Base flour",
    });
    expect(parseStoredStudy('{"version":10,"customRecipes":"bad"}')).toBeNull();

    // Re-normalizes saved v10 ingredients on load so newly added aliases (e.g. sweetcorn -> corn,
    // chopped fresh root ginger -> fresh-ginger) take effect without deleting & re-importing.
    const staleV10 = JSON.stringify({
      version: 10,
      studyTitle: "Soup",
      includeSampleRecipes: false,
      customRecipes: [
        {
          id: "bbc-1",
          title: "Chicken noodle soup",
          sourceLabel: "bbcgoodfood.com",
          accent: "#2c4d3f",
          ingredients: [
            {
              id: "bbc-1-1",
              original: "2 tbsp sweetcorn, canned or frozen",
              quantityText: "2",
              unit: "tbsp",
              alternateMeasurements: [],
              ingredientName: "sweetcorn",
              preparation: "canned or frozen",
              parseConfidence: "confirmed",
              normalizedName: "sweetcorn",
              groupKey: "sweetcorn",
              groupLabel: "Sweetcorn",
              confidence: "confirmed",
              distinctions: [],
            },
            {
              id: "bbc-1-2",
              original: "1 tsp chopped fresh root ginger",
              quantityText: "1",
              unit: "tsp",
              alternateMeasurements: [],
              ingredientName: "chopped fresh root ginger",
              preparation: "",
              parseConfidence: "confirmed",
              normalizedName: "chopped fresh root ginger",
              groupKey: "chopped-fresh-root-ginger",
              groupLabel: "Chopped Fresh Root Ginger",
              confidence: "confirmed",
              distinctions: [],
            },
          ],
        },
      ],
      selectedRecipeIds: ["bbc-1"],
      matchDecisions: [],
      distinctionOverrides: {},
      splitIngredientIds: [],
      ingredientGroupOverrides: {},
      groupLabelOverrides: {},
      confirmedParsedIngredientIds: [],
      weightOverrides: {},
    });
    const refreshed = parseStoredStudy(staleV10);
    expect(refreshed?.customRecipes[0].ingredients[0].groupKey).toBe("corn");
    expect(refreshed?.customRecipes[0].ingredients[1].groupKey).toBe("fresh-ginger");
  });

  it("auto-reparses untouched imported rows when parser rules improve while strictly preserving manual user edits", () => {
    const stored = JSON.stringify({
      version: 10,
      studyTitle: "Tantanmen",
      includeSampleRecipes: false,
      customRecipes: [
        {
          id: "tan-1",
          title: "Saved Ramen",
          sourceLabel: "example.com",
          accent: "#2c4d3f",
          ingredients: [
            // Legacy v10 row where "servings" was stuck in ingredientName
            {
              id: "tan-1-1",
              original: "2 servings fresh ramen noodles",
              quantityText: "2",
              unit: "",
              alternateMeasurements: [],
              ingredientName: "servings fresh ramen noodles",
              preparation: "",
              parseConfidence: "confirmed",
              normalizedName: "servings fresh ramen noodles",
              groupKey: "servings-fresh-ramen-noodle",
              groupLabel: "Servings Fresh Ramen Noodles",
              confidence: "confirmed",
              distinctions: [],
            },
            // Explicitly untouched import (`userEditedParse: false`)
            {
              id: "tan-1-2",
              original: "1 14-oz can diced tomatoes",
              quantityText: "1",
              unit: "",
              alternateMeasurements: [],
              ingredientName: "14-oz can diced tomatoes",
              preparation: "",
              parseConfidence: "confirmed",
              userEditedParse: false,
              normalizedName: "14-oz can diced tomatoes",
              groupKey: "14-oz-can-diced-tomato",
              groupLabel: "14-oz Can Diced Tomatoes",
              confidence: "confirmed",
              distinctions: [],
            },
            // User manually edited this parse (`userEditedParse: true`) — MUST NOT be overwritten!
            {
              id: "tan-1-3",
              original: "3/4 cup (150g) packed light or dark brown sugar",
              quantityText: "3/4",
              unit: "cup",
              alternateMeasurements: [{ quantityText: "150", unit: "g" }],
              ingredientName: "dark brown sugar",
              preparation: "packed",
              parseConfidence: "confirmed",
              userEditedParse: true,
              normalizedName: "dark brown sugar",
              groupKey: "brown-sugar",
              groupLabel: "Brown Sugar",
              confidence: "confirmed",
              distinctions: [],
            },
          ],
        },
      ],
      selectedRecipeIds: ["tan-1"],
      matchDecisions: [],
      distinctionOverrides: {},
      splitIngredientIds: [],
      ingredientGroupOverrides: {},
      groupLabelOverrides: {},
      confirmedParsedIngredientIds: [],
      weightOverrides: {},
    });

    const upgraded = parseStoredStudy(stored);
    const items = upgraded?.customRecipes[0].ingredients ?? [];
    expect(items[0]).toMatchObject({
      quantityText: "2",
      unit: "servings",
      ingredientName: "fresh ramen noodles",
      groupKey: "ramen-noodles",
      userEditedParse: false,
    });
    expect(items[1]).toMatchObject({
      quantityText: "1 (14-oz)",
      unit: "can",
      ingredientName: "diced tomatoes",
      groupKey: "canned-tomatoes",
      userEditedParse: false,
    });
    expect(items[2]).toMatchObject({
      ingredientName: "dark brown sugar",
      userEditedParse: true,
    });
  });
});
