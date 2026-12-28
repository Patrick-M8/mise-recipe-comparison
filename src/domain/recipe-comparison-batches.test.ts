import { describe, expect, it } from "vitest";
import { compareRecipes } from "./comparison";
import { computeRecipeComposition } from "./composition";
import { parseIngredientLines } from "./ingredient-line-parser";
import { createIngredient, normalizeIngredientName } from "./ingredient-normalization";
import type { Recipe } from "./recipe";
import { estimateIngredientWeight } from "./weight-normalization";

function buildRecipe(id: string, title: string, lines: readonly string[]): Recipe {
  const ingredients = lines.flatMap((line, lineIndex) => {
    const parsedParts = parseIngredientLines(line);
    return parsedParts.map((parsed, partIndex) =>
      createIngredient(`${id}-${lineIndex}-${partIndex}`, line, parsed),
    );
  });

  return {
    id,
    title,
    sourceLabel: "Batch fixture",
    accent: "#2c4d3f",
    ingredients,
  };
}

function compareAll(recipes: readonly Recipe[]) {
  return compareRecipes(
    recipes,
    recipes.map((recipe) => recipe.id),
  );
}

describe("Cross-cuisine recipe comparison batches", () => {
  describe("Batch 1 — Classic & Enriched Baking (US/UK aliases, compound weights, Baker's %)", () => {
    const usBrioche = buildRecipe("us-brioche", "US Brioche", [
      "3 cups + 2 tbsp bread flour",
      "2 1/4 tsp instant yeast",
      "1/3 cup granulated sugar",
      "1 tsp kosher salt",
      "4 large eggs",
      "1/2 cup whole milk",
      "1 stick unsalted butter, softened",
    ]);

    const ukBrioche = buildRecipe("uk-brioche", "UK Brioche", [
      "400 g strong white bread flour",
      "7 g active dry yeast",
      "65 g caster sugar",
      "1 tsp fine sea salt",
      "3 medium eggs + 1 egg yolk, room temperature",
      "120 ml milk",
      "115 g butter, cubed",
      "1 tbsp heavy cream",
    ]);

    it("aligns US/UK baking aliases, compound measures, and additive egg lines while keeping flours distinct", () => {
      const groups = compareAll([usBrioche, ukBrioche]);
      const byKey = new Map(groups.map((group) => [group.id, group]));

      expect(byKey.get("bread-flour")?.kind).toBe("common");
      expect(byKey.get("yeast")?.kind).toBe("common");
      expect(byKey.get("granulated-sugar")?.kind).toBe("common");
      expect(byKey.get("salt")?.kind).toBe("common");
      expect(byKey.get("whole-egg")?.kind).toBe("common");
      expect(byKey.get("egg-yolk")?.kind).toBe("unique");
      expect(byKey.get("milk")?.kind).toBe("common");
      expect(byKey.get("butter")?.kind).toBe("common");
      expect(byKey.get("heavy-cream")?.kind).toBe("unique");

      // Compound bread flour measurement (3 cups + 2 tbsp = 360 + 15 = 375 g).
      const usComp = computeRecipeComposition(usBrioche);
      expect(usComp.flourGrams).toBe(375);
      expect(usComp.unconvertibleCount).toBe(0);
      expect(usComp.ratios.fatToFlourPct).toBeCloseTo(30.2, 0);

      // Medium eggs in UK brioche use USDA 44g/egg (3 × 44 = 132g) + 18g yolk = 150g eggs.
      const ukComp = computeRecipeComposition(ukBrioche);
      expect(ukComp.segments.find((segment) => segment.bucket === "egg")?.grams).toBe(150);
    });

    it("keeps cake flour, bread flour, whole-wheat flour, and all-purpose flour distinct", () => {
      const keys = [
        normalizeIngredientName("All-purpose flour").groupKey,
        normalizeIngredientName("Bread flour").groupKey,
        normalizeIngredientName("Cake flour").groupKey,
        normalizeIngredientName("Whole-wheat flour").groupKey,
      ];
      expect(new Set(keys).size).toBe(4);
    });
  });

  describe("Batch 2 — Savory Soups, Stews & Braises (produce sizes, canned weights, stock/broth, meats)", () => {
    const chickenSoupA = buildRecipe("soup-a", "Classic Chicken Soup", [
      "2 tbsp olive oil",
      "1 large yellow onion, diced",
      "2 medium carrots, sliced",
      "3 stalks celery, chopped",
      "4 cloves garlic, minced",
      "1.5 lb boneless skinless chicken breasts",
      "6 cups low-sodium chicken broth",
      "1 (14.5 oz) can diced tomatoes",
      "1 tsp kosher salt",
    ]);

    const chickenSoupB = buildRecipe("soup-b", "Rich Stock Chicken Soup", [
      "30 ml extra-virgin olive oil",
      "2 small onions, chopped",
      "3 large carrots, diced",
      "2 ribs celery, diced",
      "3 garlic cloves",
      "680 g boneless skinless chicken thighs",
      "1.5 l chicken stock",
      "2 (14.5 oz) cans crushed tomatoes",
      "1 tsp sea salt",
      "1 cup fresh flat-leaf parsley",
    ]);

    it("groups produce across size modifiers, stocks with broths, and keeps chicken breast separate from thigh", () => {
      const groups = compareAll([chickenSoupA, chickenSoupB]);
      const byKey = new Map(groups.map((group) => [group.id, group]));

      expect(byKey.get("olive-oil")?.kind).toBe("common");
      expect(byKey.get("onion")?.kind).toBe("common");
      expect(byKey.get("carrot")?.kind).toBe("common");
      expect(byKey.get("celery")?.kind).toBe("common");
      expect(byKey.get("garlic")?.kind).toBe("common");
      expect(byKey.get("chicken-broth")?.kind).toBe("common");
      expect(byKey.get("canned-tomatoes")?.kind).toBe("common");
      expect(byKey.get("salt")?.kind).toBe("common");

      // Cuts of meat must remain distinct!
      expect(byKey.get("chicken-breast")?.kind).toBe("unique");
      expect(byKey.get("chicken-thigh")?.kind).toBe("unique");

      // Size-aware USDA produce & canned net weights convert with zero missing weights!
      const compA = computeRecipeComposition(chickenSoupA);
      const compB = computeRecipeComposition(chickenSoupB);
      expect(compA.unconvertibleCount).toBe(0);
      expect(compB.unconvertibleCount).toBe(0);

      // Verify specific produce & package gram estimates in Soup A
      const carrotA = chickenSoupA.ingredients.find((i) => i.groupKey === "carrot")!;
      expect(estimateIngredientWeight(carrotA).grams).toBe(122); // 2 × 61 g
      const onionA = chickenSoupA.ingredients.find((i) => i.groupKey === "onion")!;
      expect(estimateIngredientWeight(onionA).grams).toBe(150); // 1 large × 150 g
      const tomatoesB = chickenSoupB.ingredients.find((i) => i.groupKey === "canned-tomatoes")!;
      expect(estimateIngredientWeight(tomatoesB).grams).toBe(822.1); // 2 × 14.5 oz
    });

    it("matches US ground beef with UK minced beef while keeping beef broth distinct from chicken broth", () => {
      const usChili = buildRecipe("us-chili", "US Chili", [
        "1 lb ground beef",
        "2 cups beef broth",
        "1 (15 oz) can black beans",
      ]);
      const ukChili = buildRecipe("uk-chili", "UK Chilli", [
        "500 g minced beef",
        "500 ml chicken stock",
        "1 (400g) tin chickpeas",
      ]);

      const groups = compareAll([usChili, ukChili]);
      const byKey = new Map(groups.map((group) => [group.id, group]));
      expect(byKey.get("ground-beef")?.kind).toBe("common");
      expect(byKey.get("beef-broth")?.kind).toBe("unique");
      expect(byKey.get("chicken-broth")?.kind).toBe("unique");
      expect(byKey.get("black-beans")?.kind).toBe("unique");
      expect(byKey.get("chickpeas")?.kind).toBe("unique");
    });
  });

  describe("Batch 3 — Pasta, Sauces & Emulsions (cheese, oils, flexible to-taste lines)", () => {
    const pestoA = buildRecipe("pesto-a", "Traditional Pesto", [
      "2 cups fresh basil leaves",
      "1/2 cup extra-virgin olive oil",
      "1/2 cup freshly grated Parmigiano-Reggiano",
      "1/3 cup pine nuts",
      "2 cloves garlic",
      "Salt to taste",
      "1/4 tsp freshly ground black pepper",
    ]);

    const pestoB = buildRecipe("pesto-b", "Walnut Pesto", [
      "2 cups basil",
      "1/2 cup EVOO",
      "50 g Parmesan cheese",
      "1/3 cup walnuts",
      "2 garlic cloves",
      "1/2 tsp kosher salt",
      "1/4 tsp red pepper flakes",
    ]);

    it("matches Parmigiano-Reggiano with Parmesan and EVOO with olive oil while separating peppers", () => {
      const groups = compareAll([pestoA, pestoB]);
      const byKey = new Map(groups.map((group) => [group.id, group]));

      expect(byKey.get("basil")?.kind).toBe("common");
      expect(byKey.get("olive-oil")?.kind).toBe("common");
      expect(byKey.get("parmesan")?.kind).toBe("common");
      expect(byKey.get("garlic")?.kind).toBe("common");
      expect(byKey.get("salt")?.kind).toBe("common");
      expect(byKey.get("black-pepper")?.kind).toBe("unique");
      expect(byKey.get("red-pepper-flake")?.kind).toBe("unique");

      // Grated parmesan uses USDA 100 g/cup -> 1/2 cup = 50 g matching Recipe B's exact 50 g!
      const parmA = pestoA.ingredients.find((i) => i.groupKey === "parmesan")!;
      expect(estimateIngredientWeight(parmA).grams).toBe(50);

      // "Salt to taste" is preserved cleanly as suggested parse and unconvertible weight.
      const saltA = pestoA.ingredients.find((i) => i.groupKey === "salt")!;
      expect(saltA.parseConfidence).toBe("suggested");
      expect(estimateIngredientWeight(saltA).confidence).toBe("unconvertible");
    });
  });

  describe("Batch 4 — Asian & Global Stir-Fries & Curries (cilantro/coriander, ginger, sauces, coconut milk)", () => {
    const curryA = buildRecipe("curry-a", "Weeknight Curry", [
      "1 (13.5 fl oz) can full-fat coconut milk",
      "1 cup fresh cilantro",
      "1 tbsp minced fresh ginger",
      "1 tsp ground coriander",
      "2 tbsp low-sodium soy sauce",
      "1 tbsp fish sauce",
      "2 cups jasmine rice, cooked",
      "1 (400g) tin chickpeas",
    ]);

    const curryB = buildRecipe("curry-b", "UK Pantry Curry", [
      "400 ml coconut milk",
      "1/2 cup coriander leaves",
      "1 tsp ground ginger",
      "1 tsp ground coriander",
      "2 tbsp light soy sauce",
      "1 tbsp oyster sauce",
      "1 cup white rice",
      "2 cups garbanzo beans",
    ]);

    it("matches cilantro with coriander leaves and chickpeas with garbanzo beans while keeping dried spices & sauces distinct", () => {
      const groups = compareAll([curryA, curryB]);
      const byKey = new Map(groups.map((group) => [group.id, group]));

      expect(byKey.get("coconut-milk")?.kind).toBe("common");
      expect(byKey.get("cilantro")?.kind).toBe("common");
      expect(byKey.get("ground-coriander")?.kind).toBe("common");
      expect(byKey.get("soy-sauce")?.kind).toBe("common");
      expect(byKey.get("chickpeas")?.kind).toBe("common");

      // Critical negative checks: fresh ginger != ground ginger, fish sauce != oyster sauce != soy sauce.
      expect(byKey.get("fresh-ginger")?.kind).toBe("unique");
      expect(byKey.get("ground-ginger")?.kind).toBe("unique");
      expect(byKey.get("fish-sauce")?.kind).toBe("unique");
      expect(byKey.get("oyster-sauce")?.kind).toBe("unique");

      // Cooked vs uncooked rice densities are distinguished accurately.
      const riceA = curryA.ingredients.find((i) => i.groupKey === "white-rice")!;
      const riceB = curryB.ingredients.find((i) => i.groupKey === "white-rice")!;
      expect(estimateIngredientWeight(riceA).grams).toBe(316); // 2 cups cooked @ 158g/cup
      expect(estimateIngredientWeight(riceB).grams).toBe(185); // 1 cup uncooked @ 185g/cup
    });
  });

  describe("Batch 5 — Messy Real-World Web & Multi-Component Recipes (entities, duplicates, fallbacks)", () => {
    const layerCake = buildRecipe("cake-a", "Chocolate Layer Cake + Frosting", [
      "2&frac14; cups (270g) all-purpose flour",
      "1/2 cup unsalted butter, melted",
      "1 cup unsalted butter ((softened to room temperature))",
      "2-3 tbsp heavy cream",
      "3/4 cup (150g) packed Light OR Dark brown sugar",
      "1 cup powdered sugar, plus more for dusting",
      "1 pinch magic sparkle dust",
    ]);

    const simpleCake = buildRecipe("cake-b", "One-Bowl Cake", [
      "270 g plain flour",
      "1 cup salted butter, softened",
      "150 g dark brown sugar",
      "120 g icing sugar",
      "2 tbsp double cream",
    ]);

    it("retains duplicate ingredients from multiple subsections (cake + frosting) without dropping data", () => {
      const groups = compareAll([layerCake, simpleCake]);
      const butterGroup = groups.find((group) => group.id === "butter")!;
      const layerCakeButters = butterGroup.occurrences.filter(
        (item) => item.recipeId === "cake-a",
      );
      expect(layerCakeButters).toHaveLength(2);
      expect(layerCakeButters.map((item) => item.ingredient.original)).toEqual([
        "1/2 cup unsalted butter, melted",
        "1 cup unsalted butter ((softened to room temperature))",
      ]);

      // Both butter occurrences sum cleanly in Composition % (113.5 + 227 = 340.5 g).
      const cakeComp = computeRecipeComposition(layerCake);
      expect(cakeComp.segments.find((segment) => segment.bucket === "fat")?.grams).toBe(340.5);

      // Unknown ingredient stays intact and honestly unconvertible.
      const mystery = layerCake.ingredients.find((i) =>
        i.original.includes("magic sparkle dust"),
      )!;
      expect(mystery.original).toBe("1 pinch magic sparkle dust");
      expect(estimateIngredientWeight(mystery).confidence).toBe("unconvertible");
    });
  });

  describe("Batch 6 — Adversarial False-Merge & Density Safety Matrix", () => {
    it.each([
      ["Butter", "Peanut butter"],
      ["Butter", "Apple butter"],
      ["Whole milk", "Almond milk"],
      ["Whole milk", "Coconut milk"],
      ["Whole milk", "Buttermilk"],
      ["Semisweet chocolate chips", "White chocolate chips"],
      ["Kosher salt", "Garlic salt"],
      ["Sea salt", "Celery salt"],
      ["Fresh cilantro", "Ground coriander"],
      ["Fresh ginger", "Ground ginger"],
      ["Black pepper", "Red bell pepper"],
      ["Black pepper", "Red pepper flakes"],
      ["Red bell pepper", "Cayenne pepper"],
      ["Russet potato", "Sweet potato"],
      ["Chicken broth", "Beef broth"],
      ["Chicken stock", "Vegetable stock"],
      ["Chicken breast", "Chicken thigh"],
      ["Soy sauce", "Fish sauce"],
      ["Soy sauce", "Oyster sauce"],
      ["Apple cider vinegar", "Balsamic vinegar"],
      ["Balsamic vinegar", "Rice vinegar"],
      ["Red wine vinegar", "White wine vinegar"],
      ["Olive oil", "Sesame oil"],
      ["Olive oil", "Coconut oil"],
      ["Parmesan", "Pecorino Romano"],
      ["All-purpose flour", "Bread flour"],
      ["All-purpose flour", "Cake flour"],
      ["Granulated sugar", "Brown sugar"],
      ["Granulated sugar", "Powdered sugar"],
      ["Tomatoes", "Tomato paste"],
    ])("never merges %s with %s", (left, right) => {
      const r1 = buildRecipe("r1", "Recipe 1", [`1 cup ${left}`]);
      const r2 = buildRecipe("r2", "Recipe 2", [`1 cup ${right}`]);
      const groups = compareAll([r1, r2]);
      expect(groups).toHaveLength(2);
    });

    it.each([
      ["Zucchini", "Courgette", "zucchini"],
      ["Eggplant", "Aubergine", "eggplant"],
      ["Arugula", "Rocket", "arugula"],
      ["Red bell pepper", "Red capsicum", "bell-pepper"],
      ["Chickpeas", "Garbanzo beans", "chickpeas"],
      ["Shrimp", "Prawns", "shrimp"],
      ["Ground beef", "Minced beef", "ground-beef"],
      ["Parmesan", "Parmigiano-Reggiano", "parmesan"],
      ["Cilantro", "Coriander leaves", "cilantro"],
      ["Bread flour", "Strong white bread flour", "bread-flour"],
      ["Whole-wheat flour", "Wholemeal flour", "whole-wheat-flour"],
      ["Ghee", "Clarified butter", "ghee"],
      ["Apple cider vinegar", "Cider vinegar", "apple-cider-vinegar"],
    ])("matches regional pair %s ↔ %s under %s", (left, right, expectedKey) => {
      expect(normalizeIngredientName(left).groupKey).toBe(expectedKey);
      expect(normalizeIngredientName(right).groupKey).toBe(expectedKey);
    });
  });

  describe("Batch 7 — Global Real-World Cuisines (Indian, French, Chinese, Mediterranean, Yeast Dough)", () => {
    it("aligns Indian Butter Chicken phrasing (yoghurt, tumeric, kasoori/kasuri methi, cumin powder, passata) with zero spice false-unconvertibles", () => {
      const butterChickenA = buildRecipe("bc-a", "Butter Chicken AU", [
        "1.5 lb / 750 g chicken thigh fillets, cut into bite size pieces",
        "1/2 cup plain yoghurt (, full fat)",
        "1 tsp tumeric powder",
        "1 tsp ground cumin",
        "2 tsp garam masala ((Note 1))",
        "1 cup tomato passata (aka tomato puree) ((Note 4))",
        "1 cup heavy / thickened cream ((Note 5))",
        "1/2 tsp kasoori methi (or dried fenugreek leaves)",
      ]);

      const butterChickenB = buildRecipe("bc-b", "Butter Chicken UK/IN", [
        "500g skinless boneless chicken thighs",
        "200g natural yogurt",
        "1 teaspoon turmeric",
        "1/2 teaspoon cumin powder ((optional))",
        "1 tsp garam masala",
        "3 tbsp tomato purée",
        "1/3 cup heavy cream",
        "1 teaspoon kasuri methi ((optional, dried fenugreek leaves))",
      ]);

      const groups = compareAll([butterChickenA, butterChickenB]);
      const byKey = new Map(groups.map((group) => [group.id, group]));
      expect(byKey.get("chicken-thigh")?.kind).toBe("common");
      expect(byKey.get("yogurt")?.kind).toBe("common");
      expect(byKey.get("turmeric")?.kind).toBe("common");
      expect(byKey.get("cumin")?.kind).toBe("common");
      expect(byKey.get("garam-masala")?.kind).toBe("common");
      expect(byKey.get("tomato-passata")?.kind).toBe("common");
      expect(byKey.get("heavy-cream")?.kind).toBe("common");
      expect(byKey.get("kasuri-methi")?.kind).toBe("common");

      expect(computeRecipeComposition(butterChickenA).unconvertibleCount).toBe(0);
      expect(computeRecipeComposition(butterChickenB).unconvertibleCount).toBe(0);
    });

    it("aligns French Onion Soup & Mediterranean Falafel/Hummus across regional cheeses, onions, wines, and dried vs cooked chickpeas", () => {
      const frenchA = buildRecipe("fos-a", "French Onion US", [
        "3 lbs Vidalia ((or sweet onions) (about 5 medium), thinly sliced)",
        "1 cup dry white wine",
        "6 cups beef broth",
        "8 oz Gruyère cheese (grated)",
        "1/2 cup grated Parmigiano Reggiano",
        "2 bay leaves",
      ]);
      const frenchB = buildRecipe("fos-b", "French Onion UK", [
        "6 large red or yellow onions (about 3 pounds), thinly sliced",
        "250ml dry white wine",
        "8 cups of beef stock",
        "140g gruyère finely grated",
        "Sprinkling of Parmesan",
        "2 bay leaves",
      ]);

      const frenchGroups = compareAll([frenchA, frenchB]);
      const frenchByKey = new Map(frenchGroups.map((group) => [group.id, group]));
      expect(frenchByKey.get("onion")?.kind).toBe("common");
      expect(frenchByKey.get("white-wine")?.kind).toBe("common");
      expect(frenchByKey.get("beef-broth")?.kind).toBe("common");
      expect(frenchByKey.get("gruyere")?.kind).toBe("common");
      expect(frenchByKey.get("parmesan")?.kind).toBe("common");
      expect(frenchByKey.get("bay-leaf")?.kind).toBe("common");
      expect(computeRecipeComposition(frenchA).unconvertibleCount).toBe(0);
      expect(computeRecipeComposition(frenchB).unconvertibleCount).toBe(0);

      const falafel = buildRecipe("falafel", "Falafel", [
        "2 cups dried chickpeas (Do NOT use canned or cooked chickpeas)",
        "1 cup fresh parsley leaves, stems removed",
        "1/2 cup fresh dill, stems removed",
        "2 tablespoons chickpea flour",
        "1 tbsp ground cumin",
      ]);
      const hummus = buildRecipe("hummus", "Hummus", [
        "1½ cups cooked chickpeas (drained and rinsed)",
        "⅓ cup smooth tahini*",
        "2 tablespoons fresh lemon juice",
      ]);

      const medGroups = compareAll([falafel, hummus]);
      expect(medGroups.find((g) => g.id === "chickpeas")?.kind).toBe("common");
      const falafelComp = computeRecipeComposition(falafel);
      const hummusComp = computeRecipeComposition(hummus);
      expect(falafelComp.unconvertibleCount).toBe(0);
      expect(hummusComp.unconvertibleCount).toBe(0);
      // Dried chickpeas (400g) vs cooked chickpeas (246g) use distinct USDA densities!
      expect(falafelComp.segments.find((s) => s.bucket === "protein")?.grams).toBe(400);
      expect(hummusComp.segments.find((s) => s.bucket === "protein")?.grams).toBe(246);
      expect(hummusComp.segments.find((s) => s.bucket === "fat")?.grams).toBe(80);
    });
  });

  describe("Batch 8 — International, Reversed-Order & Open-Catalog Recipes", () => {
    it("aligns standard US, reversed-order cookbook, and French/German/Japanese recipes with full weight conversion", () => {
      const usRecipe = buildRecipe("intl-us", "Standard US", [
        "1.5 lbs (680g) organic free-range boneless, skinless chicken thigh fillets",
        "2 tbsp olive oil",
        "200 g all-purpose flour",
        "3 cloves garlic, minced",
        "1 large yellow onion, diced",
        "2 tbsp soy sauce",
        "1 cup quinoa",
        "2 cups finely shredded organic raw kale leaves",
      ]);

      const reversedRecipe = buildRecipe("intl-rev", "Reversed Cookbook", [
        "Chicken thighs, boneless: 680g, cut into chunks",
        "Olive oil — 2 tbsp (for frying)",
        "All-purpose flour, sifted - 200 g",
        "Garlic, 3 cloves, minced",
        "Yellow onion, 1 large, finely diced",
        "Soy sauce (low-sodium) 2 Tbsp",
        "Quinoa: 1 cup",
        "Kale: 2 cups",
      ]);

      const groups = compareAll([usRecipe, reversedRecipe]);
      const byKey = new Map(groups.map((g) => [g.id, g]));
      for (const expectedCommon of [
        "chicken-thigh",
        "olive-oil",
        "all-purpose-flour",
        "garlic",
        "onion",
        "soy-sauce",
        "quinoa",
        "kale",
      ]) {
        expect(byKey.get(expectedCommon)?.kind, expectedCommon).toBe("common");
      }

      const usComp = computeRecipeComposition(usRecipe);
      const revComp = computeRecipeComposition(reversedRecipe);
      expect(usComp.unconvertibleCount).toBe(0);
      expect(revComp.unconvertibleCount).toBe(0);
      expect(
        Math.abs(usComp.totalWeightedGrams - revComp.totalWeightedGrams),
      ).toBeLessThan(1);

      const intlRecipe = buildRecipe("intl-multi", "FR/DE/JA Blend", [
        "2 c. à s. d'huile d'olive",
        "200 g de farine de blé",
        "3 gousses d'ail",
        "玉ねぎ 1個",
        "醤油 大さじ2",
        "25 cl de crème liquide",
        "1,5 kg Kartoffeln, geschält",
      ]);
      const crossLangGroups = compareAll([usRecipe, intlRecipe]);
      const crossByKey = new Map(crossLangGroups.map((g) => [g.id, g]));
      expect(crossByKey.get("olive-oil")?.kind).toBe("common");
      expect(crossByKey.get("all-purpose-flour")?.kind).toBe("common");
      expect(crossByKey.get("garlic")?.kind).toBe("common");
      expect(crossByKey.get("onion")?.kind).toBe("common");
      expect(crossByKey.get("soy-sauce")?.kind).toBe("common");

      const intlComp = computeRecipeComposition(intlRecipe);
      expect(intlComp.unconvertibleCount).toBe(0);
      expect(
        intlComp.items.find((i) => i.ingredient.groupKey === "potato")?.weight.grams,
      ).toBe(1500);
      expect(
        intlComp.items.find((i) => i.ingredient.groupKey === "onion")?.weight.grams,
      ).toBe(110);
      expect(
        intlComp.items.find((i) => i.ingredient.groupKey === "olive-oil")?.weight.grams,
      ).toBe(27.3);
    });

    it("aligns English + German Tantanmen ramen recipes across neutral oil, distributed stock/broth slashes, knob/servings units, and German compounds", () => {
      const tantanA = buildRecipe("tan-a", "Tantanmen A", [
        "2 tbsp Sesame paste (may substitute with peanut butter)",
        "1 tbsp chili oil, more or less to preference",
        "2 cups unsalted chicken stock",
        "2 cups non-dairy milk (oat or soy milk works)",
        "1 tbsp neutral oil, for frying",
        "285 g ground pork",
        "1 tsp ginger, grated",
        "2 cloves garlic, grated",
        "1 tbsp doubanjiang (spicy chili bean paste)",
        "1/2 tsp sugar",
        "2 servings ramen noodles",
      ]);
      const tantanB = buildRecipe("tan-b", "Tantanmen B", [
        "2 Tbsp Japanese sesame paste (neri goma)",
        "1 Tbsp la-yu (Japanese chili oil)",
        "1 knob fresh ginger ((1 inch, 2.5 cm))",
        "2 cloves garlic",
        "1 Tbsp neutral oil",
        "6 oz ground pork",
        "1 Tbsp doubanjiang (spicy chili bean paste)",
        "1½ cups chicken stock/broth",
        "1½ cups unsweetened soy milk",
        "1 head Shanghai bok choy",
        "2 servings fresh ramen noodles",
      ]);
      const tantanDe = buildRecipe("tan-de", "Tantanmen DE", [
        "4 Bio-Ei",
        "2 Knoblauchzehe",
        "3 El Sojasauce",
        "1 Tl Zucker",
        "1 Stück Ingwer",
        "1 El Pflanzenöl",
        "1 El scharfe Bohnenpaste",
        "200 g Schweinehackfleisch",
        "4 El Sesampaste",
        "2 El Chili-Öl",
        "1,25 l Hühnerbrühe",
        "500 ml Sojamilch",
        "1 Pak choi",
        "100 g Sojasprossen",
        "200 g Ramen-Nudeln",
      ]);

      // Identical English "neutral oil" auto-confirms when compared 1:1
      const enGroups = compareAll([tantanA, tantanB]);
      const enNeutralOil = enGroups.find((g) => g.id === "neutral-oil");
      expect(enNeutralOil?.kind).toBe("common");
      expect(enNeutralOil?.confidence).toBe("confirmed");

      // Across all 3 recipes (EN + EN + DE)
      const allGroups = compareAll([tantanA, tantanB, tantanDe]);
      const byId = new Map(allGroups.map((g) => [g.id, g]));
      for (const expectedCommon of [
        "chicken-broth",
        "chili-oil",
        "doubanjiang",
        "fresh-ginger",
        "garlic",
        "ground-pork",
        "neutral-oil",
        "ramen-noodles",
        "sesame-paste",
      ]) {
        expect(byId.get(expectedCommon)?.kind, expectedCommon).toBe("common");
      }
      expect(byId.get("ramen-noodles")?.confidence).toBe("confirmed");
      expect(byId.get("bok-choy")?.kind).toBe("shared");
      expect(byId.get("soy-milk")?.kind).toBe("shared");
      expect(byId.get("granulated-sugar")?.kind).toBe("shared");

      // Nearby negative guards: distributed slash never merges distinct families, and sesame paste stays separate from tahini
      expect(normalizeIngredientName("chicken/beef broth").groupKey).toBe(
        "chicken-beef-broth",
      );
      expect(normalizeIngredientName("sweet/russet potato").groupKey).toBe(
        "sweet-russet-potato",
      );
      expect(normalizeIngredientName("sesame paste").groupKey).not.toBe(
        normalizeIngredientName("tahini").groupKey,
      );

      // Composition % verification: "servings" stays unconvertible, while everything else converts & buckets cleanly
      const compB = computeRecipeComposition(tantanB);
      expect(compB.unconvertibleCount).toBe(1);
      expect(
        compB.items.find((i) => i.ingredient.groupKey === "ramen-noodles")?.weight
          .confidence,
      ).toBe("unconvertible");
      expect(
        compB.items.find((i) => i.ingredient.groupKey === "chicken-broth")?.weight
          .grams,
      ).toBe(360);
      expect(
        compB.items.find((i) => i.ingredient.groupKey === "soy-milk")?.weight.grams,
      ).toBe(364.5);

      const compDe = computeRecipeComposition(tantanDe);
      expect(compDe.unconvertibleCount).toBe(0);
      expect(
        compDe.segments.find((s) => s.bucket === "protein")?.grams,
      ).toBe(200);
      expect(compDe.segments.find((s) => s.bucket === "egg")?.grams).toBe(200);
      expect(
        compDe.items.find((i) => i.ingredient.groupKey === "garlic")?.weight.grams,
      ).toBe(6);
      expect(
        compDe.items.find((i) => i.ingredient.groupKey === "fresh-ginger")?.weight
          .grams,
      ).toBe(24);
    });
  });
});
