import { describe, expect, it } from "vitest";
import {
  createIngredient,
  describeOccurrenceInGroup,
  formatDisplayIngredient,
  formatOccurrenceParts,
  inferIngredientRole,
  normalizeIngredientName,
} from "./ingredient-normalization";

describe("normalizeIngredientName", () => {
  it("groups known regional sugar names conservatively", () => {
    const granulated = normalizeIngredientName("Granulated sugar");
    const caster = normalizeIngredientName("Caster sugar");
    const plainSugar = normalizeIngredientName("sugar");

    expect(caster.groupKey).toBe(granulated.groupKey);
    expect(plainSugar.groupKey).toBe(granulated.groupKey);
    expect(granulated.confidence).toBe("confirmed");
    expect(caster.confidence).toBe("suggested");
    expect(plainSugar.confidence).toBe("suggested");
  });

  it("does not merge a nearby but distinct sugar", () => {
    const granulated = normalizeIngredientName("Granulated sugar");
    const powdered = normalizeIngredientName("Powdered sugar");
    const brown = normalizeIngredientName("Brown sugar");
    const coconut = normalizeIngredientName("Coconut sugar");

    expect(powdered.groupKey).not.toBe(granulated.groupKey);
    expect(brown.groupKey).not.toBe(granulated.groupKey);
    expect(coconut.groupKey).not.toBe(granulated.groupKey);
  });

  it("matches exact baking soda aliases but not baking powder", () => {
    expect(normalizeIngredientName("Bicarbonate of soda").groupKey).toBe("baking-soda");
    expect(normalizeIngredientName("Bicarbonate of soda").confidence).toBe("confirmed");
    expect(normalizeIngredientName("Baking powder").groupKey).not.toBe("baking-soda");
  });

  it("preserves original source wording", () => {
    const ingredient = createIngredient("ingredient-1", "  Dark brown sugar  ");
    expect(ingredient.original).toBe("  Dark brown sugar  ");
    expect(ingredient.groupKey).toBe("brown-sugar");
  });

  it("matches parsed ingredient identity while retaining quantity and preparation", () => {
    const metric = createIngredient(
      "metric",
      "225 g unsalted butter, softened",
    );
    const volume = createIngredient(
      "volume",
      "1 cup unsalted butter, melted & cooled for 5 minutes",
    );

    expect(metric.groupKey).toBe("butter");
    expect(volume.groupKey).toBe("butter");
    expect(metric.quantityText).toBe("225");
    expect(metric.unit).toBe("g");
    expect(metric.preparation).toBe("softened");
    expect(metric.distinctions).toEqual([
      { key: "unsalted", label: "Unsalted", kind: "specification" },
      { key: "softened", label: "Softened", kind: "preparation" },
    ]);
    expect(volume.distinctions).toContainEqual({
      key: "melted",
      label: "Melted",
      kind: "preparation",
    });
    expect(volume.distinctions).toContainEqual({
      key: "cooled",
      label: "Cooled",
      kind: "preparation",
    });
  });

  it("keeps butter variants in one family with inspectable distinctions", () => {
    const butter = normalizeIngredientName("butter");
    const unsalted = normalizeIngredientName("unsalted butter");
    const browned = normalizeIngredientName("brown butter");

    expect(unsalted.groupKey).toBe(butter.groupKey);
    expect(browned.groupKey).toBe(butter.groupKey);
    expect(butter.distinctions).toEqual([]);
    expect(unsalted.distinctions).toEqual([
      { key: "unsalted", label: "Unsalted", kind: "specification" },
    ]);
    expect(browned.distinctions).toEqual([
      { key: "browned", label: "Browned", kind: "technique" },
    ]);
  });

  it("does not merge nearby butter-like ingredients with butter", () => {
    const butter = createIngredient("butter", "1 cup butter");
    const peanutButter = createIngredient("peanut", "1 cup peanut butter");
    const margarine = createIngredient("margarine", "1 cup margarine");
    const ghee = createIngredient("ghee", "1 cup ghee");
    expect(peanutButter.groupKey).not.toBe(butter.groupKey);
    expect(margarine.groupKey).not.toBe(butter.groupKey);
    expect(ghee.groupKey).not.toBe(butter.groupKey);
  });

  it("matches plural whole eggs but keeps egg yolks distinct", () => {
    const eggs = createIngredient("eggs", "2 large eggs");
    const yolks = createIngredient("yolks", "2 large egg yolks");
    const whites = createIngredient("whites", "2 egg whites");
    expect(eggs.groupKey).toBe("whole-egg");
    expect(yolks.groupKey).toBe("egg-yolk");
    expect(whites.groupKey).toBe("egg-white");
    expect(yolks.groupKey).not.toBe(eggs.groupKey);
    expect(whites.groupKey).not.toBe(eggs.groupKey);
  });

  it("populates structured distinctions for existing baking families", () => {
    expect(normalizeIngredientName("Dark brown sugar").distinctions).toEqual([
      { key: "dark", label: "Dark", kind: "variety" },
    ]);
    expect(normalizeIngredientName("Flaky sea salt").distinctions).toEqual([
      { key: "flaky", label: "Flaky", kind: "form" },
      { key: "sea-salt", label: "Sea salt", kind: "variety" },
    ]);
    expect(normalizeIngredientName("Dark chocolate chunks").distinctions).toEqual([
      { key: "dark", label: "Dark", kind: "variety" },
      { key: "chunks", label: "Chunks", kind: "form" },
    ]);
    expect(normalizeIngredientName("Caster sugar").distinctions).toEqual([
      { key: "caster", label: "Caster", kind: "form" },
    ]);
  });

  it.each([
    ["Baking powder", "Double-acting baking powder", "Baking soda", "baking-powder"],
    ["Powdered sugar", "Icing sugar", "Granulated sugar", "powdered-sugar"],
    ["Cornstarch", "Cornflour", "Cornmeal", "cornstarch"],
    ["Cocoa powder", "Dutch-process cocoa powder", "Dark chocolate", "cocoa-powder"],
    ["Milk", "Whole milk", "Buttermilk", "milk"],
    ["Heavy cream", "Double cream", "Sour cream", "heavy-cream"],
    ["Olive oil", "Extra-virgin olive oil", "Sesame oil", "olive-oil"],
    ["Vegetable oil", "Canola oil", "Olive oil", "neutral-oil"],
    ["Garlic", "Garlic cloves", "Garlic powder", "garlic"],
    ["Onion", "Yellow onions", "Shallot", "onion"],
    ["Scallions", "Green onions", "Yellow onion", "scallions"],
    ["Black pepper", "Freshly ground black pepper", "Cayenne pepper", "black-pepper"],
    ["Tomatoes", "Cherry tomatoes", "Tomato paste", "tomato"],
    ["Lemon juice", "Fresh lemon juice", "Lime juice", "lemon-juice"],
    ["Soy sauce", "Low-sodium soy sauce", "Fish sauce", "soy-sauce"],
    ["Maple syrup", "Pure maple syrup", "Honey", "maple-syrup"],
    ["Rolled oats", "Quick oats", "Steel-cut oats", "rolled-oats"],
  ])(
    "matches %s with %s while keeping %s distinct",
    (base, variant, distinct, expectedKey) => {
      expect(normalizeIngredientName(base).groupKey).toBe(expectedKey);
      expect(normalizeIngredientName(variant).groupKey).toBe(expectedKey);
      expect(normalizeIngredientName(distinct).groupKey).not.toBe(expectedKey);
    },
  );

  it("folds regular plurals on fallback ingredients while protecting invariant words", () => {
    expect(normalizeIngredientName("Carrots").groupKey).toBe(
      normalizeIngredientName("Carrot").groupKey,
    );
    expect(normalizeIngredientName("Blueberries").groupKey).toBe(
      normalizeIngredientName("Blueberry").groupKey,
    );
    expect(normalizeIngredientName("Sesame seeds").groupKey).toBe(
      normalizeIngredientName("Sesame seed").groupKey,
    );
    expect(normalizeIngredientName("Potatoes").groupKey).toBe(
      normalizeIngredientName("Potato").groupKey,
    );

    expect(normalizeIngredientName("Molasses").groupKey).toBe("molasses");
    expect(normalizeIngredientName("Couscous").groupKey).toBe("couscous");
    expect(normalizeIngredientName("Hummus").groupKey).toBe("hummus");
    expect(normalizeIngredientName("Greens").groupKey).not.toBe(
      normalizeIngredientName("Green").groupKey,
    );
  });

  it("auto-populates butter family and distinctions from doubled-parenthesis notes", () => {
    const butter = createIngredient(
      "butter-1",
      "1 cup salted butter ((softened to room temperature))",
    );
    expect(butter.groupKey).toBe("butter");
    expect(butter.ingredientName).toBe("salted butter");
    expect(butter.distinctions).toEqual([
      { key: "salted", label: "Salted", kind: "specification" },
      { key: "softened", label: "Softened", kind: "preparation" },
      { key: "room-temperature", label: "Room temperature", kind: "preparation" },
    ]);
  });

  it("matches plain chocolate chips and granulated white sugar while keeping distinct forms separate", () => {
    expect(normalizeIngredientName("Chocolate chips").groupKey).toBe("chocolate");
    expect(normalizeIngredientName("Chocolate chips").distinctions).toEqual([
      { key: "chips", label: "Chips", kind: "form" },
    ]);
    expect(normalizeIngredientName("White chocolate chips").groupKey).not.toBe(
      "chocolate",
    );

    expect(normalizeIngredientName("Granulated white sugar").groupKey).toBe(
      "granulated-sugar",
    );
    expect(normalizeIngredientName("Powdered sugar").groupKey).not.toBe(
      "granulated-sugar",
    );
  });

  it("extracts distinctions from semisweet chocolate chips with trailing weight", () => {
    const chips = createIngredient(
      "chips-1",
      "2 cups semisweet chocolate chips ((12oz))",
    );
    expect(chips.groupKey).toBe("chocolate");
    expect(chips.alternateMeasurements).toEqual([{ quantityText: "12", unit: "oz" }]);
    expect(chips.distinctions).toEqual([
      { key: "semisweet", label: "Semisweet", kind: "variety" },
      { key: "chips", label: "Chips", kind: "form" },
    ]);
  });

  it("normalizes display capitalization and computes concise per-cell differences", () => {
    expect(formatDisplayIngredient("all-purpose flour")).toBe("All-purpose Flour");
    expect(formatDisplayIngredient("semi-sweet chocolate chips")).toBe("Semi-sweet Chocolate Chips");
    expect(formatDisplayIngredient("bicarbonate of soda")).toBe("Bicarbonate of Soda");
    expect(formatDisplayIngredient("light or dark brown sugar")).toBe("Light or Dark Brown Sugar");
    expect(formatDisplayIngredient("TAHINI")).toBe("Tahini");

    expect(
      describeOccurrenceInGroup("All-purpose Flour", createIngredient("1", "2 cups all-purpose flour")),
    ).toBeNull();
    expect(
      describeOccurrenceInGroup("All-purpose Flour", createIngredient("2", "Plain flour")),
    ).toBe("Plain");
    expect(
      describeOccurrenceInGroup("Butter", createIngredient("3", "1 cup salted butter ((softened))")),
    ).toBe("Salted");
    expect(
      describeOccurrenceInGroup("Butter", createIngredient("4", "1 cup butter")),
    ).toBeNull();
    expect(
      describeOccurrenceInGroup("Brown Sugar", createIngredient("5", "1 cup dark brown sugar")),
    ).toBe("Dark");
    expect(
      describeOccurrenceInGroup("Chocolate", createIngredient("6", "2 cups semisweet chocolate chips ((12oz))")),
    ).toBe("Semisweet Chips");
    expect(
      describeOccurrenceInGroup("Baking Soda", createIngredient("7", "1 tsp bicarbonate of soda")),
    ).toBe("Bicarbonate of Soda");
  });

  it("formats inline typographic diff parts for full-name cells", () => {
    expect(
      formatOccurrenceParts(
        "All-purpose Flour",
        createIngredient("1", "2 cups all-purpose flour"),
      ),
    ).toEqual([{ text: "All-purpose Flour", emphasize: false }]);

    expect(
      formatOccurrenceParts("All-purpose Flour", createIngredient("2", "Plain flour")),
    ).toEqual([
      { text: "Plain", emphasize: true },
      { text: " Flour", emphasize: false },
    ]);

    expect(
      formatOccurrenceParts("Butter", createIngredient("3", "1 cup salted butter")),
    ).toEqual([
      { text: "Salted", emphasize: true },
      { text: " Butter", emphasize: false },
    ]);

    expect(
      formatOccurrenceParts("Butter", createIngredient("4", "Butter")),
    ).toEqual([{ text: "Butter", emphasize: false }]);

    expect(
      formatOccurrenceParts(
        "Chocolate",
        createIngredient("5", "2 cups semisweet chocolate chips ((12oz))"),
      ),
    ).toEqual([
      { text: "Semisweet", emphasize: true },
      { text: " Chocolate ", emphasize: false },
      { text: "Chips", emphasize: true },
    ]);

    expect(
      formatOccurrenceParts(
        "Baking Soda",
        createIngredient("6", "1 tsp bicarbonate of soda"),
      ),
    ).toEqual([{ text: "Bicarbonate of Soda", emphasize: true }]);

    expect(
      formatOccurrenceParts("Tahini", createIngredient("7", "Tahini"), {
        isUnique: true,
      }),
    ).toEqual([{ text: "Tahini", emphasize: true }]);
  });

  it("classifies ingredients into deterministic culinary roles", () => {
    expect(inferIngredientRole("all-purpose-flour", "All-purpose flour")).toBe("dry-base");
    expect(inferIngredientRole("butter", "Butter")).toBe("fat");
    expect(inferIngredientRole("tahini", "Tahini")).toBe("fat");
    expect(inferIngredientRole("brown-sugar", "Brown sugar")).toBe("sweetener");
    expect(inferIngredientRole("milk", "Milk")).toBe("liquid-dairy");
    expect(inferIngredientRole("egg-yolk", "Egg yolk")).toBe("egg");
    expect(inferIngredientRole("baking-powder", "Baking powder")).toBe("leavener-salt");
    expect(inferIngredientRole("chocolate", "Chocolate")).toBe("flavor-mixin");
    expect(inferIngredientRole("garlic", "Garlic")).toBe("aromatics");
    expect(inferIngredientRole("miso", "Miso")).toBe("other");
  });

  it("resolves same-family modifier choices like Light OR Dark brown sugar while keeping cross-family choices separate", () => {
    const brownChoice = createIngredient(
      "sugar-1",
      "3/4 cup (150g) packed Light OR Dark brown sugar",
    );
    expect(brownChoice.groupKey).toBe("brown-sugar");
    expect(brownChoice.groupLabel).toBe("Brown Sugar");
    expect(brownChoice.parseConfidence).toBe("confirmed");
    expect(brownChoice.confidence).toBe("suggested");
    expect(brownChoice.distinctions).toEqual([
      { key: "light-or-dark", label: "Light or dark", kind: "variety" },
      { key: "packed", label: "Packed", kind: "preparation" },
    ]);

    const butterChoice = createIngredient(
      "butter-choice",
      "1 cup salted or unsalted butter",
    );
    expect(butterChoice.groupKey).toBe("butter");
    expect(butterChoice.distinctions).toEqual([
      { key: "salted-or-unsalted", label: "Salted or unsalted", kind: "specification" },
    ]);

    // Negative test: white vs brown sugar are distinct families and must not silently merge.
    const crossSugar = createIngredient("cross-sugar", "1 cup white or brown sugar");
    expect(crossSugar.groupKey).not.toBe("brown-sugar");
    expect(crossSugar.groupKey).not.toBe("granulated-sugar");
    expect(crossSugar.parseConfidence).toBe("suggested");
  });

  it("matches yolk to egg yolk as a suggested alias and normalizes semi-sweet hyphenation", () => {
    const yolk = normalizeIngredientName("yolk");
    expect(yolk.groupKey).toBe("egg-yolk");
    expect(yolk.confidence).toBe("suggested");

    // Negative nearby test: bare "white" is ambiguous and must not match egg-white.
    expect(normalizeIngredientName("white").groupKey).not.toBe("egg-white");

    expect(normalizeIngredientName("semi-sweet chocolate chips").groupKey).toBe(
      normalizeIngredientName("semisweet chocolate chips").groupKey,
    );
  });

  it("normalizes whole-egg size and farm phrasing to whole-egg while keeping yolks, whites, and non-chicken eggs distinct", () => {
    for (const phrase of [
      "egg",
      "large egg",
      "2 large eggs",
      "medium egg",
      "extra-large egg",
      "jumbo eggs",
      "whole egg",
      "organic large egg",
      "pasture-raised eggs",
    ]) {
      const normalized = createIngredient(`egg-${phrase}`, phrase);
      expect(normalized.groupKey).toBe("whole-egg");
      expect(normalized.confidence).toBe("confirmed");
    }

    // Negative nearby tests: egg parts and alternative eggs must stay distinct.
    expect(normalizeIngredientName("egg yolk").groupKey).toBe("egg-yolk");
    expect(normalizeIngredientName("egg white").groupKey).toBe("egg-white");
    expect(normalizeIngredientName("flax egg").groupKey).not.toBe("whole-egg");
    expect(normalizeIngredientName("duck egg").groupKey).not.toBe("whole-egg");
  });

  it("normalizes common culinary salt phrasings while keeping seasoned salts distinct", () => {
    for (const phrase of [
      "salt",
      "fine salt",
      "sea salt",
      "coarse sea salt",
      "flaky sea salt",
      "kosher salt",
      "coarse kosher salt",
      "iodized salt",
    ]) {
      expect(normalizeIngredientName(phrase).groupKey).toBe("salt");
    }

    // Negative nearby tests: seasoned/flavored salts must remain distinct.
    expect(normalizeIngredientName("garlic salt").groupKey).not.toBe("salt");
    expect(normalizeIngredientName("celery salt").groupKey).not.toBe("salt");
  });

  it("treats full-fat milk identically to whole milk and cooking salt / kosher salt as salt", () => {
    const fullFat = createIngredient("m-1", "1 cup full-fat milk");
    const whole = createIngredient("m-2", "1 cup whole milk");
    expect(fullFat.groupKey).toBe("milk");
    expect(fullFat.distinctions).toEqual(whole.distinctions);

    const cookingSalt = createIngredient("s-1", "1/2 tsp cooking salt / kosher salt");
    expect(cookingSalt.groupKey).toBe("salt");

    // Negative nearby tests: coconut milk stays coconut-milk; garlic salt stays distinct.
    expect(normalizeIngredientName("full-fat coconut milk").groupKey).toBe("coconut-milk");
    expect(normalizeIngredientName("garlic salt / kosher salt").groupKey).not.toBe("salt");
  });

  it("resolves slash-separated same-family regional synonyms while keeping distinct dairy products separate", () => {
    const cream = createIngredient(
      "cream-1",
      "1 1/2 cups thickened cream / heavy cream (, or other whipping cream)",
    );
    expect(cream.groupKey).toBe("heavy-cream");
    expect(cream.groupLabel).toBe("Heavy Cream");
    expect(cream.preparation).toBe("or other whipping cream");

    const flour = normalizeIngredientName("plain flour / all-purpose flour");
    expect(flour.groupKey).toBe("all-purpose-flour");

    // Negative nearby tests: distinct dairy products & cross-family slashes must stay separate.
    expect(normalizeIngredientName("evaporated milk").groupKey).toBe("evaporated-milk");
    expect(normalizeIngredientName("sweetened condensed milk").groupKey).toBe(
      "sweetened-condensed-milk",
    );
    expect(normalizeIngredientName("evaporated milk").groupKey).not.toBe(
      normalizeIngredientName("sweetened condensed milk").groupKey,
    );
    expect(normalizeIngredientName("evaporated milk").groupKey).not.toBe("milk");
    expect(normalizeIngredientName("butter / margarine").groupKey).not.toBe("butter");
    expect(normalizeIngredientName("evaporated milk / condensed milk").groupKey).not.toBe(
      "evaporated-milk",
    );
  });

  it("strips non-identity source/quality prefixes and resolves same-family 'or' alternatives without merging distinct families", () => {
    const inspired = createIngredient(
      "it-1",
      "8 cups (1.9 liters) low-sodium chicken stock or [homemade chicken stock]",
    );
    expect(inspired.original).toBe(
      "8 cups (1.9 liters) low-sodium chicken stock or [homemade chicken stock]",
    );
    expect(inspired.groupKey).toBe("chicken-broth");
    expect(inspired.confidence).toBe("suggested");

    expect(normalizeIngredientName("homemade chicken stock").groupKey).toBe("chicken-broth");
    expect(normalizeIngredientName("organic whole milk").groupKey).toBe("milk");
    expect(normalizeIngredientName("good-quality extra-virgin olive oil").groupKey).toBe(
      "olive-oil",
    );

    // Negative nearby tests: cross-family 'or' and unlisted homemade items must stay distinct.
    expect(normalizeIngredientName("chicken stock or vegetable stock").groupKey).not.toBe(
      "chicken-broth",
    );
    expect(normalizeIngredientName("butter or margarine").groupKey).not.toBe("butter");
    expect(normalizeIngredientName("homemade vegetable stock").groupKey).toBe(
      "vegetable-broth",
    );
    expect(normalizeIngredientName("homemade apple butter").groupKey).not.toBe("butter");
  });

  it("classifies egg noodles and pasta under dry-base (Flour & Starches) without misclassifying real eggs or rice milk", () => {
    expect(inferIngredientRole("egg-noodles", "egg noodles")).toBe("dry-base");
    expect(inferIngredientRole("wide-egg-noodles", "wide egg noodles")).toBe("dry-base");
    expect(inferIngredientRole("spaghetti", "spaghetti")).toBe("dry-base");
    expect(inferIngredientRole("orzo", "orzo")).toBe("dry-base");
    expect(inferIngredientRole("rice-milk", "rice milk")).toBe("liquid-dairy");
    expect(inferIngredientRole("milk-chocolate", "milk chocolate chips")).toBe("flavor-mixin");
    expect(inferIngredientRole("whole-egg", "large eggs")).toBe("egg");
    expect(inferIngredientRole("egg-yolk", "egg yolk")).toBe("egg");
    expect(inferIngredientRole("chicken-breast", "boneless, skinless chicken breast")).toBe(
      "protein",
    );
    expect(inferIngredientRole("tofu", "firm tofu")).toBe("protein");
    expect(inferIngredientRole("chickpeas", "chickpeas")).toBe("protein");
    // Negative nearby checks: chicken broth/stock stay liquid-dairy; chickpea flour stays dry-base.
    expect(inferIngredientRole("chicken-broth", "chicken stock")).toBe("liquid-dairy");
    expect(inferIngredientRole("chickpea-flour", "chickpea flour")).toBe("dry-base");
    expect(inferIngredientRole("mirin", "mirin")).toBe("liquid-dairy");
    expect(inferIngredientRole("sake", "sake")).toBe("liquid-dairy");
    expect(inferIngredientRole("gruyere", "gruyère")).toBe("liquid-dairy");
    expect(inferIngredientRole("baguette", "baguette")).toBe("dry-base");
    expect(inferIngredientRole("enoki-mushroom", "enoki mushrooms")).toBe("aromatics");
    expect(inferIngredientRole("chili-powder", "chili powder")).toBe("flavor-mixin");
    expect(inferIngredientRole("ground-coriander", "coriander powder")).toBe("flavor-mixin");
    expect(inferIngredientRole("potato", "new potatoes")).toBe("aromatics");
  });

  it.each([
    ["Plain yoghurt", "Natural yogurt", "Greek yogurt", "yogurt"],
    ["Hot water", "Water", "Sparkling water", "water"],
    ["Warm low sodium beef broth", "Beef broth", "Chicken broth", "beef-broth"],
    ["Dry red wine", "Red wine", "Red wine vinegar", "red-wine"],
    ["Dry white wine", "White wine", "White wine vinegar", "white-wine"],
    ["Fresh broccoli", "Broccoli florets", "Cauliflower", "broccoli"],
    ["Chopped onion", "Vidalia", "Pickled onions", "onion"],
    ["Large red or yellow onions", "Yellow onion", "Shallot", "onion"],
    ["85% lean ground beef", "Ground beef", "Beef broth", "ground-beef"],
    ["Skinless boneless chicken thighs", "Chicken thigh fillets", "Chicken breast", "chicken-thigh"],
    ["Crumbled feta cheese", "Feta", "Parmesan", "feta"],
    ["Gruyère cheese", "Gruyère", "Cheddar", "gruyere"],
    ["Unbleached all-purpose flour", "All-purpose flour", "Bread flour", "all-purpose-flour"],
    ["Ground cumin", "Cumin powder", "Ground coriander", "cumin"],
    ["Coriander powder", "Ground coriander", "Coriander/cilantro", "ground-coriander"],
    ["Coriander/cilantro", "Fresh coriander", "Ground coriander", "cilantro"],
    ["Tumeric powder", "Turmeric", "Garam masala", "turmeric"],
    ["Kasoori methi", "Kasuri methi", "Ground fenugreek", "kasuri-methi"],
    ["Bay leaves", "Bay leaf", "Lime leaves", "bay-leaf"],
    ["Smooth tahini", "Tahini", "Sesame oil", "tahini"],
    ["Mashed bananas", "Very ripe bananas", "Apple", "banana"],
    ["Fresh parsley leaves", "Roughly chopped parsley", "Fresh cilantro", "parsley"],
    ["Diamond Crystal kosher salt", "Kosher salt", "Garlic salt", "salt"],
    ["Finely chopped palm sugar", "Palm sugar", "Brown sugar", "palm-sugar"],
  ])(
    "matches cross-cuisine pair %s ↔ %s while keeping %s distinct (%s)",
    (left, right, distinct, expectedKey) => {
      expect(normalizeIngredientName(left).groupKey).toBe(expectedKey);
      expect(normalizeIngredientName(right).groupKey).toBe(expectedKey);
      expect(normalizeIngredientName(distinct).groupKey).not.toBe(expectedKey);
    },
  );

  it("keeps Thai basil, smoked paprika, hot chili powder, and pickled onions distinct from nearby families", () => {
    expect(normalizeIngredientName("Thai basil leaves").groupKey).toBe("thai-basil");
    expect(normalizeIngredientName("Fresh basil leaves").groupKey).toBe("basil");
    expect(normalizeIngredientName("Paprika").groupKey).toBe("paprika");
    expect(normalizeIngredientName("Smoked paprika").groupKey).toBe("smoked-paprika");
    // Temperature stripping ("hot") must never apply to chili powder!
    expect(normalizeIngredientName("Hot chilli powder").groupKey).toBe("red-chili-powder");
    expect(normalizeIngredientName("Chili powder").groupKey).toBe("chili-powder");
    expect(normalizeIngredientName("Pickled onions").groupKey).not.toBe("onion");
    expect(normalizeIngredientName("Green chilies").groupKey).toBe("green-chili");
  });
});
