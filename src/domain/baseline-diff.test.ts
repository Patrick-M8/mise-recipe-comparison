import { describe, expect, it } from "vitest";
import {
  computeBaselineCellDiff,
  formatRatioDelta,
  groupMatchesCompositionBucket,
} from "./baseline-diff";
import { compareRecipes } from "./comparison";
import { createIngredient } from "./ingredient-normalization";
import type { Recipe } from "./recipe";

function makeRecipe(id: string, lines: readonly string[]): Recipe {
  return {
    id,
    title: id,
    sourceLabel: "Test",
    accent: "#2c4d3f",
    ingredients: lines.map((line, index) =>
      createIngredient(`${id}-ingredient-${index + 1}`, line),
    ),
  };
}

describe("baseline-diff", () => {
  const testRecipes: Recipe[] = [
    makeRecipe("classic", [
      "1 tsp baking soda",
      "225 g unsalted butter, softened",
    ]),
    makeRecipe("brown-butter", [
      "1 tsp bicarbonate of soda",
      "225 g browned butter",
    ]),
    makeRecipe("tahini", [
      "3/4 tsp baking soda",
      "115 g butter, softened",
      "120 g tahini",
    ]),
  ];
  const groups = compareRecipes(testRecipes, ["classic", "brown-butter", "tahini"]);

  it("classifies identical, variant, added, and omitted cells relative to the pinned baseline", () => {
    const bakingSoda = groups.find((group) => group.id === "baking-soda")!;
    const butter = groups.find((group) => group.id === "butter")!;
    const tahini = groups.find((group) => group.id === "tahini")!;

    // Baseline cell itself
    expect(computeBaselineCellDiff(butter, "classic", "classic").kind).toBe("baseline");

    // Confirmed same staple ("Baking soda" vs "Bicarbonate of soda") -> Same
    expect(computeBaselineCellDiff(bakingSoda, "classic", "brown-butter")).toMatchObject({
      kind: "same",
      summary: "Same",
    });

    // Variant butter ("Unsalted" -> "Browned") -> Changed
    expect(computeBaselineCellDiff(butter, "classic", "brown-butter")).toMatchObject({
      kind: "changed",
      baselineTerm: "Unsalted",
      recipeTerm: "Browned",
    });

    // Ingredient added relative to classic ("Tahini") -> Added
    expect(computeBaselineCellDiff(tahini, "classic", "tahini")).toMatchObject({
      kind: "added",
      recipeTerm: "Tahini",
    });

    // When tahini is baseline, classic omits tahini -> Omitted
    expect(computeBaselineCellDiff(tahini, "tahini", "classic")).toMatchObject({
      kind: "omitted",
    });
  });

  it("formats signed ratio deltas and maps composition buckets to culinary roles", () => {
    expect(formatRatioDelta(87, 80)).toBe("+7%");
    expect(formatRatioDelta(68, 80)).toBe("-12%");
    expect(formatRatioDelta(80.2, 80.4)).toBe("0%");
    expect(formatRatioDelta(null, 80)).toBeNull();

    expect(groupMatchesCompositionBucket({ role: "fat" }, "fat")).toBe(true);
    expect(groupMatchesCompositionBucket({ role: "sweetener" }, "fat")).toBe(false);
    expect(groupMatchesCompositionBucket({ role: "sweetener" }, "sugar")).toBe(true);
  });

  it("treats whole-egg wording and temperature variations as Same against baseline", () => {
    const eggRecipes: Recipe[] = [
      makeRecipe("base", ["2 large eggs"]),
      makeRecipe("whole", ["1 whole egg"]),
      makeRecipe("room-temp", ["2 medium eggs, room temperature"]),
      makeRecipe("yolk-only", ["2 egg yolks"]),
    ];
    const eggGroups = compareRecipes(eggRecipes, [
      "base",
      "whole",
      "room-temp",
      "yolk-only",
    ]);
    const wholeEgg = eggGroups.find((group) => group.id === "whole-egg")!;
    const eggYolk = eggGroups.find((group) => group.id === "egg-yolk")!;

    expect(computeBaselineCellDiff(wholeEgg, "base", "whole").kind).toBe("same");
    expect(computeBaselineCellDiff(wholeEgg, "base", "room-temp").kind).toBe("same");
    expect(computeBaselineCellDiff(wholeEgg, "base", "yolk-only").kind).toBe("omitted");
    expect(computeBaselineCellDiff(eggYolk, "base", "yolk-only").kind).toBe("added");
  });

  it("treats salt variations as Same against baseline unless explicitly marked variant", () => {
    const saltRecipes: Recipe[] = [
      makeRecipe("base", ["1 tsp salt"]),
      makeRecipe("sea", ["1 tsp sea salt"]),
      makeRecipe("kosher", ["1 tsp coarse kosher salt"]),
      makeRecipe("unsalted", ["1 cup flour"]),
    ];
    const saltGroups = compareRecipes(saltRecipes, ["base", "sea", "kosher", "unsalted"]);
    const salt = saltGroups.find((group) => group.id === "salt")!;

    expect(computeBaselineCellDiff(salt, "base", "sea").kind).toBe("same");
    expect(computeBaselineCellDiff(salt, "base", "kosher").kind).toBe("same");
    expect(computeBaselineCellDiff(salt, "base", "unsalted").kind).toBe("omitted");

    // Negative test: explicit user variant decision restores diff display.
    const explicitVariantGroups = compareRecipes(
      saltRecipes,
      ["base", "sea"],
      { matchDecisions: new Map([["salt", "variant"]]) },
    );
    const explicitSalt = explicitVariantGroups.find((group) => group.id === "salt")!;
    expect(computeBaselineCellDiff(explicitSalt, "base", "sea").kind).toBe("changed");
  });
});
