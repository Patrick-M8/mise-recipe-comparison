import { describe, expect, it } from "vitest";
import {
  parseIngredientLineWithCrf,
  tagIngredientLineWithCrf,
} from "./ingredient-crf-tagger";
import { parseIngredientLine } from "./ingredient-line-parser";
import { tokenizeIngredientLine } from "./ingredient-tokenizer";

describe("tokenizeIngredientLine", () => {
  it("tokenizes glued units, European decimals, French multi-word units, and CJK counters", () => {
    expect(tokenizeIngredientLine("250g flour").map((t) => t.text)).toEqual([
      "250",
      "g",
      "flour",
    ]);
    expect(
      tokenizeIngredientLine("2 c. à s. d'huile d'olive").map((t) => t.text),
    ).toEqual(["2", "c. à s.", "d'huile", "d'olive"]);
    expect(
      tokenizeIngredientLine("1,5 kg Kartoffeln, geschält").map((t) => t.text),
    ).toEqual(["1,5", "kg", "Kartoffeln", ",", "geschält"]);
    expect(
      tokenizeIngredientLine("大さじ2 醤油").map((t) => t.text),
    ).toEqual(["大さじ", "2", "醤油"]);
    expect(
      tokenizeIngredientLine("玉ねぎ 1個").map((t) => t.text),
    ).toEqual(["玉ねぎ", "1", "個"]);
  });

  it("tracks parenthetical depth and clause delimiter flags accurately", () => {
    const tokens = tokenizeIngredientLine("Flour, sifted - 250g (2 cups)");
    const sifted = tokens.find((t) => t.text === "sifted");
    const grams = tokens.find((t) => t.text === "g");
    const cups = tokens.find((t) => t.text === "cups");
    expect(sifted?.afterComma).toBe(true);
    expect(sifted?.afterDash).toBe(false);
    expect(grams?.afterDash).toBe(true);
    expect(grams?.parenDepth).toBe(0);
    expect(cups?.parenDepth).toBe(1);
  });
});

