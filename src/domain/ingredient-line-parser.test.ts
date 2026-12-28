import { describe, expect, it } from "vitest";
import { parseIngredientLine, parseIngredientLines } from "./ingredient-line-parser";

describe("parseIngredientLine", () => {
  it.each([
    [
      "225 g unsalted butter, softened",
      {
        quantityText: "225",
        unit: "g",
        alternateMeasurements: [],
        ingredientName: "unsalted butter",
        preparation: "softened",
        parseConfidence: "confirmed",
      },
    ],
    [
      "2 1/4 cups all-purpose flour",
      {
        quantityText: "2 1/4",
        unit: "cups",
        alternateMeasurements: [],
        ingredientName: "all-purpose flour",
        preparation: "",
        parseConfidence: "confirmed",
      },
    ],
    [
      "1½ tbsp vanilla extract",
      {
        quantityText: "1½",
        unit: "tbsp",
        alternateMeasurements: [],
        ingredientName: "vanilla extract",
        preparation: "",
        parseConfidence: "confirmed",
      },
    ],
    [
      "2 large eggs",
      {
        quantityText: "2",
        unit: "",
        alternateMeasurements: [],
        ingredientName: "large eggs",
        preparation: "",
        parseConfidence: "confirmed",
      },
    ],
    [
      "All-purpose flour",
      {
        quantityText: "",
        unit: "",
        alternateMeasurements: [],
        ingredientName: "All-purpose flour",
        preparation: "",
        parseConfidence: "confirmed",
      },
    ],
  ])("conservatively separates %s", (line, expected) => {
    expect(parseIngredientLine(line)).toMatchObject(expected);
  });

  it("flags package-size syntax for review without losing its parts", () => {
    expect(parseIngredientLine("1 (14 ounce) can diced tomatoes")).toEqual({
      quantityText: "1 (14 ounce)",
      unit: "can",
      alternateMeasurements: [],
      ingredientName: "diced tomatoes",
      preparation: "",
      parseConfidence: "suggested",
      parseNote: "Package size or count needs review.",
    });
  });

  it("keeps alternatives together and visible rather than silently choosing one", () => {
    const parsed = parseIngredientLine("1 cup butter or margarine");
    expect(parsed.ingredientName).toBe("butter or margarine");
    expect(parsed.parseConfidence).toBe("suggested");
  });

  it("flags possible multi-ingredient lines rather than splitting them", () => {
    const parsed = parseIngredientLine("Salt and pepper");
    expect(parsed.ingredientName).toBe("Salt and pepper");
    expect(parsed.parseConfidence).toBe("suggested");
  });

  it("does not remove preparation words unless their role is explicit", () => {
    const parsed = parseIngredientLine("2 tbsp finely chopped parsley");
    expect(parsed.ingredientName).toBe("finely chopped parsley");
    expect(parsed.parseConfidence).toBe("suggested");
  });

  it("separates a written mixed fraction, alternate metric measure, and preparation", () => {
    const parsed = parseIngredientLine(
      "2 and 1/4 cups (281g) all-purpose flour (spooned &amp; leveled)",
    );
    expect(parsed).toEqual({
      quantityText: "2 and 1/4",
      unit: "cups",
      alternateMeasurements: [{ quantityText: "281", unit: "g" }],
      ingredientName: "all-purpose flour",
      preparation: "spooned & leveled",
      parseConfidence: "suggested",
      parseNote: "Preparation or serving wording needs review.",
    });
  });

  it("still flags and inside an actual ingredient identity", () => {
    const parsed = parseIngredientLine("2 cups macaroni and cheese");
    expect(parsed.quantityText).toBe("2");
    expect(parsed.ingredientName).toBe("macaroni and cheese");
    expect(parsed.parseConfidence).toBe("suggested");
  });

  it("parses multiple slash-separated alternate measurements", () => {
    expect(
      parseIngredientLine(
        "3/4 cup (170g/12 Tbsp) unsalted butter, melted &amp; cooled for 5 minutes",
      ),
    ).toEqual({
      quantityText: "3/4",
      unit: "cup",
      alternateMeasurements: [
        { quantityText: "170", unit: "g" },
        { quantityText: "12", unit: "Tbsp" },
      ],
      ingredientName: "unsalted butter",
      preparation: "melted & cooled for 5 minutes",
      parseConfidence: "confirmed",
      parseNote: undefined,
    });
  });

  it("separates a reusable leading preparation phrase from identity", () => {
    expect(parseIngredientLine("3/4 cup (150g) packed light or dark brown sugar")).toEqual({
      quantityText: "3/4",
      unit: "cup",
      alternateMeasurements: [{ quantityText: "150", unit: "g" }],
      ingredientName: "light or dark brown sugar",
      preparation: "packed",
      parseConfidence: "suggested",
      parseNote: "Alternative, addition, or division wording needs review.",
    });
  });

  it("applies leading preparation parsing beyond brown sugar", () => {
    const parsed = parseIngredientLine("1 cup firmly packed chopped dates");
    expect(parsed.preparation).toBe("firmly packed");
    expect(parsed.ingredientName).toBe("chopped dates");
  });

  it("flags plus-separated composite ingredient lines without splitting them", () => {
    const parsed = parseIngredientLine(
      "1 large egg + 1 egg yolk, at room temperature",
    );
    expect(parsed.ingredientName).toBe("large egg + 1 egg yolk");
    expect(parsed.preparation).toBe("at room temperature");
    expect(parsed.parseConfidence).toBe("suggested");
  });

  it("strips leading 'of' after recognized units without altering ingredient names with 'of'", () => {
    expect(parseIngredientLine("1 cup of all-purpose flour")).toMatchObject({
      quantityText: "1",
      unit: "cup",
      ingredientName: "all-purpose flour",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("2 cloves of garlic")).toMatchObject({
      quantityText: "2",
      unit: "cloves",
      ingredientName: "garlic",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("1 (14 ounce) can of diced tomatoes")).toMatchObject({
      quantityText: "1 (14 ounce)",
      unit: "can",
      ingredientName: "diced tomatoes",
      parseConfidence: "suggested",
    });
    expect(parseIngredientLine("1 tsp bicarbonate of soda")).toMatchObject({
      quantityText: "1",
      unit: "tsp",
      ingredientName: "bicarbonate of soda",
      parseConfidence: "confirmed",
    });
  });

  it("recognizes common produce units, room-temperature preparation, and fraction entities", () => {
    expect(parseIngredientLine("2 sprigs fresh thyme")).toMatchObject({
      quantityText: "2",
      unit: "sprigs",
      ingredientName: "fresh thyme",
    });
    expect(parseIngredientLine("3 ribs celery, diced")).toMatchObject({
      quantityText: "3",
      unit: "ribs",
      ingredientName: "celery",
      preparation: "diced",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("4 strips bacon")).toMatchObject({
      quantityText: "4",
      unit: "strips",
      ingredientName: "bacon",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("1 (400g) tin chickpeas")).toMatchObject({
      quantityText: "1 (400g)",
      unit: "tin",
      ingredientName: "chickpeas",
      parseConfidence: "suggested",
    });
    expect(parseIngredientLine("1&frac12; cups room temperature butter")).toMatchObject({
      quantityText: "1½",
      unit: "cups",
      ingredientName: "butter",
      preparation: "room temperature",
    });
  });

  it("unwraps doubled trailing parentheses from recipe-plugin notes", () => {
    expect(
      parseIngredientLine("1 cup salted butter ((softened to room temperature))"),
    ).toMatchObject({
      quantityText: "1",
      unit: "cup",
      ingredientName: "salted butter",
      preparation: "softened to room temperature",
      parseConfidence: "suggested",
    });
    expect(parseIngredientLine("1 cup light brown sugar ((packed))")).toMatchObject({
      quantityText: "1",
      unit: "cup",
      ingredientName: "light brown sugar",
      preparation: "packed",
      parseConfidence: "suggested",
    });
    expect(
      parseIngredientLine("1 cup salted butter ((softened, room temperature))"),
    ).toMatchObject({
      quantityText: "1",
      unit: "cup",
      ingredientName: "salted butter",
      preparation: "softened, room temperature",
      parseConfidence: "suggested",
    });
  });

  it("parses space-separated Unicode mixed fractions, hyphenated fractions, and trailing measurements", () => {
    expect(parseIngredientLine("1 ½ cups all-purpose flour")).toMatchObject({
      quantityText: "1 ½",
      unit: "cups",
      ingredientName: "all-purpose flour",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("1-1/2 tsp baking soda")).toMatchObject({
      quantityText: "1-1/2",
      unit: "tsp",
      ingredientName: "baking soda",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("3-4 cloves garlic")).toMatchObject({
      quantityText: "3-4",
      unit: "cloves",
      ingredientName: "garlic",
      parseConfidence: "confirmed",
    });
    expect(
      parseIngredientLine("2 cups semisweet chocolate chips ((12oz))"),
    ).toEqual({
      quantityText: "2",
      unit: "cups",
      alternateMeasurements: [{ quantityText: "12", unit: "oz" }],
      ingredientName: "semisweet chocolate chips",
      preparation: "",
      parseConfidence: "confirmed",
      parseNote: undefined,
    });
  });

  it("combines compound same-ingredient measurements without splitting into two rows", () => {
    expect(parseIngredientLine("1 cup + 2 tbsp all-purpose flour")).toMatchObject({
      quantityText: "1",
      unit: "cup",
      additionalMeasurements: [{ quantityText: "2", unit: "tbsp" }],
      ingredientName: "all-purpose flour",
      parseConfidence: "confirmed",
    });

    expect(
      parseIngredientLines("1/2 cup + 2 tablespoons (115g) all-purpose flour"),
    ).toHaveLength(1);
  });

  it("parses multiplied package syntax, strips footnote-only notes, and cleans leading commas inside parentheticals", () => {
    expect(
      parseIngredientLine("1 x 340g/12oz can evaporated milk ((Note 1))"),
    ).toEqual({
      quantityText: "1 (340g/12oz)",
      unit: "can",
      alternateMeasurements: [],
      ingredientName: "evaporated milk",
      preparation: "",
      parseConfidence: "confirmed",
      parseNote: undefined,
    });

    expect(
      parseIngredientLine("1 x 395g/14oz can sweetened condensed milk ((Note 1))"),
    ).toEqual({
      quantityText: "1 (395g/14oz)",
      unit: "can",
      alternateMeasurements: [],
      ingredientName: "sweetened condensed milk",
      preparation: "",
      parseConfidence: "confirmed",
      parseNote: undefined,
    });

    expect(
      parseIngredientLine(
        "1 1/2 cups thickened cream / heavy cream (, or other whipping cream)",
      ),
    ).toEqual({
      quantityText: "1 1/2",
      unit: "cups",
      alternateMeasurements: [],
      ingredientName: "thickened cream / heavy cream",
      preparation: "or other whipping cream",
      parseConfidence: "suggested",
      parseNote: "Preparation or serving wording needs review.",
    });

    // Preserves real preparation while still stripping trailing footnote-only note.
    expect(
      parseIngredientLine("1 cup butter, softened ((Note 2))"),
    ).toMatchObject({
      ingredientName: "butter",
      preparation: "softened",
      parseConfidence: "confirmed",
    });

    // Strips nested footnote inside a WP Recipe Maker parenthetical note too.
    expect(
      parseIngredientLine(
        "1 cup thickened cream / heavy cream (, or regular full-fat cream (Note 2))",
      ),
    ).toMatchObject({
      quantityText: "1",
      unit: "cup",
      ingredientName: "thickened cream / heavy cream",
      preparation: "or regular full-fat cream",
      parseConfidence: "suggested",
    });

    // Strips container word directly following a size unit ("14 ounce can ...") without breaking "canned" or "cannellini".
    expect(
      parseIngredientLine("14 ounce can sweetened condensed milk ((396 g))"),
    ).toEqual({
      quantityText: "14",
      unit: "ounce",
      alternateMeasurements: [{ quantityText: "396", unit: "g" }],
      ingredientName: "sweetened condensed milk",
      preparation: "",
      parseConfidence: "confirmed",
      parseNote: undefined,
    });
    expect(parseIngredientLine("12 oz can of evaporated milk")).toMatchObject({
      quantityText: "12",
      unit: "oz",
      ingredientName: "evaporated milk",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("14 oz canned tomatoes")).toMatchObject({
      quantityText: "14",
      unit: "oz",
      ingredientName: "canned tomatoes",
    });
    expect(parseIngredientLine("14 oz cannellini beans")).toMatchObject({
      quantityText: "14",
      unit: "oz",
      ingredientName: "cannellini beans",
    });
  });

  it("parses shorthand dotted and abbreviated units without misreading nearby ingredient words", () => {
    expect(parseIngredientLine("1 c. all-purpose flour")).toEqual({
      quantityText: "1",
      unit: "c.",
      alternateMeasurements: [],
      ingredientName: "all-purpose flour",
      preparation: "",
      parseConfidence: "confirmed",
      parseNote: undefined,
    });
    expect(parseIngredientLine("1/3 c. milk")).toEqual({
      quantityText: "1/3",
      unit: "c.",
      alternateMeasurements: [],
      ingredientName: "milk",
      preparation: "",
      parseConfidence: "confirmed",
      parseNote: undefined,
    });
    expect(parseIngredientLine("1 pt. heavy cream, for whipping")).toEqual({
      quantityText: "1",
      unit: "pt.",
      alternateMeasurements: [],
      ingredientName: "heavy cream",
      preparation: "for whipping",
      parseConfidence: "confirmed",
      parseNote: undefined,
    });
    expect(parseIngredientLine("1 c. sugar, divided")).toEqual({
      quantityText: "1",
      unit: "c.",
      alternateMeasurements: [],
      ingredientName: "sugar",
      preparation: "divided",
      parseConfidence: "confirmed",
      parseNote: undefined,
    });

    // Related cookbook shorthand: qt., gal., T. vs t., tbs., pkg., compound & alternate shorthand.
    expect(parseIngredientLine("1 qt. chicken broth")).toMatchObject({
      quantityText: "1",
      unit: "qt.",
      ingredientName: "chicken broth",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("2 T. unsalted butter")).toMatchObject({
      quantityText: "2",
      unit: "T.",
      ingredientName: "unsalted butter",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("1 t. baking powder")).toMatchObject({
      quantityText: "1",
      unit: "t.",
      ingredientName: "baking powder",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("1 (8 oz.) pkg. cream cheese")).toMatchObject({
      quantityText: "1 (8 oz.)",
      unit: "pkg.",
      ingredientName: "cream cheese",
    });
    expect(parseIngredientLine("8 oz. pkg. cream cheese")).toMatchObject({
      quantityText: "8",
      unit: "oz.",
      ingredientName: "cream cheese",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("1 c. + 2 tbs. all-purpose flour")).toMatchObject({
      quantityText: "1",
      unit: "c.",
      additionalMeasurements: [{ quantityText: "2", unit: "tbs." }],
      ingredientName: "all-purpose flour",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("240 ml (1 c.) milk")).toMatchObject({
      quantityText: "240",
      unit: "ml",
      alternateMeasurements: [{ quantityText: "1", unit: "c." }],
      ingredientName: "milk",
      parseConfidence: "confirmed",
    });

    // Nearby negative checks: words starting with c/pt/t/pkg/in must NOT be mistaken for units.
    expect(parseIngredientLine("2 carrots")).toMatchObject({
      quantityText: "2",
      unit: "",
      ingredientName: "carrots",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("1 celery stalk")).toMatchObject({
      quantityText: "1",
      unit: "",
      ingredientName: "celery stalk",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("1 packaged salad")).toMatchObject({
      quantityText: "1",
      unit: "",
      ingredientName: "packaged salad",
      parseConfidence: "confirmed",
    });
  });

  it("keeps coordinate leading adjectives together instead of splitting at the adjective comma", () => {
    expect(
      parseIngredientLine(
        "1 pound (450 g) boneless, skinless chicken thighs (4 to 5 thighs)",
      ),
    ).toEqual({
      quantityText: "1",
      unit: "pound",
      alternateMeasurements: [{ quantityText: "450", unit: "g" }],
      ingredientName: "boneless, skinless chicken thighs",
      preparation: "4 to 5 thighs",
      parseConfidence: "suggested",
      parseNote: "Preparation or serving wording needs review.",
    });

    expect(
      parseIngredientLine("1 boneless, skinless chicken breast (about 175g)"),
    ).toEqual({
      quantityText: "1",
      unit: "",
      alternateMeasurements: [{ quantityText: "about 175", unit: "g" }],
      ingredientName: "boneless, skinless chicken breast",
      preparation: "",
      parseConfidence: "confirmed",
      parseNote: undefined,
    });

    // Extrapolated multi-adjective + trailing preparation cases:
    expect(
      parseIngredientLine(
        "1 lb boneless, skinless chicken thighs, cut into 1-inch pieces",
      ),
    ).toMatchObject({
      quantityText: "1",
      unit: "lb",
      ingredientName: "boneless, skinless chicken thighs",
      preparation: "cut into 1-inch pieces",
      parseConfidence: "confirmed",
    });
    expect(
      parseIngredientLine("1 lb raw, peeled, deveined shrimp, tails removed"),
    ).toMatchObject({
      quantityText: "1",
      unit: "lb",
      ingredientName: "raw, peeled, deveined shrimp",
      preparation: "tails removed",
      parseConfidence: "confirmed",
    });
    expect(
      parseIngredientLine("2 cups fresh, ripe tomatoes, seeded and diced"),
    ).toMatchObject({
      quantityText: "2",
      unit: "cups",
      ingredientName: "fresh, ripe tomatoes",
      preparation: "seeded and diced",
      parseConfidence: "confirmed",
    });
    expect(
      parseIngredientLine("1 boneless, skinless chicken breast (about 175g), diced"),
    ).toMatchObject({
      quantityText: "1",
      unit: "",
      alternateMeasurements: [{ quantityText: "about 175", unit: "g" }],
      ingredientName: "boneless, skinless chicken breast",
      preparation: "diced",
      parseConfidence: "confirmed",
    });
    expect(
      parseIngredientLine("1 cup softened, unsalted butter"),
    ).toMatchObject({
      quantityText: "1",
      unit: "cup",
      ingredientName: "unsalted butter",
      preparation: "softened",
      parseConfidence: "confirmed",
    });

    // Nearby negative checks: real food nouns before a comma MUST still split preparation.
    expect(parseIngredientLine("1 orange, peeled and segmented")).toMatchObject({
      quantityText: "1",
      unit: "",
      ingredientName: "orange",
      preparation: "peeled and segmented",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("2 cups greens, washed")).toMatchObject({
      quantityText: "2",
      unit: "cups",
      ingredientName: "greens",
      preparation: "washed",
      parseConfidence: "confirmed",
    });
  });

  it("recognizes informal count units and promotes quantifiable parenthetical weight/volume measures safely", () => {
    // Promotes same-family parenthetical volume ("4 cups") instead of informal "1 batch".
    expect(
      parseIngredientLine(
        "1 batch homemade egg noodles (, or 4 cups dry egg noodles, farfalle or other bite-size pasta)",
      ),
    ).toEqual({
      quantityText: "4",
      unit: "cups",
      alternateMeasurements: [],
      ingredientName: "homemade egg noodles",
      preparation: "or 4 cups dry egg noodles, farfalle or other bite-size pasta",
      parseConfidence: "suggested",
      parseNote: "Used quantifiable parenthetical measurement — verify.",
    });

    // Direct parenthetical measure + prep on informal unit ("bunch", "box", "loaf").
    expect(
      parseIngredientLine("1 bunch fresh cilantro (about 1/2 cup chopped)"),
    ).toMatchObject({
      quantityText: "about 1/2",
      unit: "cup",
      ingredientName: "fresh cilantro",
      preparation: "chopped",
    });
    expect(parseIngredientLine("1 box farfalle (16 oz, uncooked)")).toMatchObject({
      quantityText: "16",
      unit: "oz",
      ingredientName: "farfalle",
      preparation: "uncooked",
    });
    expect(parseIngredientLine("1 box penne (16 oz)")).toMatchObject({
      quantityText: "16",
      unit: "oz",
      ingredientName: "penne",
      preparation: "",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("1 loaf crusty bread (about 1 lb / 450g)")).toMatchObject({
      quantityText: "about 1",
      unit: "lb",
      alternateMeasurements: [{ quantityText: "450", unit: "g" }],
      ingredientName: "crusty bread",
      preparation: "",
    });

    // Negative check 1: standard unit + different ingredient in "or" parenthetical must NOT overwrite primary.
    expect(parseIngredientLine("1 cup butter (or 150g margarine)")).toMatchObject({
      quantityText: "1",
      unit: "cup",
      alternateMeasurements: [],
      ingredientName: "butter",
      preparation: "or 150g margarine",
    });

    // Negative check 2: informal unit with non-matching "or" ingredient must NOT promote its measure.
    expect(
      parseIngredientLine("1 batch homemade egg noodles (or 2 cups shredded carrots)"),
    ).toMatchObject({
      quantityText: "1",
      unit: "batch",
      alternateMeasurements: [],
      ingredientName: "homemade egg noodles",
      preparation: "or 2 cups shredded carrots",
    });

    // Negative check 3: informal unit without quantifiable parenthetical keeps the informal unit.
    expect(parseIngredientLine("1 batch pie dough (makes 2 crusts)")).toMatchObject({
      quantityText: "1",
      unit: "batch",
      alternateMeasurements: [],
      ingredientName: "pie dough",
      preparation: "makes 2 crusts",
    });
  });

  it("separates comma-free trailing preparation phrases (such as BBC Good Food JSON-LD) without stripping leading participles", () => {
    expect(parseIngredientLine("2-3 mushrooms thinly sliced")).toMatchObject({
      quantityText: "2-3",
      unit: "",
      ingredientName: "mushrooms",
      preparation: "thinly sliced",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("2 spring onions shredded")).toMatchObject({
      quantityText: "2",
      unit: "",
      ingredientName: "spring onions",
      preparation: "shredded",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("1 garlic clove finely chopped")).toMatchObject({
      quantityText: "1",
      unit: "",
      ingredientName: "garlic clove",
      preparation: "finely chopped",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("2 tbsp  sweetcorn canned or frozen")).toMatchObject({
      quantityText: "2",
      unit: "tbsp",
      ingredientName: "sweetcorn",
      preparation: "canned or frozen",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("2 tsp  soy sauce plus extra for serving")).toMatchObject({
      quantityText: "2",
      unit: "tsp",
      ingredientName: "soy sauce",
      preparation: "plus extra for serving",
      parseConfidence: "confirmed",
    });
    expect(parseIngredientLine("1 tsp chopped  fresh ginger")).toMatchObject({
      quantityText: "1",
      unit: "tsp",
      ingredientName: "chopped fresh ginger",
      preparation: "",
    });

    // Negative nearby checks: leading participles and non-prep nouns stay intact.
    expect(parseIngredientLine("1 cup diced tomatoes")).toMatchObject({
      ingredientName: "diced tomatoes",
      preparation: "",
    });
    expect(parseIngredientLine("1 cup fresh or frozen blueberries")).toMatchObject({
      ingredientName: "fresh or frozen blueberries",
      preparation: "",
    });
    expect(parseIngredientLine("1 tsp lemon zest")).toMatchObject({
      ingredientName: "lemon zest",
      preparation: "",
    });
  });

  it("parses semicolon/comma alternates, dual-unit shorthands, slash/or secondary measures, and non-container total counts", () => {
    expect(
      parseIngredientLine(
        "1/2 cup (8 Tbsp; 113g) unsalted butter, softened to room temperature",
      ),
    ).toMatchObject({
      quantityText: "1/2",
      unit: "cup",
      alternateMeasurements: [
        { quantityText: "8", unit: "Tbsp" },
        { quantityText: "113", unit: "g" },
      ],
      ingredientName: "unsalted butter",
      preparation: "softened to room temperature",
    });

    expect(
      parseIngredientLine("1 and 1/3 cups (320g/ml) warm water (about 110°F/43°C)"),
    ).toMatchObject({
      quantityText: "1 and 1/3",
      unit: "cups",
      alternateMeasurements: [
        { quantityText: "320", unit: "g" },
        { quantityText: "320", unit: "ml" },
      ],
      ingredientName: "warm water",
      preparation: "about 110°F/43°C",
    });

    expect(
      parseIngredientLine("1.5 lb / 750 g chicken thigh fillets, cut into bite size pieces"),
    ).toMatchObject({
      quantityText: "1.5",
      unit: "lb",
      alternateMeasurements: [{ quantityText: "750", unit: "g" }],
      ingredientName: "chicken thigh fillets",
      preparation: "cut into bite size pieces",
    });

    expect(
      parseIngredientLine(
        "1 rounded tbsp or 4 tsp Thai green curry paste (you can't fit the tablespoon into some of the jars)",
      ),
    ).toMatchObject({
      quantityText: "1",
      unit: "rounded tbsp",
      alternateMeasurements: [{ quantityText: "4", unit: "tsp" }],
      ingredientName: "Thai green curry paste",
    });

    // Non-container multi-item count keeps total weight in alternateMeasurements (not package multiplier).
    expect(
      parseIngredientLine("28 (42 grams,⅓ cup) whole raw cashews (soaked in hot water)"),
    ).toMatchObject({
      quantityText: "28",
      unit: "",
      alternateMeasurements: [
        { quantityText: "42", unit: "grams" },
        { quantityText: "⅓", unit: "cup" },
      ],
      ingredientName: "whole raw cashews",
      preparation: "soaked in hot water",
    });

    // Explicit package size is NOT overwritten by trailing volume estimate on informal container unit.
    expect(
      parseIngredientLine("1 (14-oz) can crushed tomatoes (about 1¾ cups)"),
    ).toMatchObject({
      quantityText: "1 (14-oz)",
      unit: "can",
      alternateMeasurements: [{ quantityText: "about 1¾", unit: "cups" }],
      ingredientName: "crushed tomatoes",
    });
  });

  it("handles whole spice cloves, unquantified imprecise units, optional prefix, footnote stars, and chained trailing prep", () => {
    // Whole spice "cloves" must not be misread as the garlic unit "cloves".
    expect(parseIngredientLine("2 to 4 cloves ((optional))")).toMatchObject({
      quantityText: "2 to 4",
      unit: "",
      ingredientName: "cloves",
      preparation: "optional",
    });
    // Garlic cloves unit still works cleanly.
    expect(parseIngredientLine("2 cloves garlic, crushed")).toMatchObject({
      quantityText: "2",
      unit: "cloves",
      ingredientName: "garlic",
      preparation: "crushed",
    });

    expect(parseIngredientLine("Pinch of salt")).toMatchObject({
      quantityText: "",
      unit: "Pinch",
      ingredientName: "salt",
    });
    expect(parseIngredientLine("sprinkle of cornmeal, for dusting the pan")).toMatchObject({
      quantityText: "",
      unit: "sprinkle",
      ingredientName: "cornmeal",
      preparation: "for dusting the pan",
    });
    expect(parseIngredientLine("thumb-sized piece ginger grated")).toMatchObject({
      quantityText: "",
      unit: "thumb-sized piece",
      ingredientName: "ginger",
      preparation: "grated",
    });
    expect(
      parseIngredientLine("small bunch coriander stalks and leaves chopped separately"),
    ).toMatchObject({
      quantityText: "",
      unit: "small bunch",
      ingredientName: "coriander stalks and leaves",
      preparation: "chopped separately",
    });
    expect(
      parseIngredientLine("1 green chilli deseeded and finely chopped (optional)"),
    ).toMatchObject({
      quantityText: "1",
      unit: "",
      ingredientName: "green chilli",
      preparation: "deseeded and finely chopped, optional",
    });
    expect(parseIngredientLine("225g new potatoes cut into chunks")).toMatchObject({
      quantityText: "225",
      unit: "g",
      ingredientName: "new potatoes",
      preparation: "cut into chunks",
    });
    expect(
      parseIngredientLine("1 cup tomato passata (aka tomato puree) ((Note 4))"),
    ).toMatchObject({
      quantityText: "1",
      unit: "cup",
      ingredientName: "tomato passata",
      preparation: "aka tomato puree",
    });
    expect(
      parseIngredientLine("2 pounds thinly-sliced beef (rib eye or top sirloin) - see note"),
    ).toMatchObject({
      quantityText: "2",
      unit: "pounds",
      ingredientName: "thinly-sliced beef",
      preparation: "rib eye or top sirloin",
    });
    expect(
      parseIngredientLine("1 lb flank steak* (very thinly sliced)"),
    ).toMatchObject({
      quantityText: "1",
      unit: "lb",
      ingredientName: "flank steak",
      preparation: "very thinly sliced",
    });
    expect(
      parseIngredientLine("optional: 3/4 cup (90g) chopped pecans or walnuts"),
    ).toMatchObject({
      quantityText: "3/4",
      unit: "cup",
      alternateMeasurements: [{ quantityText: "90", unit: "g" }],
      ingredientName: "chopped pecans or walnuts",
      preparation: "optional",
    });
  });
});

describe("parseIngredientLines", () => {
  it("auto-splits additive multi-ingredient lines while propagating shared preparation", () => {
    const parts = parseIngredientLines(
      "1 large egg + 1 egg yolk, at room temperature",
    );
    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatchObject({
      quantityText: "1",
      unit: "",
      ingredientName: "large egg",
      preparation: "at room temperature",
      parseConfidence: "suggested",
    });
    expect(parts[1]).toMatchObject({
      quantityText: "1",
      unit: "",
      ingredientName: "egg yolk",
      preparation: "at room temperature",
      parseConfidence: "suggested",
    });
  });

  it("auto-splits combined salt and pepper seasoning lines while keeping shared 'to taste' notes", () => {
    const seaSaltPepper = parseIngredientLines(
      "Fine sea salt and freshly ground black pepper, to taste",
    );
    expect(seaSaltPepper).toEqual([
      {
        quantityText: "",
        unit: "",
        alternateMeasurements: [],
        ingredientName: "Fine sea salt",
        preparation: "to taste",
        parseConfidence: "confirmed",
        parseNote: undefined,
      },
      {
        quantityText: "",
        unit: "",
        alternateMeasurements: [],
        ingredientName: "freshly ground black pepper",
        preparation: "to taste",
        parseConfidence: "confirmed",
        parseNote: undefined,
      },
    ]);

    const barePair = parseIngredientLines("Salt & pepper to taste");
    expect(barePair).toHaveLength(2);
    expect(barePair[0]).toMatchObject({
      ingredientName: "Salt",
      preparation: "to taste",
      parseConfidence: "confirmed",
    });
    expect(barePair[1]).toMatchObject({
      ingredientName: "pepper",
      preparation: "to taste",
      parseConfidence: "confirmed",
    });

    const parenPair = parseIngredientLines("salt and pepper (to taste)");
    expect(parenPair).toHaveLength(2);
    expect(parenPair[0]).toMatchObject({
      ingredientName: "salt",
      preparation: "to taste",
      parseConfidence: "confirmed",
    });
    expect(parenPair[1]).toMatchObject({
      ingredientName: "pepper",
      preparation: "to taste",
      parseConfidence: "confirmed",
    });
  });

  it("does not split written mixed fractions or single-dish 'and' phrases", () => {
    expect(parseIngredientLines("2 and 1/4 cups all-purpose flour")).toHaveLength(1);
    expect(parseIngredientLines("2 cups macaroni and cheese")).toHaveLength(1);
    expect(parseIngredientLines("1 cup half and half")).toHaveLength(1);
    expect(parseIngredientLines("1 cup light or dark brown sugar")).toHaveLength(1);
  });
});
