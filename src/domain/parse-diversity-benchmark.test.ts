import { describe, expect, it } from "vitest";
import { compareRecipes } from "./comparison";
import { computeRecipeComposition } from "./composition";
import { parseIngredientLine, parseIngredientLines } from "./ingredient-line-parser";
import {
  createIngredient,
  normalizeIngredientName,
} from "./ingredient-normalization";
import type { Recipe } from "./recipe";
import { estimateIngredientWeight } from "./weight-normalization";

function buildRecipe(id: string, title: string, lines: string[]): Recipe {
  return {
    id,
    title,
    sourceLabel: "Benchmark",
    accent: "#334455",
    ingredients: lines.flatMap((line, lineIdx) =>
      parseIngredientLines(line).map((parsed, partIdx) =>
        createIngredient(`${id}-${lineIdx}-${partIdx}`, line, parsed),
      ),
    ),
  };
}

describe("Parse diversity upgrades", () => {
  describe("Parenthetical gloss fallback", () => {
    it("resolves unfamiliar regional terms via clean parenthetical English glosses as suggested matches", () => {
      const namPla = createIngredient(
        "g1",
        "1 tbsp nam pla (fish sauce), plus more to taste",
      );
      expect(namPla.groupKey).toBe("fish-sauce");
      expect(namPla.confidence).toBe("suggested");
      expect(estimateIngredientWeight(namPla).grams).toBeGreaterThan(10);

      const nuocMam = createIngredient("g2", "2 tbsp nuoc mam (fish sauce)");
      expect(nuocMam.groupKey).toBe("fish-sauce");
      expect(nuocMam.confidence).toBe("suggested");

      const akaPuree = createIngredient("g3", "1 cup pomarola (aka tomato puree)");
      expect(akaPuree.groupKey).toBe("tomato-passata");
      expect(akaPuree.confidence).toBe("suggested");

      const bespokeTahini = createIngredient("g4", "2 tbsp ardeh (tahini)");
      expect(bespokeTahini.groupKey).toBe("tahini");
      expect(bespokeTahini.confidence).toBe("suggested");
    });

    it("never lets substitution notes, alternatives, or prep instructions hijack the primary identity", () => {
      const subPaste = createIngredient(
        "neg1",
        "2 tbsp mystery paste (may substitute with peanut butter)",
      );
      expect(subPaste.groupKey).toBe("mystery-paste");

      const altMilk = createIngredient(
        "neg2",
        "1 cup vegan milk (oat or soy milk works)",
      );
      expect(altMilk.groupKey).toBe("vegan-milk");

      const altGreens = createIngredient(
        "neg3",
        "Leafy greens (bok choy, gai lan, or spinach)",
      );
      expect(altGreens.groupKey).toBe("leafy-greens");

      const useOil = createIngredient(
        "neg4",
        "1 tbsp exotic fat (use olive oil if unavailable)",
      );
      expect(useOil.groupKey).toBe("exotic-fat");
      expect(useOil.groupKey).not.toBe("olive-oil");

      const dusting = createIngredient("neg5", "1 cup heritage flour (for dusting)");
      expect(dusting.groupKey).toBe("heritage-flour");
    });
  });

  describe("Germanic & Dutch compound-noun splitter", () => {
    it("splits productive German and Dutch culinary compounds into canonical families", () => {
      const cases: [string, string][] = [
        ["Zitronensaft", "lemon-juice"],
        ["Limettensaft", "lime-juice"],
        ["Rinderbrühe", "beef-broth"],
        ["Kokosmilch", "coconut-milk"],
        ["Mandelmilch", "almond-milk"],
        ["Mandelmehl", "almond-flour"],
        ["Apfelessig", "apple-cider-vinegar"],
        ["Knoblauchpulver", "garlic-powder"],
        ["Ingwerpulver", "ground-ginger"],
        ["Rinderhackfleisch", "ground-beef"],
        ["Chiliflocken", "red-pepper-flake"],
        ["Lorbeerblätter", "bay-leaf"],
        ["Hähnchenbrustfilet", "chicken-breast"],
        ["Lachsfilet", "salmon"],
        ["Erdnussbutter", "peanut-butter"],
        ["olijfolie", "olive-oil"],
        ["kokosmelk", "coconut-milk"],
        ["rundergehakt", "ground-beef"],
      ];

      for (const [term, expectedKey] of cases) {
        const res = normalizeIngredientName(term);
        expect(res.groupKey, term).toBe(expectedKey);
        expect(res.confidence, term).toBe("suggested");
      }
    });

    it("never collapses protected compounds into their bare head noun", () => {
      expect(normalizeIngredientName("Erdnussbutter").groupKey).not.toBe("butter");
      expect(normalizeIngredientName("Mandelmilch").groupKey).not.toBe("milk");
      expect(normalizeIngredientName("Ingwerpulver").groupKey).not.toBe("fresh-ginger");
      expect(normalizeIngredientName("Knoblauchsalz").groupKey).not.toBe("salt");
      expect(normalizeIngredientName("Kräuterbutter").groupKey).not.toBe("butter");
      expect(normalizeIngredientName("Apfelessig").groupKey).not.toBe(
        "balsamic-vinegar",
      );
    });
  });

  describe("Syntactic count units, unparenthesized packages, and messy CRF patterns", () => {
    it("strips syntactic count units cleanly while keeping non-weight units unconvertible", () => {
      expect(parseIngredientLine("2 ears corn")).toMatchObject({
        quantityText: "2",
        unit: "ears",
        ingredientName: "corn",
      });
      expect(parseIngredientLine("6 spears asparagus")).toMatchObject({
        quantityText: "6",
        unit: "spears",
        ingredientName: "asparagus",
      });
      expect(parseIngredientLine("2 links Italian sausage")).toMatchObject({
        quantityText: "2",
        unit: "links",
        ingredientName: "Italian sausage",
      });
      expect(parseIngredientLine("1 crown broccoli")).toMatchObject({
        quantityText: "1",
        unit: "crown",
        ingredientName: "broccoli",
      });
      expect(parseIngredientLine("a splash of soy sauce")).toMatchObject({
        unit: "a splash",
        ingredientName: "soy sauce",
      });
      expect(parseIngredientLine("a drizzle of olive oil")).toMatchObject({
        unit: "a drizzle",
        ingredientName: "olive oil",
      });
      expect(parseIngredientLine("a squeeze of lime juice")).toMatchObject({
        unit: "a squeeze",
        ingredientName: "lime juice",
      });

      // Unparenthesized package size parses and converts cleanly
      const can = createIngredient("can-1", "1 14-oz can diced tomatoes");
      expect(can.quantityText).toBe("1 (14-oz)");
      expect(can.unit).toBe("can");
      expect(can.ingredientName).toBe("diced tomatoes");
      expect(estimateIngredientWeight(can).grams).toBe(396.9);

      // Servings stays unconvertible unless paired with an explicit gram parenthetical
      expect(
        estimateIngredientWeight(createIngredient("srv-1", "2 servings ramen noodles"))
          .confidence,
      ).toBe("unconvertible");
      expect(
        estimateIngredientWeight(
          createIngredient("srv-2", "2 servings ramen noodles (200g)"),
        ).grams,
      ).toBe(200);

      // Reversed-order syntactic count units via CRF
      expect(parseIngredientLine("Ramen noodles: 2 servings")).toMatchObject({
        quantityText: "2",
        unit: "servings",
        ingredientName: "Ramen noodles",
      });
      expect(parseIngredientLine("Fresh ginger: 1 knob")).toMatchObject({
        quantityText: "1",
        unit: "knob",
        ingredientName: "Fresh ginger",
      });
    });
  });

  describe("Sanitized multi-language & multi-cuisine coverage benchmark", () => {
    it("meets grouping, weight conversion, and zero false-friend thresholds across 6 languages", () => {
      const pairs: {
        name: string;
        a: Recipe;
        b: Recipe;
        expectedCommon: string[];
      }[] = [
        {
          name: "French vs English Ratatouille",
          a: buildRecipe("fr-rat", "Ratatouille FR", [
            "3 c. à s. d'huile d'olive",
            "2 aubergines",
            "2 courgettes",
            "1 oignon",
            "3 gousses d'ail",
            "400 g de tomates",
            "1 pincée de sel",
          ]),
          b: buildRecipe("en-rat", "Ratatouille EN", [
            "3 tbsp olive oil",
            "2 eggplants",
            "2 zucchini",
            "1 yellow onion",
            "3 cloves garlic",
            "1 14-oz can diced tomatoes",
            "1 pinch salt",
          ]),
          expectedCommon: ["olive-oil", "eggplant", "zucchini", "onion", "garlic", "salt"],
        },
        {
          name: "German vs English Potato Soup",
          a: buildRecipe("de-soup", "Kartoffelsuppe", [
            "1,5 kg Kartoffeln, geschält",
            "1 l Gemüsebrühe",
            "250 ml Sahne",
            "2 El Butter",
            "1 Zwiebel",
            "2 El Zitronensaft",
            "1 Tl Salz",
          ]),
          b: buildRecipe("en-soup", "Potato Soup", [
            "3 lbs potatoes, peeled",
            "4 cups vegetable broth",
            "1 cup heavy cream",
            "2 tbsp unsalted butter",
            "1 yellow onion",
            "2 tbsp lemon juice",
            "1 tsp kosher salt",
          ]),
          expectedCommon: [
            "potato",
            "vegetable-broth",
            "heavy-cream",
            "butter",
            "onion",
            "lemon-juice",
            "salt",
          ],
        },
        {
          name: "Japanese vs English Chicken Teriyaki",
          a: buildRecipe("ja-teri", "照り焼きチキン", [
            "鶏もも肉 300g",
            "醤油 大さじ2",
            "みりん 大さじ2",
            "酒 大さじ1",
            "砂糖 大さじ1",
            "生姜 1片",
          ]),
          b: buildRecipe("en-teri", "Chicken Teriyaki", [
            "300 g boneless, skinless chicken thighs",
            "2 tbsp soy sauce",
            "2 tbsp mirin",
            "1 tbsp sake",
            "1 tbsp granulated sugar",
            "1 knob fresh ginger",
          ]),
          expectedCommon: [
            "chicken-thigh",
            "soy-sauce",
            "mirin",
            "sake",
            "granulated-sugar",
            "fresh-ginger",
          ],
        },
        {
          name: "Spanish vs English Gazpacho",
          a: buildRecipe("es-gaz", "Gazpacho ES", [
            "1 kg tomates",
            "2 dientes de ajo",
            "3 cdas de aceite de oliva",
            "1 cebolla",
            "1 pizca de sal",
          ]),
          b: buildRecipe("en-gaz", "Gazpacho EN", [
            "2 lbs tomatoes",
            "2 cloves garlic",
            "3 tbsp olive oil",
            "1 onion",
            "1 pinch salt",
          ]),
          expectedCommon: ["tomato", "garlic", "olive-oil", "onion", "salt"],
        },
        {
          name: "Italian vs English Marinara",
          a: buildRecipe("it-mar", "Marinara IT", [
            "800 g pomodori",
            "3 spicchi d'aglio",
            "3 cucchiai olio d'oliva",
            "1 cipolla",
            "1 pizzico sale",
          ]),
          b: buildRecipe("en-mar", "Marinara EN", [
            "800 g tomatoes",
            "3 cloves garlic",
            "3 tbsp olive oil",
            "1 yellow onion",
            "1 pinch salt",
          ]),
          expectedCommon: ["tomato", "garlic", "olive-oil", "onion", "salt"],
        },
        {
          name: "Dutch vs English Coconut Curry",
          a: buildRecipe("nl-cur", "Kokoscurry NL", [
            "400 ml kokosmelk",
            "300 g rundergehakt",
            "2 El olijfolie",
            "1 ui",
            "2 knoflook",
            "1 Tl gemberpoeder",
          ]),
          b: buildRecipe("en-cur", "Coconut Curry EN", [
            "400 ml coconut milk",
            "300 g ground beef",
            "2 tbsp olive oil",
            "1 onion",
            "2 cloves garlic",
            "1 tsp ground ginger",
          ]),
          expectedCommon: [
            "coconut-milk",
            "ground-beef",
            "olive-oil",
            "onion",
            "garlic",
            "ground-ginger",
          ],
        },
      ];

      let totalQuantifiable = 0;
      let totalConverted = 0;

      for (const pair of pairs) {
        const groups = compareRecipes([pair.a, pair.b], [pair.a.id, pair.b.id]);
        const byId = new Map(groups.map((g) => [g.id, g]));
        for (const expectedKey of pair.expectedCommon) {
          expect(
            byId.get(expectedKey)?.kind,
            `${pair.name}: expected "${expectedKey}" common`,
          ).toBe("common");
        }

        for (const rec of [pair.a, pair.b]) {
          const comp = computeRecipeComposition(rec);
          for (const item of comp.items) {
            if (item.skippedAsNonFormula) continue;
            totalQuantifiable += 1;
            if (item.weight.confidence !== "unconvertible") {
              totalConverted += 1;
            }
          }
        }
      }

      const conversionRate = totalConverted / totalQuantifiable;
      expect(conversionRate).toBeGreaterThanOrEqual(0.9);

      // Cross-language false-friend guard: English pasta "orzo" stays 185 g (never Italian barley 200 g)
      const orzo = createIngredient("ff-orzo", "1 cup orzo");
      expect(orzo.groupKey).toBe("orzo");
      expect(estimateIngredientWeight(orzo).grams).toBe(185);
    });

    it("guards Unicode fallback keys, CRF (for serving), post-comma texture modifiers, plurals, Japanese 少々/1片, and German Salz und Pfeffer", () => {
      // 1. Unmatched CJK terms preserve Unicode letters and NEVER collide on "unparsed-ingredient"
      const cjkA = createIngredient("cjk-a", "ゆず胡椒 少々");
      const cjkB = createIngredient("cjk-b", "山椒 少々");
      expect(cjkA.groupKey).toBe("ゆず胡椒");
      expect(cjkB.groupKey).toBe("山椒");
      expect(cjkA.groupKey).not.toBe(cjkB.groupKey);
      expect(cjkA.groupKey).not.toBe("unparsed-ingredient");

      // 2. Japanese trailing imprecise unit ("塩 少々") & scallions ("長ねぎ 1本") & ginger ("生姜 1片")
      const jpSalt = createIngredient("jp-salt", "塩 少々");
      expect(jpSalt.ingredientName).toBe("塩");
      expect(jpSalt.unit).toBe("少々");
      expect(jpSalt.groupKey).toBe("salt");

      const jpNegi = createIngredient("jp-negi", "長ねぎ 1本");
      expect(jpNegi.quantityText).toBe("1");
      expect(jpNegi.unit).toBe("本");
      expect(jpNegi.groupKey).toBe("scallions");

      const jpGinger = createIngredient("jp-ginger", "生姜 1片");
      expect(jpGinger.groupKey).toBe("fresh-ginger");
      expect(estimateIngredientWeight(jpGinger).grams).toBe(15);

      // 3. CRF "(for serving)" on reversed-order count lines must NOT emit bogus unit="serving" alternate
      const revEggs = createIngredient(
        "rev-eggs",
        "Eggs: 2 large, soft-boiled (for serving)",
      );
      expect(revEggs.quantityText).toBe("2");
      expect(revEggs.unit).toBe("");
      expect(revEggs.alternateMeasurements).toEqual([]);
      expect(revEggs.ingredientName).toBe("large Eggs");
      expect(revEggs.preparation).toContain("for serving");
      const eggComp = computeRecipeComposition({
        id: "egg-r",
        title: "Egg Serving Test",
        sourceLabel: "Test",
        accent: "#000",
        ingredients: [
          createIngredient("broth-1", "2 cups chicken broth"),
          revEggs,
        ],
      });
      expect(
        eggComp.items.find((i) => i.ingredient.id === "rev-eggs")?.isServingItem,
      ).toBe(true);

      // 4. Reversed-order post-comma texture/style modifier ("Peanut butter, creamy - 2 tbsp")
      const revPb = createIngredient("rev-pb", "Peanut butter, creamy - 2 tbsp");
      expect(revPb.quantityText).toBe("2");
      expect(revPb.unit).toBe("tbsp");
      expect(revPb.ingredientName).toBe("Peanut butter");
      expect(revPb.preparation).toBe("creamy");
      expect(revPb.groupKey).toBe("peanut-butter");
      expect(estimateIngredientWeight(revPb).grams).toBe(32.3);

      // 5. Plural regional & Romance aliases ("2 red capsicums", "2 poivrons rouges")
      const capsicums = createIngredient("pl-cap", "2 red capsicums");
      expect(capsicums.groupKey).toBe("bell-pepper");
      expect(estimateIngredientWeight(capsicums).grams).toBeGreaterThan(200);

      const poivrons = createIngredient("pl-fr", "2 poivrons rouges");
      expect(poivrons.groupKey).toBe("bell-pepper");
      expect(estimateIngredientWeight(poivrons).grams).toBeGreaterThan(200);

      // 6. Multilingual salt-and-pepper auto-split ("Salz und Pfeffer")
      const deSaltPepper = parseIngredientLines("Salz und Pfeffer, nach Geschmack").map(
        (p, idx) => createIngredient(`de-sp-${idx}`, "Salz und Pfeffer, nach Geschmack", p),
      );
      expect(deSaltPepper).toHaveLength(2);
      expect(deSaltPepper.map((i) => i.groupKey)).toEqual(["salt", "black-pepper"]);

      // 7. Miso paste & standalone shiitake
      const whiteMiso = createIngredient("miso-1", "1/4 cup white miso paste");
      const jpMiso = createIngredient("miso-2", "味噌 大さじ2");
      expect(whiteMiso.groupKey).toBe("miso");
      expect(jpMiso.groupKey).toBe("miso");
      expect(estimateIngredientWeight(whiteMiso).grams).toBe(68.8);
      expect(estimateIngredientWeight(jpMiso).grams).toBe(34.4);

      const shiitake = createIngredient("shii-1", "100 g Shiitake");
      expect(shiitake.groupKey).toBe("mushroom");
      expect(estimateIngredientWeight(shiitake).grams).toBe(100);
    });
  });
});