describe("Linear-Chain CRF sequence tagger", () => {
  it("decodes reversed-order colon, dash, comma, and space cookbook styles with strong margins", () => {
    const colon = parseIngredientLineWithCrf(
      "Chicken thighs, boneless: 1.5 lbs (750g), cut into chunks",
    );
    expect(colon.quantityText).toBe("1.5");
    expect(colon.unit).toBe("lbs");
    expect(colon.alternateMeasurements).toEqual([{ quantityText: "750", unit: "g" }]);
    expect(colon.ingredientName).toBe("Chicken thighs");
    expect(colon.preparation).toContain("boneless");
    expect(colon.preparation).toContain("cut into chunks");
    expect(colon.parseConfidence).toBe("confirmed");

    const dash = parseIngredientLineWithCrf(
      "All-purpose flour, sifted - 250 g (2 cups)",
    );
    expect(dash.quantityText).toBe("250");
    expect(dash.unit).toBe("g");
    expect(dash.alternateMeasurements).toEqual([{ quantityText: "2", unit: "cups" }]);
    expect(dash.ingredientName).toBe("All-purpose flour");
    expect(dash.preparation).toBe("sifted");

    const comma = parseIngredientLineWithCrf("Garlic, 3 cloves, minced");
    expect(comma.quantityText).toBe("3");
    expect(comma.unit).toBe("cloves");
    expect(comma.ingredientName).toBe("Garlic");
    expect(comma.preparation).toBe("minced");

    const parenSpace = parseIngredientLineWithCrf("Soy sauce (low-sodium) 2 Tbsp");
    expect(parenSpace.quantityText).toBe("2");
    expect(parenSpace.unit).toBe("Tbsp");
    expect(parenSpace.ingredientName).toBe("Soy sauce");
    expect(parenSpace.preparation).toBe("low-sodium");

    const emDash = parseIngredientLineWithCrf("Olive oil — 2 tbsp (for frying)");
    expect(emDash.quantityText).toBe("2");
    expect(emDash.unit).toBe("tbsp");
    expect(emDash.ingredientName).toBe("Olive oil");
    expect(emDash.preparation).toBe("for frying");

    const countColon = parseIngredientLineWithCrf("Eggs: 2 large, beaten");
    expect(countColon.quantityText).toBe("2");
    expect(countColon.unit).toBe("");
    expect(countColon.ingredientName).toBe("large Eggs");
    expect(countColon.preparation).toBe("beaten");

    const tagged = tagIngredientLineWithCrf("Farine de blé : 250 g");
    expect(tagged.minTokenMargin).toBeGreaterThan(2);
  });

  it("decodes Japanese prefix-unit and reversed-order CJK ingredient lines", () => {
    const prefix = parseIngredientLineWithCrf("大さじ2 醤油");
    expect(prefix.quantityText).toBe("2");
    expect(prefix.unit).toBe("大さじ");
    expect(prefix.ingredientName).toBe("醤油");

    const prefixFrac = parseIngredientLineWithCrf("小さじ1/2 塩");
    expect(prefixFrac.quantityText).toBe("1/2");
    expect(prefixFrac.unit).toBe("小さじ");
    expect(prefixFrac.ingredientName).toBe("塩");

    const reversedJa = parseIngredientLineWithCrf("醤油 大さじ2");
    expect(reversedJa.quantityText).toBe("2");
    expect(reversedJa.unit).toBe("大さじ");
    expect(reversedJa.ingredientName).toBe("醤油");

    const metricJa = parseIngredientLineWithCrf("鶏もも肉 300g");
    expect(metricJa.quantityText).toBe("300");
    expect(metricJa.unit).toBe("g");
    expect(metricJa.ingredientName).toBe("鶏もも肉");

    const counterJa = parseIngredientLineWithCrf("玉ねぎ 1個");
    expect(counterJa.quantityText).toBe("1");
    expect(counterJa.unit).toBe("個");
    expect(counterJa.ingredientName).toBe("玉ねぎ");
  });

  it("integrates seamlessly through parseIngredientLine for international & reversed formats while guarding non-measurement digits", () => {
    // Reversed & multilingual formats routed through parseIngredientLine
    expect(parseIngredientLine("Farine de blé : 250 g")).toMatchObject({
      quantityText: "250",
      unit: "g",
      ingredientName: "Farine de blé",
    });
    expect(parseIngredientLine("Olivenöl, 2 EL")).toMatchObject({
      quantityText: "2",
      unit: "EL",
      ingredientName: "Olivenöl",
    });
    expect(parseIngredientLine("25 cl de crème liquide")).toMatchObject({
      quantityText: "25",
      unit: "cl",
      ingredientName: "crème liquide",
    });
    expect(parseIngredientLine("2 c. à s. d'huile d'olive")).toMatchObject({
      quantityText: "2",
      unit: "c. à s.",
      ingredientName: "huile d'olive",
    });
    expect(parseIngredientLine("1,5 kg Kartoffeln, geschält")).toMatchObject({
      quantityText: "1,5",
      unit: "kg",
      ingredientName: "Kartoffeln",
      preparation: "geschält",
    });
    expect(parseIngredientLine("大さじ2 醤油")).toMatchObject({
      quantityText: "2",
      unit: "大さじ",
      ingredientName: "醤油",
    });

    // Nearby negative guards: embedded digits that are NOT quantities must stay unquantified
    expect(parseIngredientLine("2% milk")).toMatchObject({
      quantityText: "",
      unit: "",
      ingredientName: "2% milk",
    });
    expect(parseIngredientLine("Tipo 00 flour")).toMatchObject({
      quantityText: "",
      unit: "",
      ingredientName: "Tipo 00 flour",
    });
    expect(parseIngredientLine("Chinese 5-spice powder")).toMatchObject({
      quantityText: "",
      unit: "",
      ingredientName: "Chinese 5-spice powder",
    });
    expect(parseIngredientLine("Salt (see note 1)")).toMatchObject({
      quantityText: "",
      unit: "",
      ingredientName: "Salt",
    });
    expect(
      parseIngredientLine("Boneless chicken thighs, cut into 1 inch cubes"),
    ).toMatchObject({
      quantityText: "",
      unit: "",
      ingredientName: "Boneless chicken thighs",
      preparation: "cut into 1 inch cubes",
    });
  });
});
