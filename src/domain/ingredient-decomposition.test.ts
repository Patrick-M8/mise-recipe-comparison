import { describe, expect, it } from "vitest";
import { getFoodCatalogStats, isUsdaFruit } from "./food-catalog";
import {
  createIngredient,
  normalizeIngredientName,
} from "./ingredient-normalization";
import { estimateIngredientWeight } from "./weight-normalization";

describe("Compiled USDA FDC & OpenFoodFacts catalogs", () => {
  it("loads substantial compiled USDA and OpenFoodFacts catalogs", () => {
    const stats = getFoodCatalogStats();
    expect(stats.usdaFoodCount).toBeGreaterThan(800);
    expect(stats.synonymCount).toBeGreaterThan(1000);
  });

  it("converts long-tail whole foods via the compiled USDA SR Legacy catalog", () => {
    const quinoa = estimateIngredientWeight(createIngredient("q1", "1 cup quinoa"));
    expect(quinoa.grams).toBe(170);
    expect(quinoa.source).toContain("USDA FDC");

    const squash = estimateIngredientWeight(
      createIngredient("q2", "1 cup butternut squash, cubed"),
    );
    expect(squash.grams).toBe(140);

    const kale = estimateIngredientWeight(
      createIngredient("q3", "2 cups organic raw kale leaves"),
    );
    expect(kale.grams).toBe(42);

    const mango = estimateIngredientWeight(createIngredient("q4", "1 mango, diced"));
    expect(mango.grams).toBe(336);
    expect(isUsdaFruit("mango")).toBe(true);

    const sprouts = estimateIngredientWeight(
      createIngredient("q5", "1 cup brussels sprouts"),
    );
    expect(sprouts.grams).toBe(88);

    const leek = estimateIngredientWeight(createIngredient("q6", "1 leek, sliced"));
    expect(leek.grams).toBe(89);

    const hoisin = estimateIngredientWeight(
      createIngredient("q7", "2 tbsp hoisin sauce"),
    );
    expect(hoisin.grams).toBe(32);

    const salmon = estimateIngredientWeight(
      createIngredient("q8", "2 wild-caught fresh Atlantic salmon fillets"),
    );
    expect(salmon.grams).toBeGreaterThan(250);
  });

  it("maps multilingual and regional culinary synonyms via OpenFoodFacts as suggested matches", () => {
    expect(normalizeIngredientName("beurre").groupKey).toBe("butter");
    expect(normalizeIngredientName("Olivenöl").groupKey).toBe("olive-oil");
    expect(normalizeIngredientName("farine de blé").groupKey).toBe(
      "all-purpose-flour",
    );
    expect(normalizeIngredientName("huile d'olive").groupKey).toBe("olive-oil");
    expect(normalizeIngredientName("cebolla").groupKey).toBe("onion");
    expect(normalizeIngredientName("cipolla").groupKey).toBe("onion");
    expect(normalizeIngredientName("玉ねぎ").groupKey).toBe("onion");
    expect(normalizeIngredientName("醤油").groupKey).toBe("soy-sauce");
    expect(normalizeIngredientName("みりん").groupKey).toBe("mirin");
    expect(normalizeIngredientName("beetroot").groupKey).toBe("beet");
    expect(normalizeIngredientName("pak choi").groupKey).toBe("bok-choy");
    expect(normalizeIngredientName("jeera").groupKey).toBe("cumin");
    // Multilingual OFF matches stay visibly inspectable as suggested
    expect(normalizeIngredientName("Olivenöl").confidence).toBe("suggested");
  });
});

describe("Compositional modifier decomposition", () => {
  it("resolves arbitrary stacked orthogonal modifiers without Cartesian rule enumeration", () => {
    const chicken = normalizeIngredientName(
      "organic free-range boneless, skinless chicken thigh fillets",
    );
    expect(chicken.groupKey).toBe("chicken-thigh");

    const kale = normalizeIngredientName(
      "finely shredded organic raw kale leaves",
    );
    expect(kale.groupKey).toBe("kale");

    const salmon = normalizeIngredientName(
      "wild-caught fresh Atlantic salmon fillets",
    );
    expect(salmon.groupKey).toBe("salmon");

    const pecans = normalizeIngredientName("raw unsalted toasted pecans");
    expect(pecans.groupKey).toBe("pecan");
    expect(pecans.confidence).toBe("suggested");
    expect(pecans.distinctions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "toasted", kind: "technique" }),
      ]),
    );

    const onion = normalizeIngredientName("locally-grown heirloom yellow onion");
    expect(onion.groupKey).toBe("onion");

    const oil = normalizeIngredientName("cold-pressed organic extra-virgin olive oil");
    expect(oil.groupKey).toBe("olive-oil");
  });

  it("never peels identity-changing modifiers to create false merges", () => {
    const mustRemainDistinct: [string, string][] = [
      ["peanut butter", "butter"],
      ["almond milk", "milk"],
      ["apple butter", "butter"],
      ["white chocolate", "chocolate"],
      ["smoked paprika", "paprika"],
      ["ground ginger", "fresh ginger"],
      ["ground coriander", "fresh cilantro"],
      ["coriander", "fresh cilantro"],
      ["pickled red onion", "red onion"],
      ["thai basil", "fresh basil"],
      ["condensed milk", "whole milk"],
      ["hot chili powder", "chili powder"],
    ];

    for (const [left, right] of mustRemainDistinct) {
      expect(
        normalizeIngredientName(left).groupKey,
        `"${left}" must not merge with "${right}"`,
      ).not.toBe(normalizeIngredientName(right).groupKey);
    }
  });
});
