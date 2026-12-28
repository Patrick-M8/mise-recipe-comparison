import { describe, expect, it } from "vitest";
import { createIngredient } from "./ingredient-normalization";
import { computeRecipeComposition } from "./composition";
import type { Recipe } from "./recipe";

function makeRecipe(id: string, lines: string[]): Recipe {
  return {
    id,
    title: id,
    sourceLabel: "test",
    accent: "#2c4d3f",
    ingredients: lines.map((line, index) => createIngredient(`${id}-${index}`, line)),
  };
}

describe("computeRecipeComposition", () => {
  const cookie = makeRecipe("cookie", [
    "300 g all-purpose flour",
    "200 g unsalted butter",
    "150 g brown sugar",
    "150 g granulated sugar",
    "2 large eggs",
    "1 tsp baking soda",
    "1 tsp salt",
    "200 g semisweet chocolate chips",
  ]);

  it("excludes mix-ins and micro-ingredients from the 100% dough bar by default", () => {
    const result = computeRecipeComposition(cookie);

    // Dough total = 300 flour + 200 butter + 300 sugar + 100 eggs = 900g
    expect(result.totalChartGrams).toBe(900);
    expect(result.segments.map((segment) => segment.bucket)).toEqual([
      "flour",
      "fat",
      "sugar",
      "egg",
    ]);
    expect(result.segments.find((s) => s.bucket === "flour")?.percentOfTotal).toBe(33.3);
    expect(result.segments.find((s) => s.bucket === "fat")?.bakersPercent).toBe(66.7);
    expect(result.ratios.sugarToFlourPct).toBe(100);
    expect(result.segments.find((s) => s.bucket === "sugar")?.subSegments).toMatchObject([
      {
        key: "white-sugar",
        label: "White sugar",
        grams: 150,
        percentOfTotal: 16.7,
        percentOfBucket: 50,
      },
      {
        key: "brown-sugar",
        label: "Brown sugar",
        grams: 150,
        percentOfTotal: 16.7,
        percentOfBucket: 50,
      },
    ]);
  });

  it("includes mix-ins when includeMixins is enabled", () => {
    const result = computeRecipeComposition(cookie, { includeMixins: true });

    // Total = 900 + 200 chocolate = 1100g
    expect(result.totalChartGrams).toBe(1100);
    expect(result.segments.find((s) => s.bucket === "mixin")).toMatchObject({
      grams: 200,
      percentOfTotal: 18.2,
    });
  });

  it("reports partial coverage honestly when lines lack weights", () => {
    const partial = makeRecipe("partial", [
      "200 g all-purpose flour",
      "100 g butter",
      "1 cup mystery paste",
    ]);
    const result = computeRecipeComposition(partial);

    expect(result.convertedCount).toBe(2);
    expect(result.unconvertibleCount).toBe(1);
    expect(result.totalChartGrams).toBe(300);
  });

  it("applies local weight overrides to unconvertible lines", () => {
    const partial = makeRecipe("partial", [
      "200 g all-purpose flour",
      "1 cup mystery paste",
    ]);
    const result = computeRecipeComposition(partial, {
      weightOverrides: { "partial-1": 100 },
    });

    expect(result.convertedCount).toBe(2);
    expect(result.overrideCount).toBe(1);
    expect(result.totalChartGrams).toBe(300);
  });

  it("ignores unquantified pan-prep, garnish, to-taste, and micro lines in missing-weight counts while keeping them inspectable", () => {
    const cake = makeRecipe("cake", [
      "200 g all-purpose flour",
      "100 g granulated sugar",
      "Butter, for greasing",
      "Salt to taste",
      "1 pinch cinnamon",
      "Fresh berries for serving",
      "Nonstick cooking spray",
    ]);
    const result = computeRecipeComposition(cake);

    expect(result.convertedCount).toBe(2);
    expect(result.unconvertibleCount).toBe(0);
    expect(result.items).toHaveLength(7);
    expect(
      result.items.filter((item) => item.skippedAsNonFormula).map((item) => item.displayName),
    ).toEqual([
      "Butter",
      "Salt",
      "Cinnamon",
      "Fresh Berries",
      "Nonstick Cooking Spray",
    ]);
  });

  it("quantifies metric soup alternatives (900ml chicken or vegetable stock) and honors local row merges", () => {
    // Exact live BBC Good Food JSON-LD strings (comma-free trailing prep + double spaces).
    const soup = makeRecipe("bbc-soup", [
      "900ml chicken or vegetable stock (or Miso soup mix)",
      "1 boneless, skinless chicken breast (about 175g)",
      "1 tsp chopped  fresh ginger",
      "1 garlic clove finely chopped",
      "50g rice or wheat noodles",
      "2 tbsp  sweetcorn canned or frozen",
      "2-3 mushrooms thinly sliced",
      "2 spring onions shredded",
      "2 tsp  soy sauce plus extra for serving",
      "mint or basil leaves and a little shredded chilli (optional), to serve",
    ]);
    const result = computeRecipeComposition(soup);

    expect(result.unconvertibleCount).toBe(0);
    const liquidSegment = result.segments.find((s) => s.bucket === "liquid");
    expect(liquidSegment?.grams).toBeCloseTo(923.6, 1);
    const flourSegment = result.segments.find((s) => s.bucket === "flour");
    expect(flourSegment?.grams).toBe(50);
    const proteinSegment = result.segments.find((s) => s.bucket === "protein");
    expect(proteinSegment?.label).toBe("Protein");
    expect(proteinSegment?.grams).toBe(175);
    const vegSegment = result.segments.find((s) => s.bucket === "vegetable");
    expect(vegSegment?.label).toBe("Vegetables");
    expect(vegSegment?.grams).toBeCloseTo(95.5, 1);
    // Fruits stay in Other rather than being mislabeled as Vegetables.
    const bananaBread = makeRecipe("banana-bread", [
      "200 g all-purpose flour",
      "2 medium bananas",
    ]);
    const bbComp = computeRecipeComposition(bananaBread);
    expect(bbComp.segments.find((s) => s.bucket === "vegetable")).toBeUndefined();
    expect(bbComp.segments.find((s) => s.bucket === "other")?.grams).toBe(236);

    // Manual merge fallback: merging an unlisted ingredient into a known staple unlocks its density & bucket.
    const dashiRecipe = makeRecipe("dashi-soup", [
      "2 cups homemade dashi",
      "100 g udon noodles",
    ]);
    expect(computeRecipeComposition(dashiRecipe).unconvertibleCount).toBe(1);

    const dashiId = dashiRecipe.ingredients[0].id;
    const mergedResult = computeRecipeComposition(dashiRecipe, {
      ingredientGroupOverrides: {
        [dashiId]: { groupKey: "chicken-broth", groupLabel: "Chicken broth" },
      },
    });
    expect(mergedResult.unconvertibleCount).toBe(0);
    expect(mergedResult.segments.find((s) => s.bucket === "liquid")?.grams).toBe(480);

    // Egg noodles and pasta shapes classify under Flour & Starches (never Eggs!).
    const noodleSoup = makeRecipe("egg-noodle-soup", [
      "8 cups chicken broth",
      "3 cups rotisserie chicken",
      "6 oz. egg noodles",
      "2 cups wide egg noodles",
    ]);
    const noodleComp = computeRecipeComposition(noodleSoup);
    expect(noodleComp.segments.find((s) => s.bucket === "egg")).toBeUndefined();
    const starchSegment = noodleComp.segments.find((s) => s.bucket === "flour");
    expect(starchSegment?.label).toBe("Flour & Starches");
    expect(starchSegment?.grams).toBeCloseTo(246.1, 1);
    expect(noodleComp.segments.find((s) => s.bucket === "protein")?.grams).toBe(420);
    expect(noodleComp.segments.find((s) => s.bucket === "liquid")?.label).toBe(
      "Liquid & Dairy",
    );
  });

  it("classifies dry/whole spices as micro and global savory staples into proper macro buckets", () => {
    const curry = makeRecipe("global-curry", [
      "1.5 lb / 750 g chicken thigh fillets, cut into bite size pieces",
      "1/2 cup plain yoghurt (, full fat)",
      "1 cup tomato passata (aka tomato puree) ((Note 4))",
      "225g new potatoes cut into chunks",
      "2 tsp garam masala ((Note 1))",
      "1 tsp ground cumin",
      "1 tsp red chili powder",
      "1 tsp ground coriander",
      "1/2 tsp kasoori methi (or dried fenugreek leaves)",
      "2 bay leaves",
      "2 to 4 cloves ((optional))",
    ]);
    const comp = computeRecipeComposition(curry);

    // Every formula weight resolves; trace/whole spices never inflate unconvertibleCount or pollute Vegetables/Mix-ins!
    expect(comp.unconvertibleCount).toBe(0);
    expect(comp.segments.find((s) => s.bucket === "mixin")).toBeUndefined();
    expect(comp.segments.find((s) => s.bucket === "protein")?.grams).toBe(680.4);
    expect(comp.segments.find((s) => s.bucket === "liquid")?.grams).toBe(122.5);
    // Tomato passata (250g) + new potatoes cut into chunks (225g) = 475g Vegetables.
    expect(comp.segments.find((s) => s.bucket === "vegetable")?.grams).toBe(475);
  });

  it("suppresses Baker's ratios on savory dishes with noodles, roux, or cornstarch while keeping them on baking formulas", () => {
    // Baking formula keeps Baker's ratios active.
    expect(computeRecipeComposition(cookie).isBakingFormula).toBe(true);

    // Savory soup with 2 tbsp flour roux (15g) + baguette (168g) is NOT a baking formula.
    const frenchOnion = makeRecipe("french-onion", [
      "1 kg onions",
      "6 cups beef broth",
      "2 tbsp all-purpose flour",
      "6 slices baguette",
      "4 tbsp unsalted butter",
    ]);
    const fosComp = computeRecipeComposition(frenchOnion);
    expect(fosComp.isBakingFormula).toBe(false);
    expect(fosComp.flourGrams).toBe(0);
    expect(fosComp.ratios).toEqual({
      fatToFlourPct: null,
      sugarToFlourPct: null,
      liquidToFlourPct: null,
    });
    // Baguette + flour still appear in the Flour & Starches bar segment.
    expect(fosComp.segments.find((s) => s.bucket === "flour")?.grams).toBe(183);

    // Stir-fry thickened with cornstarch is NOT a baking formula.
    const stirFry = makeRecipe("stir-fry", [
      "1 lb flank steak",
      "4 cups broccoli florets",
      "1 1/2 tbsp cornstarch",
      "6 tbsp soy sauce",
    ]);
    const sfComp = computeRecipeComposition(stirFry);
    expect(sfComp.isBakingFormula).toBe(false);
    expect(sfComp.ratios.liquidToFlourPct).toBeNull();
  });

  it("excludes quantified 'for serving' accompaniments by default without excluding 'plus more for serving' core ingredients", () => {
    const bolognese = makeRecipe("bolognese", [
      "1 lb ground beef",
      "28 oz canned crushed tomatoes",
      "1/4 cup parsley (finely chopped, plus more to serve)",
      "2 tbsp olive oil",
      "1 lb pasta, (for serving)",
    ]);

    const defaultComp = computeRecipeComposition(bolognese);
    const pastaItem = defaultComp.items.find((i) => i.ingredient.groupKey === "pasta");
    const parsleyItem = defaultComp.items.find((i) => i.ingredient.groupKey === "parsley");

    expect(pastaItem?.isServingItem).toBe(true);
    expect(pastaItem?.includedInChart).toBe(false);
    expect(parsleyItem?.isServingItem).toBeUndefined();
    expect(parsleyItem?.includedInChart).toBe(true);
    expect(defaultComp.segments.find((s) => s.bucket === "flour")).toBeUndefined();
    expect(defaultComp.isBakingFormula).toBe(false);

    const withServingComp = computeRecipeComposition(bolognese, {
      includeServingItems: true,
    });
    expect(withServingComp.segments.find((s) => s.bucket === "flour")?.grams).toBe(453.6);
    expect(withServingComp.isBakingFormula).toBe(false);
  });
});
