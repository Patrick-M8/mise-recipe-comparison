import { describe, expect, it } from "vitest";
import { createIngredient } from "./ingredient-normalization";
import {
  collectMergeGroupOverrides,
  compareRecipes,
  hasNaturalAutoGroupOverlap,
  matchesIngredientFilter,
  parseIngredientFilterTerms,
} from "./comparison";
import type { Recipe } from "./recipe";

function recipe(id: string, names: string[]): Recipe {
  return {
    id,
    title: id,
    sourceLabel: "test",
    accent: "#000000",
    ingredients: names.map((name, index) => createIngredient(`${id}-${index}`, name)),
  };
}

describe("compareRecipes", () => {
  const recipes = [
    recipe("one", ["All-purpose flour", "Caster sugar", "Tahini"]),
    recipe("two", ["All purpose flour", "Granulated sugar", "Milk"]),
    recipe("three", ["All-purpose flour", "Brown sugar"]),
  ];

  it("classifies common, shared, and unique groups by selected recipe membership", () => {
    const groups = compareRecipes(recipes, ["one", "two", "three"]);
    expect(groups.find((group) => group.id === "all-purpose-flour")?.kind).toBe("common");
    expect(groups.find((group) => group.id === "granulated-sugar")?.kind).toBe("shared");
    expect(groups.find((group) => group.id === "tahini")?.kind).toBe("unique");
  });

  it("marks a group suggested when a proposed alias participates", () => {
    const groups = compareRecipes(recipes, ["one", "two"]);
    const sugar = groups.find((group) => group.id === "granulated-sugar");
    expect(sugar?.confidence).toBe("suggested");
    expect(sugar?.reviewReasons).toContain("match");
  });

  it("compares parsed identity rather than quantity or unit", () => {
    const measuredRecipes = [
      recipe("metric", ["225 g all-purpose flour"]),
      recipe("volume", ["2 cups all-purpose flour"]),
    ];
    const flour = compareRecipes(measuredRecipes, ["metric", "volume"]).find(
      (group) => group.id === "all-purpose-flour",
    );
    expect(flour?.kind).toBe("common");
  });

  it("keeps a family common while summarizing a browned technique variant", () => {
    const butterRecipes = [
      recipe("plain", ["Butter"]),
      recipe("unsalted-one", ["Unsalted butter"]),
      recipe("unsalted-two", ["Unsalted butter"]),
      recipe("browned", ["Browned butter"]),
    ];
    const butter = compareRecipes(
      butterRecipes,
      butterRecipes.map((candidate) => candidate.id),
    ).find((group) => group.id === "butter");

    expect(butter?.kind).toBe("common");
    expect(butter?.recipeCount).toBe(4);
    expect(butter?.relationship).toBe("variant");
    expect(butter?.relationshipConfidence).toBe("suggested");
    expect(butter?.distinctionSummaries).toContainEqual({
      kind: "technique",
      options: [
        {
          key: "browned",
          label: "Browned",
          recipeCount: 1,
          recipeIds: ["browned"],
        },
      ],
      unspecifiedRecipeCount: 3,
    });
  });

  it("confirms a related variant without hiding the distinction", () => {
    const butterRecipes = [
      recipe("plain", ["Butter"]),
      recipe("browned", ["Browned butter"]),
    ];
    const butter = compareRecipes(butterRecipes, ["plain", "browned"], {
      matchDecisions: new Map([["butter", "variant"]]),
    }).find((group) => group.id === "butter");

    expect(butter?.relationship).toBe("variant");
    expect(butter?.relationshipConfidence).toBe("confirmed");
    expect(butter?.confidence).toBe("confirmed");
    expect(butter?.reviewReasons).not.toContain("match");
    expect(butter?.distinctionSummaries[0].options[0].label).toBe("Browned");
  });

  it("shows a confirmed preparation variation without changing family coverage", () => {
    const butterRecipes = [
      recipe("plain", ["1 cup butter"]),
      recipe("melted", ["1 cup butter, melted"]),
    ];
    const butter = compareRecipes(butterRecipes, ["plain", "melted"]).find(
      (group) => group.id === "butter",
    );

    expect(butter?.kind).toBe("common");
    expect(butter?.confidence).toBe("confirmed");
    expect(butter?.relationship).toBe("variant");
    expect(butter?.distinctionSummaries).toContainEqual({
      kind: "preparation",
      options: [
        {
          key: "melted",
          label: "Melted",
          recipeCount: 1,
          recipeIds: ["melted"],
        },
      ],
      unspecifiedRecipeCount: 1,
    });
  });

  it("does not imply a family variation when only one recipe contains the family", () => {
    const butterRecipes = [
      recipe("browned", ["Browned butter"]),
      recipe("without-butter", ["Coconut oil"]),
    ];
    const butter = compareRecipes(
      butterRecipes,
      butterRecipes.map((candidate) => candidate.id),
    ).find((group) => group.id === "butter");

    expect(butter?.kind).toBe("unique");
    expect(butter?.relationship).toBe("same");
  });

  it("can treat source terms as the same ingredient without changing global rules", () => {
    const butterRecipes = [
      recipe("plain", ["Butter"]),
      recipe("browned", ["Browned butter"]),
    ];
    const butter = compareRecipes(butterRecipes, ["plain", "browned"], {
      matchDecisions: new Map([["butter", "same"]]),
    }).find((group) => group.id === "butter");

    expect(butter?.relationship).toBe("same");
    expect(butter?.relationshipDecision).toBe("same");
    expect(butter?.distinctionSummaries[0].options[0].label).toBe("Browned");
    expect(butterRecipes[1].ingredients[0].distinctions).toHaveLength(1);
  });

  it("keeps an uncertain parse yellow even when it is unique", () => {
    const parsedRecipes = [
      recipe("one", ["1 (14 ounce) can diced tomatoes", "Salt"]),
      recipe("two", ["Fresh tomatoes", "Salt"]),
    ];
    const packagedTomatoes = compareRecipes(parsedRecipes, ["one", "two"]).find(
      (group) => group.occurrences[0]?.ingredient.id === "one-0",
    );
    expect(packagedTomatoes?.confidence).toBe("suggested");
    expect(packagedTomatoes?.reviewReasons).toEqual(["parse"]);
  });

  it("honors a local split without changing global rules", () => {
    const splitIngredientId = recipes[0].ingredients[1].id;
    const groups = compareRecipes(recipes, ["one", "two"], {
      splitIngredientIds: new Set([splitIngredientId]),
    });

    const splitGroup = groups.find((group) => group.id === `split:${splitIngredientId}`);
    expect(splitGroup?.kind).toBe("unique");
    expect(splitGroup?.label).toBe("Caster Sugar");
    expect(splitGroup?.wasSplit).toBe(true);
    expect(splitGroup?.defaultGroupLabel).toBe("Granulated Sugar");
    expect(groups.find((group) => group.id === "granulated-sugar")?.kind).toBe("unique");
  });

  it("supports locally merging distinct ingredients into a chosen group", () => {
    const customRecipes = [
      recipe("a", ["Tahini", "Salt"]),
      recipe("b", ["Sesame paste", "Salt"]),
    ];
    const sesamePasteId = customRecipes[1].ingredients[0].id;
    const groups = compareRecipes(customRecipes, ["a", "b"], {
      ingredientGroupOverrides: {
        [sesamePasteId]: { groupKey: "tahini", groupLabel: "Tahini" },
      },
    });

    const tahini = groups.find((group) => group.id === "tahini");
    expect(tahini?.kind).toBe("common");
    expect(tahini?.recipeCount).toBe(2);
    expect(tahini?.label).toBe("Tahini");
    expect(tahini?.isManuallyMerged).toBe(true);
    expect(groups.find((group) => group.id === "sesame-paste")).toBeUndefined();
  });

  it("clears parse review warnings locally via confirmedParsedIngredientIds", () => {
    const parsedRecipes = [
      recipe("one", ["Chopped dark chocolate", "Salt"]),
      recipe("two", ["Bittersweet chocolate", "Salt"]),
    ];
    const before = compareRecipes(parsedRecipes, ["one", "two"]).find(
      (group) => group.id === "chocolate",
    );
    expect(before?.reviewReasons).toEqual(["parse", "match"]);

    const after = compareRecipes(parsedRecipes, ["one", "two"], {
      confirmedParsedIngredientIds: new Set(["one-0"]),
      matchDecisions: new Map([["chocolate", "variant"]]),
    }).find((group) => group.id === "chocolate");
    expect(after?.confidence).toBe("confirmed");
    expect(after?.reviewReasons).toEqual([]);
  });

  it("applies custom groupLabelOverrides without altering source ingredient wording", () => {
    const groups = compareRecipes(recipes, ["one", "two"], {
      groupLabelOverrides: {
        "all-purpose-flour": "Base flour",
      },
    });
    const flour = groups.find((group) => group.id === "all-purpose-flour");
    expect(flour?.label).toBe("Base flour");
    expect(flour?.occurrences.map((item) => item.ingredient.original)).toEqual([
      "All-purpose flour",
      "All purpose flour",
    ]);
  });

  it("auto-suggests merges for high-overlap spelling variants and head-noun subsets while blocking unsafe merges", () => {
    const overlapRecipes: Recipe[] = [
      {
        id: "r1",
        title: "Recipe 1",
        sourceLabel: "Test",
        accent: "#111111",
        ingredients: [
          createIngredient("r1-1", "1 cup semi-sweet baking morsels"),
          createIngredient("r1-2", "1 tsp espresso powder"),
          createIngredient("r1-3", "1/2 cup pecans"),
          createIngredient("r1-4", "1 egg yolk"),
          createIngredient("r1-5", "1 cup chocolate chips"),
          createIngredient("r1-6", "1 cup butter"),
          createIngredient("r1-7", "1 tsp paprika"),
          createIngredient("r1-8", "1 cup granulated sugar"),
        ],
      },
      {
        id: "r2",
        title: "Recipe 2",
        sourceLabel: "Test",
        accent: "#222222",
        ingredients: [
          createIngredient("r2-1", "1 cup semisweet baking morsels"),
          createIngredient("r2-2", "1 tsp instant espresso powder"),
          createIngredient("r2-3", "1/2 cup toasted pecans"),
          createIngredient("r2-4", "1 yolk"),
          createIngredient("r2-5", "1 cup white chocolate chips"),
          createIngredient("r2-6", "1 cup peanut butter"),
          createIngredient("r2-7", "1 tsp smoked paprika"),
          createIngredient("r2-8", "1 cup brown sugar"),
        ],
      },
    ];

    const groups = compareRecipes(overlapRecipes, ["r1", "r2"]);

    // Positive: hyphenation/spelling variant auto-merged with suggested review flag.
    const morsels = groups.find((g) => g.occurrences.some((o) => o.ingredient.id === "r1-1"));
    expect(morsels?.occurrences.map((o) => o.ingredient.id).sort()).toEqual(["r1-1", "r2-1"]);
    expect(morsels?.confidence).toBe("suggested");
    expect(morsels?.autoMergeReason).toContain("Spelling");

    // Positive: 2/3 head-noun subset ("espresso powder" ↔ "instant espresso powder").
    const espresso = groups.find((g) => g.occurrences.some((o) => o.ingredient.id === "r1-2"));
    expect(espresso?.occurrences.map((o) => o.ingredient.id).sort()).toEqual(["r1-2", "r2-2"]);
    expect(espresso?.confidence).toBe("suggested");
    expect(espresso?.autoMergeReason).toContain("High word overlap");

    // Positive: specific non-generic 1/2 subset ("pecans" ↔ "toasted pecans").
    const pecans = groups.find((g) => g.occurrences.some((o) => o.ingredient.id === "r1-3"));
    expect(pecans?.occurrences.map((o) => o.ingredient.id).sort()).toEqual(["r1-3", "r2-3"]);
    expect(pecans?.confidence).toBe("suggested");

    // Positive: "egg yolk" ↔ "yolk" grouped under Egg yolk as suggested.
    const yolk = groups.find((g) => g.id === "egg-yolk");
    expect(yolk?.occurrences.map((o) => o.ingredient.id).sort()).toEqual(["r1-4", "r2-4"]);
    expect(yolk?.confidence).toBe("suggested");

    // Negative guards: protected/distinct ingredients must NEVER auto-merge!
    const chocolate = groups.find((g) => g.occurrences.some((o) => o.ingredient.id === "r1-5"));
    expect(chocolate?.occurrences.map((o) => o.ingredient.id)).toEqual(["r1-5"]);

    const butter = groups.find((g) => g.occurrences.some((o) => o.ingredient.id === "r1-6"));
    expect(butter?.occurrences.map((o) => o.ingredient.id)).toEqual(["r1-6"]);

    const paprika = groups.find((g) => g.occurrences.some((o) => o.ingredient.id === "r1-7"));
    expect(paprika?.occurrences.map((o) => o.ingredient.id)).toEqual(["r1-7"]);

    const granSugar = groups.find((g) => g.occurrences.some((o) => o.ingredient.id === "r1-8"));
    expect(granSugar?.occurrences.map((o) => o.ingredient.id)).toEqual(["r1-8"]);

    // Splitting an auto-merged suggestion keeps them separate.
    const afterSplit = compareRecipes(overlapRecipes, ["r1", "r2"], {
      splitIngredientIds: new Set(["r1-2", "r2-2"]),
    });
    const splitEspresso = afterSplit.filter(
      (g) =>
        g.occurrences.some((o) => o.ingredient.id === "r1-2") ||
        g.occurrences.some((o) => o.ingredient.id === "r2-2"),
    );
    expect(splitEspresso).toHaveLength(2);
  });

  it("supports boolean OR ingredient filtering with punctuation separators", () => {
    expect(parseIngredientFilterTerms("Flour, Sugar, CHocolate, Butter")).toEqual([
      "flour",
      "sugar",
      "chocolate",
      "butter",
    ]);
    expect(parseIngredientFilterTerms("Flour + Butter")).toEqual(["flour", "butter"]);
    expect(parseIngredientFilterTerms("Flour; Butter | Salt")).toEqual([
      "flour",
      "butter",
      "salt",
    ]);

    const demoGroups = compareRecipes(
      [
        recipe("a", ["All-purpose flour", "Brown sugar", "Unsalted butter", "Salt"]),
        recipe("b", ["All-purpose flour", "Granulated sugar", "Unsalted butter", "Salt"]),
      ],
      ["a", "b"],
    );

    const commaFiltered = demoGroups.filter((group) =>
      matchesIngredientFilter(group, "Flour, Butter"),
    );
    expect(commaFiltered.map((group) => group.id).sort()).toEqual([
      "all-purpose-flour",
      "butter",
    ]);

    // Word-boundary prefix match ensures "Salt" does not falsely match "Unsalted butter".
    const plusFiltered = demoGroups.filter((group) =>
      matchesIngredientFilter(group, "Brown sugar + Salt"),
    );
    expect(plusFiltered.map((group) => group.id).sort()).toEqual([
      "brown-sugar",
      "salt",
    ]);
  });

  it("preserves previously auto-merged occurrences when merging a third row into a high-overlap group", () => {
    const recipes: Recipe[] = [
      recipe("a", ["2 cups handmade udon strips"]),
      recipe("b", ["2 cups fresh handmade udon strips"]),
      recipe("c", ["200 g Udon-Streifen"]),
    ];

    const initial = compareRecipes(recipes, ["a", "b", "c"]);
    const autoMerged = initial.find((g) => g.recipeCount === 2);
    const thirdRow = initial.find((g) => g.id === "udon-streifen");
    expect(autoMerged?.autoMergeReason).toBeTruthy();
    expect(thirdRow).toBeDefined();

    // Dragging the third row onto the auto-merged group pins all non-native occurrences.
    const overrides = collectMergeGroupOverrides(
      [thirdRow!, autoMerged!],
      autoMerged!,
      autoMerged!.id,
      {},
    );
    const afterMerge = compareRecipes(recipes, ["a", "b", "c"], {
      ingredientGroupOverrides: overrides,
    });
    expect(afterMerge).toHaveLength(1);
    expect(afterMerge[0].kind).toBe("common");
    expect(afterMerge[0].recipeCount).toBe(3);
    expect(hasNaturalAutoGroupOverlap(afterMerge[0].occurrences)).toBe(true);

    // Negative check: unrelated manually merged items report no natural overlap.
    const unrelated = compareRecipes(
      [recipe("a", ["1 tbsp olive oil"]), recipe("b", ["1 cup flour"])],
      ["a", "b"],
    );
    expect(
      hasNaturalAutoGroupOverlap(unrelated.flatMap((g) => g.occurrences)),
    ).toBe(false);
  });
});
