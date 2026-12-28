import { describe, expect, it } from "vitest";
import { createIngredient } from "./ingredient-normalization";
import { estimateIngredientWeight } from "./weight-normalization";

describe("estimateIngredientWeight", () => {
  it("converts exact mass units directly", () => {
    expect(
      estimateIngredientWeight(createIngredient("1", "225 g unsalted butter")),
    ).toMatchObject({ grams: 225, confidence: "exact" });
    expect(
      estimateIngredientWeight(createIngredient("2", "8 oz cream cheese")),
    ).toMatchObject({ grams: 226.8, confidence: "exact" });
    expect(
      estimateIngredientWeight(createIngredient("3", "2 sticks unsalted butter")),
    ).toMatchObject({ grams: 226.8, confidence: "exact" });
  });

  it("prefers explicit recipe alternate gram/oz weights over volume estimation", () => {
    // Volume estimate would be 2.25 * 120 = 270g; recipe explicitly states 281g.
    expect(
      estimateIngredientWeight(
        createIngredient(
          "1",
          "2 and 1/4 cups (281g) all-purpose flour (spooned & leveled)",
        ),
      ),
    ).toMatchObject({
      grams: 281,
      confidence: "exact",
      source: "Recipe alternate (281 g)",
    });

    // Trailing ((12oz)) gives exact 340.2g instead of 2 cups volume estimate.
    expect(
      estimateIngredientWeight(
        createIngredient("2", "2 cups semisweet chocolate chips ((12oz))"),
      ),
    ).toMatchObject({
      grams: 340.2,
      confidence: "exact",
      source: "Recipe alternate (12 oz)",
    });
  });

  it("estimates staple volume and count ingredients using distinct densities", () => {
    expect(
      estimateIngredientWeight(createIngredient("1", "2 cups all-purpose flour")),
    ).toMatchObject({ grams: 240, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("2", "1 cup granulated sugar")),
    ).toMatchObject({ grams: 200, confidence: "estimated" });
    // Negative nearby check: powdered sugar is much lighter than granulated sugar.
    expect(
      estimateIngredientWeight(createIngredient("3", "1 cup powdered sugar")),
    ).toMatchObject({ grams: 120, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("4", "2 large eggs")),
    ).toMatchObject({ grams: 100, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("5", "1 egg yolk")),
    ).toMatchObject({ grams: 18, confidence: "estimated" });
  });

  it("uses distinct USDA density for peanut butter and leaves unlisted butter-like spreads unconvertible", () => {
    // Peanut butter uses its own USDA FDC density (258g/cup), never butter's 227g/cup.
    expect(
      estimateIngredientWeight(createIngredient("1", "1 cup peanut butter")),
    ).toMatchObject({ grams: 258, confidence: "estimated" });
    // Negative nearby check: unlisted butter-like items must stay unconvertible rather than borrowing butter's density.
    expect(
      estimateIngredientWeight(createIngredient("2", "1 cup apple butter")),
    ).toMatchObject({ grams: null, confidence: "unconvertible" });
    expect(
      estimateIngredientWeight(createIngredient("3", "All-purpose flour")),
    ).toMatchObject({ grams: null, confidence: "unconvertible" });
  });

  it("converts package net weights and package fluid volumes accurately", () => {
    // 2 × 14.5 oz = 29 oz = 822.1 g
    expect(
      estimateIngredientWeight(
        createIngredient("can-1", "2 (14.5 oz) cans diced tomatoes"),
      ),
    ).toMatchObject({
      grams: 822.1,
      confidence: "exact",
      source: "Package weight (2 × 14.5 oz)",
    });

    // 1 × 400 g tin chickpeas = 400 g
    expect(
      estimateIngredientWeight(createIngredient("can-2", "1 (400g) tin chickpeas")),
    ).toMatchObject({
      grams: 400,
      confidence: "exact",
      source: "Package weight (1 × 400 g)",
    });

    // 1 × 13.5 fl oz can coconut milk @ 240 g/cup = 405 g
    expect(
      estimateIngredientWeight(
        createIngredient("can-3", "1 (13.5 fl oz) can full-fat coconut milk"),
      ),
    ).toMatchObject({
      grams: 405,
      confidence: "estimated",
    });
  });

  it("estimates size-aware produce counts, culinary units, and prep-aware cup densities", () => {
    expect(
      estimateIngredientWeight(createIngredient("c-sm", "2 small carrots")),
    ).toMatchObject({ grams: 100, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("c-md", "2 medium carrots")),
    ).toMatchObject({ grams: 122, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("c-def", "2 carrots")),
    ).toMatchObject({ grams: 122, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("c-lg", "2 large carrots")),
    ).toMatchObject({ grams: 144, confidence: "estimated" });

    expect(
      estimateIngredientWeight(createIngredient("g-1", "4 cloves garlic, minced")),
    ).toMatchObject({ grams: 12, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("cel-1", "3 ribs celery, diced")),
    ).toMatchObject({ grams: 120, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("bac-1", "4 strips bacon")),
    ).toMatchObject({ grams: 112, confidence: "estimated" });

    // Prep-aware density: cooked white rice (158 g/cup) vs uncooked white rice (185 g/cup).
    expect(
      estimateIngredientWeight(createIngredient("rice-1", "2 cups white rice, cooked")),
    ).toMatchObject({ grams: 316, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("rice-2", "2 cups white rice")),
    ).toMatchObject({ grams: 370, confidence: "estimated" });

    // USDA ginger root knob / 1-inch piece converts cleanly; ambiguous "servings" stays unconvertible.
    expect(
      estimateIngredientWeight(createIngredient("gin-1", "1 inch fresh ginger")),
    ).toMatchObject({ grams: 24, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("gin-2", "1 knob fresh ginger")),
    ).toMatchObject({ grams: 24, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("ramen-1", "2 servings fresh ramen noodles")),
    ).toMatchObject({ grams: null, confidence: "unconvertible" });
  });

  it("honors local user gram overrides first", () => {
    expect(
      estimateIngredientWeight(createIngredient("pb-1", "1 cup peanut butter"), {
        "pb-1": 258,
      }),
    ).toMatchObject({
      grams: 258,
      confidence: "override",
      source: "Local gram override",
    });
  });

  it("sums compound measurements on a single ingredient line", () => {
    // 1 cup (120 g) + 2 tbsp (15 g) = 135 g
    expect(
      estimateIngredientWeight(
        createIngredient("flour-1", "1 cup + 2 tbsp all-purpose flour"),
      ),
    ).toMatchObject({
      grams: 135,
      confidence: "estimated",
      source: "Estimated: 1 cup + 2 tbsp",
    });
  });

  it("prefers explicit metric weights inside multiplied slash package specs instead of assuming can sizes", () => {
    expect(
      estimateIngredientWeight(
        createIngredient("evap-1", "1 x 340g/12oz can evaporated milk ((Note 1))"),
      ),
    ).toMatchObject({
      grams: 340,
      confidence: "exact",
      source: "Package weight (1 × 340 g)",
    });

    expect(
      estimateIngredientWeight(
        createIngredient(
          "cond-1",
          "1 x 395g/14oz can sweetened condensed milk ((Note 1))",
        ),
      ),
    ).toMatchObject({
      grams: 395,
      confidence: "exact",
      source: "Package weight (1 × 395 g)",
    });

    // Prefers metric grams even when imperial oz is written first, and scales by count.
    expect(
      estimateIngredientWeight(
        createIngredient("tom-2", "2 x 14oz/400g cans diced tomatoes"),
      ),
    ).toMatchObject({
      grams: 800,
      confidence: "exact",
      source: "Package weight (2 × 400 g)",
    });

    // Unweighted bare can stays unconvertible rather than assuming a 12oz/14oz default.
    expect(
      estimateIngredientWeight(createIngredient("evap-bare", "1 can evaporated milk")),
    ).toMatchObject({
      grams: null,
      confidence: "unconvertible",
    });

    // Full-fat milk and cooking salt / kosher salt quantify cleanly via their normalized staple keys.
    expect(
      estimateIngredientWeight(createIngredient("ffm-1", "1 cup full-fat milk")),
    ).toMatchObject({ grams: 240, confidence: "estimated" });
    expect(
      estimateIngredientWeight(
        createIngredient("cs-1", "1/2 tsp cooking salt / kosher salt"),
      ),
    ).toMatchObject({ grams: 3, confidence: "estimated" });
  });

  it("converts shorthand volume and mass abbreviations accurately, preserving T. vs t. case", () => {
    // 1 c. all-purpose flour = 120 g
    expect(
      estimateIngredientWeight(createIngredient("sh-1", "1 c. all-purpose flour")),
    ).toMatchObject({ grams: 120, confidence: "estimated" });
    // 1/3 c. milk @ 240 g/cup = 80 g
    expect(
      estimateIngredientWeight(createIngredient("sh-2", "1/3 c. milk")),
    ).toMatchObject({ grams: 80, confidence: "estimated" });
    // 1 pt. heavy cream = 2 cups @ 240 g/cup = 480 g
    expect(
      estimateIngredientWeight(
        createIngredient("sh-3", "1 pt. heavy cream, for whipping"),
      ),
    ).toMatchObject({ grams: 480, confidence: "estimated" });
    // 1 c. sugar, divided = 200 g
    expect(
      estimateIngredientWeight(createIngredient("sh-4", "1 c. sugar, divided")),
    ).toMatchObject({ grams: 200, confidence: "estimated" });
    // Case-sensitive shorthand: 1 T. butter (14.2 g) vs 1 t. butter (4.7 g)
    expect(
      estimateIngredientWeight(createIngredient("sh-5", "1 T. unsalted butter")),
    ).toMatchObject({ grams: 14.2, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("sh-6", "1 t. unsalted butter")),
    ).toMatchObject({ grams: 4.7, confidence: "estimated" });
    // Package shorthand: 8 oz. pkg. cream cheese = 226.8 g exact
    expect(
      estimateIngredientWeight(createIngredient("sh-7", "8 oz. pkg. cream cheese")),
    ).toMatchObject({ grams: 226.8, confidence: "exact" });

    // Coordinate-adjective chicken lines resolve both exact/alternate weights and chicken group keys.
    const thighs = createIngredient(
      "ch-1",
      "1 pound (450 g) boneless, skinless chicken thighs (4 to 5 thighs)",
    );
    expect(thighs.groupKey).toBe("chicken-thigh");
    expect(estimateIngredientWeight(thighs)).toMatchObject({
      grams: 453.6,
      confidence: "exact",
    });

    const breast = createIngredient(
      "ch-2",
      "1 boneless, skinless chicken breast (about 175g)",
    );
    expect(breast.groupKey).toBe("chicken-breast");
    expect(estimateIngredientWeight(breast)).toMatchObject({
      grams: 175,
      confidence: "estimated",
    });
  });

  it("uses verified alternative-density consensus for 'A or B' lines only when both sides agree within 5%", () => {
    // 900ml chicken or vegetable stock: both chicken-broth and vegetable-broth are 240 g/cup -> 913 g
    const stock = createIngredient(
      "alt-1",
      "900ml chicken or vegetable stock (or Miso soup mix)",
    );
    expect(stock.groupKey).toBe("chicken-or-vegetable-stock");
    expect(estimateIngredientWeight(stock)).toMatchObject({
      grams: 913,
      confidence: "estimated",
    });

    // Multi-word shared base: apple cider or white wine vinegar (both 239 g/cup)
    expect(
      estimateIngredientWeight(
        createIngredient("alt-2", "1 cup apple cider or white wine vinegar"),
      ),
    ).toMatchObject({
      grams: 239,
      confidence: "estimated",
    });

    // Negative check 1: diverging densities (honey 340 g/cup vs granulated sugar 200 g/cup) stay unconvertible.
    expect(
      estimateIngredientWeight(
        createIngredient("alt-neg-1", "1 cup honey or granulated sugar"),
      ),
    ).toMatchObject({
      grams: null,
      confidence: "unconvertible",
    });

    // Positive check: butter (227 g/cup) and USDA margarine (232 g/cup) agree within 5% -> 230 g consensus.
    expect(
      estimateIngredientWeight(
        createIngredient("alt-butter-marg", "1 cup butter or margarine"),
      ),
    ).toMatchObject({
      grams: 230,
      confidence: "estimated",
    });

    // Negative check 2: one unknown side (butter 227 g/cup vs unlisted spread) stays unconvertible.
    expect(
      estimateIngredientWeight(
        createIngredient("alt-neg-2", "1 cup butter or mystery spread"),
      ),
    ).toMatchObject({
      grams: null,
      confidence: "unconvertible",
    });

    // New USDA FDC entries: generic stock/broth, mushroom count, and sweetcorn.
    expect(
      estimateIngredientWeight(createIngredient("usda-1", "500ml stock")),
    ).toMatchObject({ grams: 507.2, confidence: "estimated" });
    expect(
      estimateIngredientWeight(
        createIngredient("usda-2", "2-3 mushrooms, thinly sliced"),
      ),
    ).toMatchObject({ grams: 45, confidence: "estimated" });
    expect(
      estimateIngredientWeight(
        createIngredient("usda-3", "2 tbsp sweetcorn (canned or frozen)"),
      ),
    ).toMatchObject({ grams: 20.5, confidence: "estimated" });

    // Bracketed same-family 'or' line with homemade prefix resolves directly to chicken-broth & liquid weight.
    const inspiredStock = createIngredient(
      "it-stock",
      "8 cups (1.9 liters) low-sodium chicken stock or [homemade chicken stock]",
    );
    expect(inspiredStock.ingredientName).toBe(
      "low-sodium chicken stock or homemade chicken stock",
    );
    expect(inspiredStock.groupKey).toBe("chicken-broth");
    expect(estimateIngredientWeight(inspiredStock)).toMatchObject({
      grams: 1920,
      confidence: "estimated",
    });

    // Informal count ("1 batch") promotes quantifiable parenthetical ("4 cups") -> 152 g Egg Noodles.
    const batchNoodles = createIngredient(
      "batch-noodles",
      "1 batch homemade egg noodles (, or 4 cups dry egg noodles, farfalle or other bite-size pasta)",
    );
    expect(batchNoodles.groupKey).toBe("egg-noodles");
    expect(batchNoodles.quantityText).toBe("4");
    expect(batchNoodles.unit).toBe("cups");
    expect(estimateIngredientWeight(batchNoodles)).toMatchObject({
      grams: 152,
      confidence: "estimated",
    });

    // Direct parenthetical promotion on informal counts ("bunch", "box") & cup-measured pasta shapes.
    expect(
      estimateIngredientWeight(
        createIngredient("bunch-cil", "1 bunch fresh cilantro (about 1/2 cup chopped)"),
      ),
    ).toMatchObject({ grams: 8, confidence: "estimated" });
    expect(
      estimateIngredientWeight(
        createIngredient("box-farfalle", "1 box farfalle (16 oz, uncooked)"),
      ),
    ).toMatchObject({ grams: 453.6, confidence: "exact" });
    expect(
      estimateIngredientWeight(createIngredient("cup-farfalle", "2 cups farfalle")),
    ).toMatchObject({ grams: 150, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("cup-orzo", "1 cup orzo")),
    ).toMatchObject({ grams: 185, confidence: "estimated" });

    // Negative check: standard unit + different-ingredient parenthetical keeps primary butter weight (227 g).
    expect(
      estimateIngredientWeight(
        createIngredient("butter-or-marg", "1 cup butter (or 150g margarine)"),
      ),
    ).toMatchObject({ grams: 227, confidence: "estimated" });

    // UK mushroom varieties and "root ginger" phrasing normalize and weigh cleanly.
    expect(
      estimateIngredientWeight(
        createIngredient("uk-mush", "2-3 chestnut mushrooms, thinly sliced"),
      ),
    ).toMatchObject({
      grams: 45,
      confidence: "estimated",
      note: "Midpoint of range 2–3",
    });
    expect(
      estimateIngredientWeight(
        createIngredient("uk-ging", "1 tsp chopped fresh root ginger"),
      ),
    ).toMatchObject({ grams: 2, confidence: "estimated" });

    // Cup-measured cooked / rotisserie chicken converts at USDA FDC 140 g/cup.
    const rotisserie = createIngredient("rot-1", "3 cups rotisserie chicken");
    expect(rotisserie.groupKey).toBe("chicken");
    expect(estimateIngredientWeight(rotisserie)).toMatchObject({
      grams: 420,
      confidence: "estimated",
    });
    expect(
      estimateIngredientWeight(
        createIngredient("shred-cb", "2 cups shredded chicken breast"),
      ),
    ).toMatchObject({ grams: 280, confidence: "estimated" });
  });

  it("converts hyphenated/embedded-container cans, dual-unit shorthands, non-container totals, and prep-priority chickpeas", () => {
    expect(
      estimateIngredientWeight(
        createIngredient("can-1", "1 (28-ounce can) whole peeled tomatoes"),
      ),
    ).toMatchObject({ grams: 793.8, confidence: "exact" });
    expect(
      estimateIngredientWeight(
        createIngredient("can-2", "1 (15oz can) kidney beans (drained and rinsed)"),
      ),
    ).toMatchObject({ grams: 425.2, confidence: "exact" });
    expect(
      estimateIngredientWeight(
        createIngredient("can-3", "1 (14-oz) can crushed tomatoes (about 1¾ cups)"),
      ),
    ).toMatchObject({ grams: 396.9, confidence: "exact" });

    // Dual-unit shorthand (320g/ml) and semicolon alternate (8 Tbsp; 113g)
    expect(
      estimateIngredientWeight(
        createIngredient("w-1", "1 and 1/3 cups (320g/ml) warm water (about 110°F/43°C)"),
      ),
    ).toMatchObject({ grams: 320, confidence: "exact" });
    expect(
      estimateIngredientWeight(
        createIngredient("b-1", "1/2 cup (8 Tbsp; 113g) unsalted butter, softened"),
      ),
    ).toMatchObject({ grams: 113, confidence: "exact" });

    // Non-container count uses total alternate weight (42 g), never 28 × 42 g.
    expect(
      estimateIngredientWeight(
        createIngredient("c-1", "28 (42 grams,⅓ cup) whole raw cashews (soaked in hot water)"),
      ),
    ).toMatchObject({ grams: 42, confidence: "exact" });

    // Prep state in ingredientName ("dried chickpeas") takes priority over negated warning note!
    expect(
      estimateIngredientWeight(
        createIngredient(
          "ch-dry",
          "2 cups dried chickpeas (Do NOT use canned or cooked chickpeas)",
        ),
      ),
    ).toMatchObject({ grams: 400, confidence: "estimated" });
    expect(
      estimateIngredientWeight(
        createIngredient("ch-cooked", "1½ cups cooked chickpeas (drained and rinsed)"),
      ),
    ).toMatchObject({ grams: 246, confidence: "estimated" });

    // Verified global cuisine USDA FDC / FAO densities
    expect(
      estimateIngredientWeight(createIngredient("gl-1", "4 cups broccoli florets")),
    ).toMatchObject({ grams: 364, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("gl-2", "2 Tbsp mirin")),
    ).toMatchObject({ grams: 32, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("gl-3", "2 Tbsp sake")),
    ).toMatchObject({ grams: 29.4, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("gl-4", "1 tbsp Shaoxing wine")),
    ).toMatchObject({ grams: 14.7, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("gl-5", "1/2 cup dry vermouth or dry white wine")),
    ).toMatchObject({ grams: 117.5, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("gl-6", "⅓ cup smooth tahini*")),
    ).toMatchObject({ grams: 80, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("gl-7", "1/2 cup beer")),
    ).toMatchObject({ grams: 118.5, confidence: "estimated" });
    expect(
      estimateIngredientWeight(
        createIngredient("gl-8", "2 Tablespoons finely chopped palm sugar (or light brown sugar)"),
      ),
    ).toMatchObject({ grams: 25, confidence: "estimated" });
    expect(
      estimateIngredientWeight(
        createIngredient("gl-9", "1 rounded tbsp or 4 tsp Thai green curry paste"),
      ),
    ).toMatchObject({ grams: 16, confidence: "estimated" });
    expect(
      estimateIngredientWeight(createIngredient("gl-10", "1 cup tomato passata")),
    ).toMatchObject({ grams: 250, confidence: "estimated" });

    // Negative check: rice wine (235 g/cup) vs mirin (256 g/cup) differ by >5% -> stays unconvertible.
    expect(
      estimateIngredientWeight(createIngredient("gl-neg", "2 tablespoons rice wine or mirin")),
    ).toMatchObject({ grams: null, confidence: "unconvertible" });
  });
});
