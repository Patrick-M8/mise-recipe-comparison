import { describe, expect, it } from "vitest";
import { extractIngredientsFromPastedText } from "./smart-paste";

describe("extractIngredientsFromPastedText", () => {
  it("extracts only the ingredient section from a copied full recipe or YouTube description", () => {
    const pasted = `
      Best Weeknight Stir-Fry (20 mins!)
      Prep Time: 10 mins
      Servings: 4

      Ingredients:
      For the beef:
      - 1 lb flank steak, thinly sliced
      - 1 tbsp cornstarch
      **For the sauce:**
      • 3 tbsp soy sauce
      • 1 tbsp Shaoxing wine
      ▢ 1 tsp sesame oil

      Instructions:
      1. Sear the beef in a screaming hot wok.
      2. Pour in the sauce and toss for 1 minute.
    `;

    const result = extractIngredientsFromPastedText(pasted);
    expect(result.trimmedNonIngredientSections).toBe(true);
    expect(result.ingredientLines).toEqual([
      "1 lb flank steak, thinly sliced",
      "1 tbsp cornstarch",
      "3 tbsp soy sauce",
      "1 tbsp Shaoxing wine",
      "1 tsp sesame oil",
    ]);
    expect(result.skippedHeaders).toContain("Ingredients:");
    expect(result.skippedHeaders).toContain("For the beef:");
    expect(result.skippedHeaders).toContain("Instructions:");
  });

  it("preserves plain 1-line-per-ingredient lists verbatim without stripping food names", () => {
    const plain = [
      "225 g unsalted butter, softened",
      "200 g brown sugar",
      "Salt",
      "1/2 cup tomato sauce",
    ].join("\n");

    const result = extractIngredientsFromPastedText(plain);
    expect(result.trimmedNonIngredientSections).toBe(false);
    expect(result.skippedHeaders).toEqual([]);
    expect(result.ingredientLines).toEqual([
      "225 g unsalted butter, softened",
      "200 g brown sugar",
      "Salt",
      "1/2 cup tomato sauce",
    ]);
  });

  it("handles multilingual Ingredients/Zutaten/Ingrédients blocks and stops before Method/Zubereitung", () => {
    const german = `
      Zutaten:
      * 250 g Mehl
      * 2 EL Olivenöl
      * 1,5 dl Wasser
      Zubereitung:
      Alles gut verkneten.
    `;

    const result = extractIngredientsFromPastedText(german);
    expect(result.ingredientLines).toEqual([
      "250 g Mehl",
      "2 EL Olivenöl",
      "1,5 dl Wasser",
    ]);
    expect(result.trimmedNonIngredientSections).toBe(true);
  });

  it("skips plural/parenthetical subsection headers while keeping reversed-order colon ingredients", () => {
    const pasted = `
      Ingredients:
      For the Broth:
      - 4 cups chicken broth
      For the Tare & Aromatics:
      - 2 tbsp white miso paste
      Toppings (for serving):
      - Eggs: 2 large, soft-boiled (for serving)
      Für das Topping:
      - 100 g Shiitake
    `;

    const result = extractIngredientsFromPastedText(pasted);
    expect(result.ingredientLines).toEqual([
      "4 cups chicken broth",
      "2 tbsp white miso paste",
      "Eggs: 2 large, soft-boiled (for serving)",
      "100 g Shiitake",
    ]);
    expect(result.skippedHeaders).toContain("Toppings (for serving):");
    expect(result.skippedHeaders).toContain("Für das Topping:");
  });
});
