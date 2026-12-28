/**
 * Reproducible build-time compiler that turns:
 *  1) Public-domain USDA FoodData Central SR Legacy JSON (CC0 1.0)
 *  2) OpenFoodFacts ingredients.txt taxonomy (ODbL)
 * into two compact, auditable, zero-runtime-dependency JSON catalogs under src/data/:
 *  - src/data/usda-portion-catalog.json
 *  - src/data/openfoodfacts-synonyms.json
 *
 * Usage:
 *   node scripts/build-food-catalogs.mjs <path-to-usda-sr-legacy.json> <path-to-off-ingredients.txt>
 */
import * as fs from "node:fs";
import * as path from "node:path";

const [, , usdaPath, offPath] = process.argv;
if (!usdaPath || !offPath) {
  console.error(
    "Usage: node scripts/build-food-catalogs.mjs <usda-sr-legacy.json> <off-ingredients.txt>",
  );
  process.exit(1);
}

const OUT_DIR = path.resolve("src/data");
fs.mkdirSync(OUT_DIR, { recursive: true });

// Categories representing real cooking ingredients (excluding fast food, baby food,
// restaurant entrees, boxed cereals, and packaged snack foods).
const ALLOWED_USDA_CATEGORIES = new Set([
  "Vegetables and Vegetable Products",
  "Fruits and Fruit Juices",
  "Spices and Herbs",
  "Dairy and Egg Products",
  "Fats and Oils",
  "Cereal Grains and Pasta",
  "Legumes and Legume Products",
  "Nut and Seed Products",
  "Poultry Products",
  "Beef Products",
  "Pork Products",
  "Lamb, Veal, and Game Products",
  "Finfish and Shellfish Products",
  "Sausages and Luncheon Meats",
  "Soups, Sauces, and Gravies",
  "Sweets",
  "Beverages",
  "Baked Products",
]);

const BRAND_OR_PROCESSED_NOISE =
  /\b(?:pillsbury|campbell|kellogg|general mills|oscar mayer|kraft|nabisco|nestle|heinz|mcdonald|kfc|burger king|wendy|taco bell|subway|domino|pizza hut|baskin|pepperidge|betty crocker|duncan hines|keebler|post|quaker|sara lee|hormel|tyson|jimmy dean|hillshire|stouffer|lean cuisine|healthy choice|chef boyardee|pace|prego|ragu|hunts|del monte|green giant|birdseye|silk|almond breeze|lactaid|ensure|boost|gatorade|powerade|coca-cola|pepsi|sprite|fanta|mountain dew|red bull|monster|starbucks|dunkin|slimfast|atkins|gerber|beech-nut|infant|babyfood|baby food|fast food|restaurant|tv dinner|entree|ready-to-eat|refrigerated dough|frozen dinner|toaster|pop-tart|cheez-it|doritos|cheetos|fritos|lays|pringles|oreo|m&m|snickers|reeses|hershey|mars|twix|kit kat|skittles|jell-o|cool whip|miracle whip|velveeta|cheez whiz|spam|vienna sausage|bologna|frankfurter|hot dog|corn dog|nuggets|patty|patties|loaf, prepared|mix, dry|dry mix|from mix|home-prepared|commercially prepared|institutional|military|usda commodity|school lunch|imitation|substitute|egg replacer|low calorie|reduced calorie|sugar free|sugar-free|no sugar added|fat free|fat-free|diet|light, canned|heavy syrup|light syrup|extra light syrup|water pack|oil pack|drained solids|with salt|with added|fortified|enriched|unenriched|calcium-fortified|vitamin d)\b/i;

const INVARIANT_PLURALS = new Set([
  "asparagus",
  "capers",
  "chives",
  "citrus",
  "couscous",
  "greens",
  "grits",
  "hummus",
  "molasses",
  "oats",
  "swiss",
  "lentils",
  "chickpeas",
  "peas",
  "beans",
  "noodles",
]);

function singularizeWord(w) {
  if (w.length <= 3 || INVARIANT_PLURALS.has(w)) return w;
  if (w === "chilies" || w === "chillies") return "chili";
  if (w === "leaves") return "leaf";
  if (w === "berries") return "berry";
  if (w === "mangos" || w === "mangoes") return "mango";
  if (w === "avocados") return "avocado";
  if (/(?:ss|us|is|os)$/.test(w)) return w;
  if (w.endsWith("ies") && w.length > 4) return w.slice(0, -3) + "y";
  if (w.endsWith("oes") && w.length > 4) return w.slice(0, -2);
  if (w.endsWith("s")) return w.slice(0, -1);
  return w;
}

function toKey(name) {
  const cleaned = name
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  const words = cleaned.split(" ");
  words[words.length - 1] = singularizeWord(words[words.length - 1]);
  return words
    .join(" ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function mapCategoryToRole(category, description) {
  const lower = description.toLowerCase();
  if (/\b(?:baking soda|baking powder|yeast|cream of tartar|salt)\b/.test(lower)) {
    return "leavener-salt";
  }
  switch (category) {
    case "Cereal Grains and Pasta":
    case "Baked Products":
      return "dry-base";
    case "Fats and Oils":
      return "fat";
    case "Sweets":
      return /\b(?:chocolate|cocoa|candy|caramel)\b/.test(lower)
        ? "flavor-mixin"
        : "sweetener";
    case "Dairy and Egg Products":
      if (/^egg,|^eggs\b/.test(lower)) return "egg";
      if (/^butter\b|^ghee\b/.test(lower)) return "fat";
      return "liquid-dairy";
    case "Beverages":
    case "Soups, Sauces, and Gravies":
      return "liquid-dairy";
    case "Poultry Products":
    case "Beef Products":
    case "Pork Products":
    case "Lamb, Veal, and Game Products":
    case "Finfish and Shellfish Products":
    case "Sausages and Luncheon Meats":
      return "protein";
    case "Legumes and Legume Products":
      if (/\b(?:miso|soy sauce|tamari|peanut butter)\b/.test(lower)) {
        return /\bpeanut butter\b/.test(lower) ? "fat" : "liquid-dairy";
      }
      return "protein";
    case "Nut and Seed Products":
      return /\b(?:butter|tahini|oil)\b/.test(lower) ? "fat" : "flavor-mixin";
    case "Spices and Herbs":
      return /\bfresh\b/.test(lower) ? "aromatics" : "flavor-mixin";
    case "Vegetables and Vegetable Products":
    case "Fruits and Fruit Juices":
      return /\bjuice\b/.test(lower) ? "liquid-dairy" : "aromatics";
    default:
      return "other";
  }
}

const STATE_TOKENS = new Set([
  "raw",
  "fresh",
  "cooked",
  "boiled",
  "drained",
  "without salt",
  "unsalted",
  "uncooked",
  "dry",
  "dried",
  "frozen",
  "unprepared",
  "prepared",
  "ready-to-serve",
  "ready to serve",
  "all commercial varieties",
  "all varieties",
  "mixed species",
  "soft type",
  "hard",
  "regular",
  "plain",
  "natural",
  "whole",
  "mature seeds",
  "includes skin",
  "with skin",
  "without skin",
  "flesh only",
  "flesh and skin",
  "meat only",
  "separable lean only",
  "separable lean and fat",
  "all grades",
  "salad or cooking",
  "table",
  "unsweetened",
  "sweetened",
  "canned",
  "solids and liquids",
  "commercially",
  "unheated",
  "baked",
  "roasted",
  "steamed",
  "braised",
  "broiled",
  "simmered",
  "stewed",
  "pan-fried",
  "unpeeled",
  "peeled",
  "pitted",
  "shelled",
  "in shell",
  "blanched",
  "unblanched",
]);

/**
 * Turns an inverted USDA description into a clean culinary canonical name + prep state.
 * Examples:
 *  "Squash, winter, butternut, raw" -> { name: "butternut squash", prep: "raw" }
 *  "Oil, avocado" -> { name: "avocado oil", prep: null }
 *  "Cheese, goat, soft type" -> { name: "goat cheese", prep: null }
 *  "Spices, cardamom" -> { name: "cardamom", prep: "ground" }
 *  "Nuts, pistachio nuts, raw" -> { name: "pistachio", prep: "raw" }
 *  "Fish, salmon, Atlantic, wild, raw" -> { name: "salmon", prep: "raw" }
 *  "Sauce, hoisin, ready-to-serve" -> { name: "hoisin sauce", prep: null }
 *  "Beans, black, mature seeds, cooked, boiled, without salt" -> { name: "black beans", prep: "cooked" }
 */
function canonicalizeUsdaDescription(description) {
  const cleaned = description
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const rawParts = cleaned
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (!rawParts.length) return null;

  let prep = null;
  const meaningful = [];
  for (const part of rawParts) {
    const lower = part.toLowerCase();
    if (lower === "cooked" || lower === "boiled" || lower === "steamed" || lower === "baked") {
      if (!prep) prep = "cooked";
      continue;
    }
    if (lower === "raw" || lower === "uncooked" || lower === "dry" || lower === "dried") {
      if (!prep) prep = lower === "dried" ? "dried" : lower === "dry" ? "dry" : "raw";
      continue;
    }
    if (
      lower === "grated" ||
      lower === "shredded" ||
      lower === "chopped" ||
      lower === "diced" ||
      lower === "sliced" ||
      lower === "mashed" ||
      lower === "ground"
    ) {
      if (!prep) prep = lower;
      continue;
    }
    if (STATE_TOKENS.has(lower)) continue;
    // Skip very verbose USDA anatomical/grade subclauses
    if (
      /^(?:trimmed to|choice|select|prime|composite|retail cuts|all types|grade a|trimmed|untrimmed|wild|farmed|atlantic|pacific|yellowfin|light|dark|without|with|includes|not|only|0"|1\/8"|1\/4")/i.test(
        lower,
      )
    ) {
      continue;
    }
    meaningful.push(part);
  }

  if (!meaningful.length) return null;

  const head = meaningful[0].toLowerCase();
  const rest = meaningful.slice(1);
  let name = "";

  // Prefix-category inversions in USDA SR Legacy
  if (head === "spices" && rest.length >= 1) {
    name = rest[0];
    if (!prep && !/\bfresh\b/i.test(description)) prep = "ground";
  } else if (head === "nuts" && rest.length >= 1) {
    name = rest[0].replace(/\bnuts?\b/i, "").trim() || rest[0];
    if (name.split(/\s+/).length === 1 && !/almond|walnut|pecan|cashew|peanut|pistachio|hazelnut|chestnut|coconut|acorn/i.test(name)) {
      name = `${name} nut`;
    }
  } else if (head === "seeds" && rest.length >= 1) {
    name = rest[0].replace(/\bkernels?\b/i, "").trim();
  } else if ((head === "fish" || head === "crustaceans" || head === "mollusks") && rest.length >= 1) {
    name = rest[0];
  } else if (head === "oil" && rest.length >= 1) {
    const oilType = rest[0].replace(/\boil\b/i, "").trim();
    name = `${oilType} oil`;
  } else if (head === "cheese" && rest.length >= 1) {
    const cheeseType = rest[0].replace(/\bcheese\b/i, "").trim();
    name = `${cheeseType} cheese`;
  } else if (head === "sauce" && rest.length >= 1) {
    const sauceType = rest[0].replace(/\bsauce\b/i, "").trim();
    name = /^(?:pesto|salsa|guacamole|hummus|aioli|tzatziki)$/i.test(sauceType)
      ? sauceType
      : `${sauceType} sauce`;
  } else if (head === "catsup") {
    name = "ketchup";
  } else if (head === "spearmint" && /\bfresh\b/i.test(description)) {
    name = "mint";
  } else if (head === "vinegar" && rest.length >= 1) {
    const vType = rest[0].replace(/\bvinegar\b/i, "").trim();
    name = `${vType} vinegar`;
  } else if (head === "syrups" && rest.length >= 1) {
    const sType = rest[0].replace(/\bsyrup\b/i, "").trim();
    name = `${sType} syrup`;
  } else if (head === "beans" && rest.length >= 1) {
    const bType = rest[0].replace(/\bbeans?\b/i, "").trim();
    name = `${bType} beans`;
  } else if (head === "peas" && rest.length >= 1) {
    const pType = rest[0].replace(/\bpeas?\b/i, "").trim();
    name = `${pType} peas`;
  } else if (head === "squash" && rest.length >= 1) {
    const variety = rest.find((r) => !/^(?:winter|summer)$/i.test(r)) ?? rest[0];
    name = /zucchini/i.test(variety) ? "zucchini" : `${variety} squash`;
  } else if (head === "peppers" && rest.length >= 1) {
    const sub = rest.join(" ").toLowerCase();
    if (/sweet/.test(sub)) {
      const color = rest.find((r) => /^(?:red|green|yellow|orange)$/i.test(r));
      name = color ? `${color} bell pepper` : "bell pepper";
    } else if (/jalapeno/i.test(sub)) {
      name = "jalapeno";
    } else if (/serrano/i.test(sub)) {
      name = "serrano pepper";
    } else if (/poblano|pasilla/i.test(sub)) {
      name = "poblano pepper";
    } else if (/hungarian|banana/i.test(sub)) {
      name = "banana pepper";
    } else if (/hot chili/.test(sub)) {
      const color = rest.find((r) => /^(?:red|green)$/i.test(r));
      name = color ? `${color} chili pepper` : "chili pepper";
    } else {
      return null;
    }
  } else if (head === "lettuce" && rest.length >= 1) {
    name = `${rest[0]} lettuce`;
  } else if (head === "cabbage" && rest.length >= 1) {
    name = `${rest[0]} cabbage`;
  } else if (head === "mushrooms" && rest.length >= 1) {
    name = `${rest[0]} mushroom`;
  } else if (head === "rice" && rest.length >= 1) {
    name = `${rest[0]} rice`;
  } else if (head === "flour" || /\bflour$/i.test(head)) {
    name = rest.length ? `${rest[0]} ${head}` : head;
  } else if (head === "alcoholic beverage" && rest.length >= 1) {
    const joined = rest.join(" ").toLowerCase();
    if (/wine/.test(joined) && /red/.test(joined)) name = "red wine";
    else if (/wine/.test(joined) && /white/.test(joined)) name = "white wine";
    else if (/sake/.test(joined)) name = "sake";
    else if (/beer/.test(joined)) name = "beer";
    else if (/rum|vodka|whiskey|gin|brandy|tequila|liqueur/.test(joined)) {
      name = joined.match(/\b(rum|vodka|whiskey|gin|brandy|tequila)\b/)?.[1] ?? "";
    } else return null;
  } else if (head === "pork" || head === "beef" || head === "chicken" || head === "turkey" || head === "lamb" || head === "veal") {
    if (rest.length === 0) {
      name = head;
    } else {
      const cut = rest[0].toLowerCase();
      if (/\b(?:ground|breast|thigh|wing|drumstick|tenderloin|loin|shoulder|chuck|brisket|ribeye|sirloin|flank|skirt|belly|chop|roast|steak|bacon|ham|liver)\b/.test(cut)) {
        name = cut.includes(head) ? cut : `${head} ${cut}`;
      } else {
        return null;
      }
    }
  } else if (rest.length === 0) {
    name = head;
  } else if (rest.length === 1 && rest[0].split(/\s+/).length <= 2) {
    // e.g. "Potatoes, russet" -> "russet potato"; "Onions, red" -> "red onion"
    if (/^(?:green|red|yellow|white|black|purple|sweet|baby|golden|wild|brown|chinese|japanese|thai|italian|french|mexican|persian|english|roma|plum|cherry|russet|yukon|medjool|crimini|shiitake|oyster|portabella|enoki|maitake|chanterelle|butternut|acorn|spaghetti|kabocha|delicata|hubbard|navel|blood|valencia|meyer|key|hass|bartlett|anjou|bosc|bing|sour|tart|granny|fuji|gala|honeycrisp|red delicious|vidalia|pearl|cipollini|savoy|napa|bok|purple|baby|flat-leaf|curly)$/i.test(rest[0])) {
      name = `${rest[0]} ${head}`;
    } else {
      name = head;
    }
  } else {
    name = head;
  }

  name = name
    .replace(/\b(?:or\s+filberts|globe\s+or\s+french|bulb|stalks?|leaves?)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const key = toKey(name);
  if (!key || key.length < 3 || key.length > 36 || key.split("-").length > 4) {
    return null;
  }
  return { key, name, prep };
}

function extractPortionsFromFood(food, foodPrep) {
  const result = {
    gramsPerCup: undefined,
    gramsPerCupByPrep: {},
    gramsPerEach: undefined,
    gramsPerEachBySize: {},
    gramsPerUnit: {},
  };

  let tbspGrams = null;
  let tspGrams = null;

  for (const p of food.foodPortions ?? []) {
    const amount = Number(p.amount);
    const gw = Number(p.gramWeight);
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(gw) || gw <= 0) {
      continue;
    }
    const perOne = gw / amount;
    const mod = String(p.modifier ?? "").trim().toLowerCase();
    if (!mod || /serving|nlea|racc|package|bag|box|can|bottle|jar|container|pouch|order|oz\b|lb\b|pound|gram/.test(mod)) {
      continue;
    }

    // Cup portions
    if (/^cup\b/.test(mod)) {
      if (perOne < 5 || perOne > 450) continue;
      const rounded = Math.round(perOne);
      const prepMatch = mod.match(
        /\b(chopped|diced|sliced|shredded|grated|mashed|pureed|cubes|cubed|pieces|whole|halves|florets|packed|sifted|melted|cooked|uncooked|raw|dry|dried|ground|crumbled|julienned|strips)\b/,
      );
      if (prepMatch) {
        const pk = prepMatch[1] === "cubes" ? "diced" : prepMatch[1] === "pieces" ? "chopped" : prepMatch[1];
        if (!result.gramsPerCupByPrep[pk]) result.gramsPerCupByPrep[pk] = rounded;
      }
      if (foodPrep && !result.gramsPerCupByPrep[foodPrep]) {
        result.gramsPerCupByPrep[foodPrep] = rounded;
      }
      if (result.gramsPerCup === undefined && (!prepMatch || mod === "cup")) {
        result.gramsPerCup = rounded;
      }
      continue;
    }

    if (/^tbsp\b|^tablespoon/.test(mod) && perOne >= 1 && perOne <= 30) {
      if (tbspGrams === null) tbspGrams = perOne;
      continue;
    }
    if (/^tsp\b|^teaspoon/.test(mod) && perOne >= 0.3 && perOne <= 12) {
      if (tspGrams === null) tspGrams = perOne;
      continue;
    }

    // Size-based whole item weights
    const sizeMatch = mod.match(/\b(extra[- ]large|jumbo|small|medium|large)\b/);
    if (
      sizeMatch &&
      !/cup|tbsp|tsp|slice|wedge|piece|strip|cube|ring|chunk|spear|leaf|clove|stalk|rib|sprig|bunch|head/.test(mod)
    ) {
      if (perOne >= 5 && perOne <= 2500) {
        const sizeKey = sizeMatch[1].replace(/\s+/, "-");
        if (!result.gramsPerEachBySize[sizeKey]) {
          result.gramsPerEachBySize[sizeKey] = Math.round(perOne);
        }
      }
      continue;
    }

    // Culinary unit weights
    const unitMatch = mod.match(
      /\b(clove|head|stalk|rib|slice|strip|stick|fillet|filet|bunch|leaf|sprig|spear|ear|wedge|kernel)\b/,
    );
    if (unitMatch) {
      const unitKey = unitMatch[1] === "filet" ? "fillet" : unitMatch[1];
      if (perOne >= 0.3 && perOne <= 1000 && !result.gramsPerUnit[unitKey]) {
        result.gramsPerUnit[unitKey] = Math.round(perOne * 10) / 10;
      }
      continue;
    }

    // Generic whole item ("1 fruit", "1 leek", "1 beet", "1 sprout", "1 pepper", "1 artichoke", "1 breast", "1 thigh")
    if (
      /^(?:fruit|vegetable|whole|pepper|leek|beet|sprout|artichoke|avocado|mango|peach|pear|apple|banana|orange|lemon|lime|plum|apricot|fig|date|carrot|onion|shallot|potato|tomato|cucumber|zucchini|eggplant|turnip|radish|parsnip|fennel|okra|plantain|kiwi|grapefruit|pomegranate|breast|thigh|drumstick|wing|chop|steak|link|patty)\b/.test(
        mod,
      ) &&
      perOne >= 3 &&
      perOne <= 2500
    ) {
      if (result.gramsPerEach === undefined) {
        result.gramsPerEach = Math.round(perOne);
      }
    }
  }

  // Fallback cup density from tbsp/tsp (essential for spices, sauces, oils!)
  if (result.gramsPerCup === undefined) {
    const prepValues = Object.values(result.gramsPerCupByPrep);
    if (prepValues.length > 0) {
      result.gramsPerCup = prepValues[0];
    } else if (tbspGrams !== null) {
      result.gramsPerCup = Math.round(tbspGrams * 16);
    } else if (tspGrams !== null) {
      result.gramsPerCup = Math.round(tspGrams * 48);
    }
  }

  if (result.gramsPerEach === undefined && result.gramsPerEachBySize.medium) {
    result.gramsPerEach = result.gramsPerEachBySize.medium;
  }

  return result;
}

function mergePortions(target, incoming) {
  if (target.gramsPerCup === undefined && incoming.gramsPerCup !== undefined) {
    target.gramsPerCup = incoming.gramsPerCup;
  }
  for (const [k, v] of Object.entries(incoming.gramsPerCupByPrep)) {
    if (target.gramsPerCupByPrep[k] === undefined) target.gramsPerCupByPrep[k] = v;
  }
  if (target.gramsPerEach === undefined && incoming.gramsPerEach !== undefined) {
    target.gramsPerEach = incoming.gramsPerEach;
  }
  for (const [k, v] of Object.entries(incoming.gramsPerEachBySize)) {
    if (target.gramsPerEachBySize[k] === undefined) target.gramsPerEachBySize[k] = v;
  }
  for (const [k, v] of Object.entries(incoming.gramsPerUnit)) {
    if (target.gramsPerUnit[k] === undefined) target.gramsPerUnit[k] = v;
  }
}

// =========================================================================
// 1. Compile USDA FoodData Central SR Legacy Catalog
// =========================================================================
const usdaRaw = JSON.parse(fs.readFileSync(usdaPath, "utf8"));
const usdaFoods = usdaRaw.SRLegacyFoods ?? Object.values(usdaRaw)[0];

// Sort raw/basic entries before cooked/processed so primary cup/each defaults prefer raw staples.
const sortedFoods = [...usdaFoods].sort((a, b) => {
  const aRaw = /\b(?:raw|fresh|uncooked|dry)\b/i.test(a.description) ? 0 : 1;
  const bRaw = /\b(?:raw|fresh|uncooked|dry)\b/i.test(b.description) ? 0 : 1;
  if (aRaw !== bRaw) return aRaw - bRaw;
  return a.description.length - b.description.length;
});

const catalogMap = new Map();

for (const food of sortedFoods) {
  const category = food.foodCategory?.description ?? "";
  if (!ALLOWED_USDA_CATEGORIES.has(category)) continue;
  if (BRAND_OR_PROCESSED_NOISE.test(food.description)) continue;

  const parsed = canonicalizeUsdaDescription(food.description);
  if (!parsed) continue;

  const portions = extractPortionsFromFood(food, parsed.prep);
  const hasAnyPortion =
    portions.gramsPerCup !== undefined ||
    portions.gramsPerEach !== undefined ||
    Object.keys(portions.gramsPerUnit).length > 0 ||
    Object.keys(portions.gramsPerEachBySize).length > 0;
  if (!hasAnyPortion) continue;

  const role = mapCategoryToRole(category, food.description);
  const isFruit =
    category === "Fruits and Fruit Juices" &&
    !/\bjuice\b/i.test(food.description);

  const existing = catalogMap.get(parsed.key);
  if (!existing) {
    catalogMap.set(parsed.key, {
      role,
      ...(isFruit ? { isFruit: true } : {}),
      ...portions,
    });
  } else {
    mergePortions(existing, portions);
  }
}

// Compact serialization (omit empty sub-objects so JSON stays tiny and fast to parse!)
const compactUsda = {};
for (const key of [...catalogMap.keys()].sort()) {
  const entry = catalogMap.get(key);
  const out = { r: entry.role };
  if (entry.isFruit) out.f = 1;
  if (entry.gramsPerCup !== undefined) out.c = entry.gramsPerCup;
  if (Object.keys(entry.gramsPerCupByPrep).length) out.cp = entry.gramsPerCupByPrep;
  if (entry.gramsPerEach !== undefined) out.e = entry.gramsPerEach;
  if (Object.keys(entry.gramsPerEachBySize).length) out.es = entry.gramsPerEachBySize;
  if (Object.keys(entry.gramsPerUnit).length) out.u = entry.gramsPerUnit;
  compactUsda[key] = out;
}

const usdaOutPath = path.join(OUT_DIR, "usda-portion-catalog.json");
fs.writeFileSync(usdaOutPath, JSON.stringify(compactUsda), "utf8");
console.log(
  `Compiled USDA FDC catalog: ${Object.keys(compactUsda).length} foods -> ${(
    fs.statSync(usdaOutPath).size / 1024
  ).toFixed(1)} KB`,
);

// =========================================================================
// 2. Compile OpenFoodFacts Culinary Multilingual & Regional Synonym Index
// =========================================================================
// Target canonical keys we safely allow synonyms to map into (curated core + USDA foods)
const CORE_CANONICAL_ANCHORS = new Map([
  // Key cooking staples mapped from OpenFoodFacts canonical English tag -> Mise groupKey + groupLabel
  ["all-purpose flour", ["all-purpose-flour", "All-purpose flour"]],
  ["wheat flour", ["all-purpose-flour", "All-purpose flour"]],
  ["bread flour", ["bread-flour", "Bread flour"]],
  ["whole wheat flour", ["whole-wheat-flour", "Whole-wheat flour"]],
  ["almond flour", ["almond-flour", "Almond flour"]],
  ["chickpea flour", ["chickpea-flour", "Chickpea flour"]],
  ["corn starch", ["cornstarch", "Cornstarch"]],
  ["cocoa powder", ["cocoa-powder", "Cocoa powder"]],
  ["baking soda", ["baking-soda", "Baking soda"]],
  ["baking powder", ["baking-powder", "Baking powder"]],
  ["yeast", ["yeast", "Yeast"]],
  ["butter", ["butter", "Butter"]],
  ["ghee", ["ghee", "Ghee"]],
  ["olive oil", ["olive-oil", "Olive oil"]],
  ["sesame oil", ["sesame-oil", "Sesame oil"]],
  ["coconut oil", ["coconut-oil", "Coconut oil"]],
  ["sunflower oil", ["neutral-oil", "Neutral oil"]],
  ["rapeseed oil", ["neutral-oil", "Neutral oil"]],
  ["tahini", ["tahini", "Tahini"]],
  ["peanut butter", ["peanut-butter", "Peanut butter"]],
  ["sugar", ["granulated-sugar", "Granulated sugar"]],
  ["brown sugar", ["brown-sugar", "Brown sugar"]],
  ["icing sugar", ["powdered-sugar", "Powdered sugar"]],
  ["honey", ["honey", "Honey"]],
  ["maple syrup", ["maple-syrup", "Maple syrup"]],
  ["egg", ["whole-egg", "Whole egg"]],
  ["egg yolk", ["egg-yolk", "Egg yolk"]],
  ["egg white", ["egg-white", "Egg white"]],
  ["milk", ["milk", "Milk"]],
  ["buttermilk", ["buttermilk", "Buttermilk"]],
  ["heavy cream", ["heavy-cream", "Heavy cream"]],
  ["cream", ["heavy-cream", "Heavy cream"]],
  ["sour cream", ["sour-cream", "Sour cream"]],
  ["yogurt", ["yogurt", "Yogurt"]],
  ["greek yogurt", ["greek-yogurt", "Greek yogurt"]],
  ["cream cheese", ["cream-cheese", "Cream cheese"]],
  ["coconut milk", ["coconut-milk", "Coconut milk"]],
  ["parmesan", ["parmesan", "Parmesan"]],
  ["cheddar", ["cheddar", "Cheddar"]],
  ["mozzarella", ["mozzarella", "Mozzarella"]],
  ["feta", ["feta", "Feta"]],
  ["ricotta", ["ricotta", "Ricotta"]],
  ["gruyere", ["gruyere", "Gruyère"]],
  ["salt", ["salt", "Salt"]],
  ["vanilla", ["vanilla", "Vanilla"]],
  ["garlic", ["garlic", "Garlic"]],
  ["onion", ["onion", "Onion"]],
  ["shallot", ["shallot", "Shallot"]],
  ["spring onion", ["scallions", "Scallions"]],
  ["carrot", ["carrot", "Carrot"]],
  ["celery", ["celery", "Celery"]],
  ["potato", ["potato", "Potato"]],
  ["sweet potato", ["sweet-potato", "Sweet potato"]],
  ["broccoli", ["broccoli", "Broccoli"]],
  ["cauliflower", ["cauliflower", "Cauliflower"]],
  ["cabbage", ["cabbage", "Cabbage"]],
  ["kale", ["kale", "Kale"]],
  ["spinach", ["spinach", "Spinach"]],
  ["arugula", ["arugula", "Arugula"]],
  ["zucchini", ["zucchini", "Zucchini"]],
  ["eggplant", ["eggplant", "Eggplant"]],
  ["bell pepper", ["bell-pepper", "Bell pepper"]],
  ["tomato", ["tomato", "Tomato"]],
  ["tomato paste", ["tomato-paste", "Tomato paste"]],
  ["tomato puree", ["tomato-passata", "Tomato passata"]],
  ["cucumber", ["cucumber", "Cucumber"]],
  ["mushroom", ["mushroom", "Mushroom"]],
  ["corn", ["corn", "Corn"]],
  ["green bean", ["green-beans", "Green beans"]],
  ["asparagus", ["asparagus", "Asparagus"]],
  ["leek", ["leek", "Leek"]],
  ["beetroot", ["beet", "Beet"]],
  ["radish", ["radish", "Radish"]],
  ["turnip", ["turnip", "Turnip"]],
  ["parsnip", ["parsnip", "Parsnip"]],
  ["fennel", ["fennel", "Fennel"]],
  ["artichoke", ["artichoke", "Artichoke"]],
  ["okra", ["okra", "Okra"]],
  ["brussels sprout", ["brussels-sprout", "Brussels sprouts"]],
  ["butternut squash", ["butternut-squash", "Butternut squash"]],
  ["pumpkin", ["pumpkin", "Pumpkin"]],
  ["cilantro", ["cilantro", "Cilantro"]],
  ["basil", ["basil", "Basil"]],
  ["parsley", ["parsley", "Parsley"]],
  ["dill", ["dill", "Dill"]],
  ["mint", ["mint", "Mint"]],
  ["chives", ["chives", "Chives"]],
  ["ginger", ["fresh-ginger", "Fresh ginger"]],
  ["banana", ["banana", "Banana"]],
  ["apple", ["apple", "Apple"]],
  ["lemon", ["lemon", "Lemon"]],
  ["lime", ["lime", "Lime"]],
  ["orange", ["orange", "Orange"]],
  ["avocado", ["avocado", "Avocado"]],
  ["mango", ["mango", "Mango"]],
  ["peach", ["peach", "Peach"]],
  ["pear", ["pear", "Pear"]],
  ["strawberry", ["strawberry", "Strawberry"]],
  ["blueberry", ["blueberry", "Blueberry"]],
  ["raspberry", ["raspberry", "Raspberry"]],
  ["blackberry", ["blackberry", "Blackberry"]],
  ["pineapple", ["pineapple", "Pineapple"]],
  ["lemon juice", ["lemon-juice", "Lemon juice"]],
  ["lime juice", ["lime-juice", "Lime juice"]],
  ["orange juice", ["orange-juice", "Orange juice"]],
  ["soy sauce", ["soy-sauce", "Soy sauce"]],
  ["fish sauce", ["fish-sauce", "Fish sauce"]],
  ["oyster sauce", ["oyster-sauce", "Oyster sauce"]],
  ["worcestershire sauce", ["worcestershire-sauce", "Worcestershire sauce"]],
  ["water", ["water", "Water"]],
  ["red wine", ["red-wine", "Red wine"]],
  ["white wine", ["white-wine", "White wine"]],
  ["mirin", ["mirin", "Mirin"]],
  ["sake", ["sake", "Sake"]],
  ["beer", ["beer", "Beer"]],
  ["apple cider vinegar", ["apple-cider-vinegar", "Apple cider vinegar"]],
  ["balsamic vinegar", ["balsamic-vinegar", "Balsamic vinegar"]],
  ["rice vinegar", ["rice-vinegar", "Rice vinegar"]],
  ["red wine vinegar", ["red-wine-vinegar", "Red wine vinegar"]],
  ["white wine vinegar", ["white-wine-vinegar", "White wine vinegar"]],
  ["black pepper", ["black-pepper", "Black pepper"]],
  ["white pepper", ["white-pepper", "White pepper"]],
  ["cumin", ["cumin", "Cumin"]],
  ["turmeric", ["turmeric", "Turmeric"]],
  ["paprika", ["paprika", "Paprika"]],
  ["cinnamon", ["cinnamon", "Cinnamon"]],
  ["oregano", ["oregano", "Oregano"]],
  ["thyme", ["thyme", "Thyme"]],
  ["rosemary", ["rosemary", "Rosemary"]],
  ["sage", ["sage", "Sage"]],
  ["nutmeg", ["nutmeg", "Nutmeg"]],
  ["cardamom", ["cardamom", "Cardamom"]],
  ["clove", ["cloves", "Cloves"]],
  ["bay leaf", ["bay-leaf", "Bay leaf"]],
  ["saffron", ["saffron", "Saffron"]],
  ["chickpea", ["chickpeas", "Chickpeas"]],
  ["black bean", ["black-beans", "Black beans"]],
  ["kidney bean", ["kidney-beans", "Kidney beans"]],
  ["pinto bean", ["pinto-beans", "Pinto beans"]],
  ["lentil", ["lentils", "Lentils"]],
  ["quinoa", ["quinoa", "Quinoa"]],
  ["couscous", ["couscous", "Couscous"]],
  ["white rice", ["white-rice", "White rice"]],
  ["brown rice", ["brown-rice", "Brown rice"]],
  ["chicken", ["chicken", "Chicken"]],
  ["beef", ["beef", "Beef"]],
  ["pork", ["pork", "Pork"]],
  ["lamb", ["lamb", "Lamb"]],
  ["bacon", ["bacon", "Bacon"]],
  ["shrimp", ["shrimp", "Shrimp"]],
  ["salmon", ["salmon", "Salmon"]],
  ["cod", ["cod", "Cod"]],
  ["tuna", ["tuna", "Tuna"]],
  ["tofu", ["tofu", "Tofu"]],
  ["walnut", ["walnut", "Walnuts"]],
  ["pecan", ["pecan", "Pecans"]],
  ["almond", ["almond", "Almonds"]],
  ["peanut", ["peanut", "Peanuts"]],
  ["cashew", ["cashew", "Cashews"]],
  ["pistachio", ["pistachio", "Pistachios"]],
  ["hazelnut", ["hazelnut", "Hazelnuts"]],
  ["pine nut", ["pine-nut", "Pine nuts"]],
  ["raisin", ["raisin", "Raisins"]],
  ["sesame", ["sesame-seed", "Sesame seeds"]],
  ["miso", ["miso", "Miso"]],
  ["mustard", ["mustard", "Mustard"]],
]);

// Safety blocklist: terms that are ambiguous across food families and must NEVER be
// mapped blindly from OpenFoodFacts (e.g. bare "coriander" could be fresh or ground;
// bare "pepper" could be bell pepper or black pepper; "oil" could be any oil).
const AMBIGUOUS_SYNONYM_BLOCKLIST = new Set([
  "pepper",
  "peppers",
  "coriander",
  "oil",
  "flour",
  "milk",
  "cream",
  "cheese",
  "bean",
  "beans",
  "nut",
  "nuts",
  "seed",
  "seeds",
  "wine",
  "vinegar",
  "stock",
  "broth",
  "sauce",
  "syrup",
  "paste",
  "spice",
  "herb",
  "rice",
  "meat",
  "fish",
  "bread",
  "chili",
  "chilli",
  "chile",
  "chili pepper",
  "red pepper",
  "green pepper",
  "squash",
  "citrus",
  "berry",
  "fruit",
  "vegetable",
  "pimento",
  "pimienta",
  "pfeffer",
  "poivre",
  "pepe",
  "salz",
  "sel",
  "sal",
  "sale",
  "sugar",
  "salt",
  "butter",
  "egg",
  "eggs",
  "onion",
  "garlic",
  "ginger",
  "water",
  "soy",
  "sesame",
]);

// Auto-anchor against ALL curated RULES in src/domain/ingredient-aliases.ts and
// all compiled USDA foods so OpenFoodFacts pulls FR/DE/ES/IT/JA synonyms across
// our entire culinary ontology instead of only a manual anchor subset.
const aliasesSrc = fs.readFileSync(
  path.resolve("src/domain/ingredient-aliases.ts"),
  "utf8",
);
const ruleBlockRegex =
  /\{\s*variants:\s*\[([^\]]+)\],\s*groupKey:\s*"([^"]+)",\s*groupLabel:\s*"([^"]+)"/g;
let ruleMatch;
while ((ruleMatch = ruleBlockRegex.exec(aliasesSrc)) !== null) {
  const [, rawVariants, groupKey, groupLabel] = ruleMatch;
  const variants = [...rawVariants.matchAll(/"([^"]+)"/g)].map((m) =>
    m[1].trim().toLowerCase(),
  );
  for (const variant of variants) {
    if (variant.length < 3) continue;
    if (AMBIGUOUS_SYNONYM_BLOCKLIST.has(variant)) continue;
    if (!CORE_CANONICAL_ANCHORS.has(variant)) {
      CORE_CANONICAL_ANCHORS.set(variant, [groupKey, groupLabel]);
    }
  }
}

// Also collect every curated portion-weight key so foreign false friends
// (e.g. Italian "orzo" = barley vs. English pasta "orzo") never hijack an
// existing English culinary staple.
const portionWeightsSrc = fs.readFileSync(
  path.resolve("src/domain/portion-weights.ts"),
  "utf8",
);
const PROTECTED_ENGLISH_TERMS = new Set(["orzo", "pasta", "salsa", "pane", "farro"]);
for (const m of portionWeightsSrc.matchAll(/^\s*(?:"([a-z0-9-]+)"|([a-z][a-z0-9-]*))\s*:\s*\{/gm)) {
  const key = m[1] || m[2];
  if (key) PROTECTED_ENGLISH_TERMS.add(key.replace(/-/g, " "));
}

for (const [usdaKey] of Object.entries(compactUsda)) {
  const phrase = usdaKey.replace(/-/g, " ");
  if (phrase.length < 3 || AMBIGUOUS_SYNONYM_BLOCKLIST.has(phrase)) continue;
  if (!CORE_CANONICAL_ANCHORS.has(phrase)) {
    const label = phrase.charAt(0).toUpperCase() + phrase.slice(1);
    CORE_CANONICAL_ANCHORS.set(phrase, [usdaKey, label]);
  }
}

const TARGET_LANGS = new Set(["en", "fr", "de", "es", "it", "nl", "ja"]);

const offRaw = fs.readFileSync(offPath, "utf8");
const offBlocks = offRaw.split(/\r?\n\r?\n+/);

// Map: normalized synonym -> [groupKey, groupLabel]
const synonymsMap = new Map();

for (const block of offBlocks) {
  const lines = block
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && !l.startsWith("<"));
  if (!lines.length) continue;

  const enLine = lines.find((l) => l.startsWith("en:"));
  if (!enLine) continue;

  const enTerms = enLine
    .slice(3)
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (!enTerms.length) continue;

  // Match block to one of our explicit canonical culinary anchors (first exact en term wins!)
  let matchedAnchor = null;
  for (const term of enTerms.slice(0, 2)) {
    const cleanTerm = term.replace(/\s+/g, " ");
    const singularTerm = cleanTerm
      .split(" ")
      .map((w, i, arr) => (i === arr.length - 1 ? singularizeWord(w) : w))
      .join(" ");
    if (CORE_CANONICAL_ANCHORS.has(cleanTerm)) {
      matchedAnchor = CORE_CANONICAL_ANCHORS.get(cleanTerm);
      break;
    }
    if (CORE_CANONICAL_ANCHORS.has(singularTerm)) {
      matchedAnchor = CORE_CANONICAL_ANCHORS.get(singularTerm);
      break;
    }
  }
  if (!matchedAnchor) continue;

  const [groupKey, groupLabel] = matchedAnchor;

  for (const line of lines) {
    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0 || colonIdx > 3) continue;
    const lang = line.slice(0, colonIdx).toLowerCase();
    if (!TARGET_LANGS.has(lang)) continue;

    const terms = line
      .slice(colonIdx + 1)
      .split(",")
      .map((t) => t.trim().toLowerCase().replace(/\s+/g, " "))
      .filter(Boolean);

    // Take up to 4 clean primary terms per language to avoid noisy product-label slang
    for (const term of terms.slice(0, 4)) {
      if (term.length < 2 || term.length > 36) continue;
      if (/[0-9%()\/:]/.test(term)) continue;
      if (AMBIGUOUS_SYNONYM_BLOCKLIST.has(term)) continue;
      // Never let an OpenFoodFacts synonym hijack a canonical term belonging to a different groupKey
      const existingAnchor = CORE_CANONICAL_ANCHORS.get(term);
      if (existingAnchor && existingAnchor[0] !== groupKey) continue;
      if (
        lang !== "en" &&
        PROTECTED_ENGLISH_TERMS.has(term) &&
        term.replace(/\s+/g, "-") !== groupKey
      ) {
        continue;
      }
      // Skip English terms that differ from canonical only by product qualifiers
      if (lang === "en" && /\b(?:organic|fresh|frozen|canned|dried|powdered|powder|ground|chopped|sliced|diced|cooked|raw|smoked|roasted|toasted|salted|unsalted|sweetened|unsweetened|concentrate|extract|juice|oil|flour|starch|paste|sauce|butter|milk|cream|seed|seeds|leaf|leaves)\b/.test(term) && !term.includes(groupLabel.toLowerCase())) {
        continue;
      }
      if (!synonymsMap.has(term)) {
        synonymsMap.set(term, [groupKey, groupLabel]);
      }
    }
  }
}

// Add high-value curated multilingual/regional culinary synonyms that OpenFoodFacts splits or omits
const CURATED_MULTILINGUAL_ADDITIONS = [
  // French
  ["beurre", "butter", "Butter"],
  ["beurre doux", "butter", "Butter"],
  ["beurre demi-sel", "butter", "Butter"],
  ["farine", "all-purpose-flour", "All-purpose flour"],
  ["farine de blé", "all-purpose-flour", "All-purpose flour"],
  ["sucre", "granulated-sugar", "Granulated sugar"],
  ["sucre en poudre", "granulated-sugar", "Granulated sugar"],
  ["sucre glace", "powdered-sugar", "Powdered sugar"],
  ["cassonade", "brown-sugar", "Brown sugar"],
  ["oeuf", "whole-egg", "Whole egg"],
  ["oeufs", "whole-egg", "Whole egg"],
  ["œuf", "whole-egg", "Whole egg"],
  ["œufs", "whole-egg", "Whole egg"],
  ["lait", "milk", "Milk"],
  ["lait entier", "milk", "Milk"],
  ["crème fraîche", "heavy-cream", "Heavy cream"],
  ["crème liquide", "heavy-cream", "Heavy cream"],
  ["huile d'olive", "olive-oil", "Olive oil"],
  ["ail", "garlic", "Garlic"],
  ["oignon", "onion", "Onion"],
  ["oignons", "onion", "Onion"],
  ["échalote", "shallot", "Shallot"],
  ["échalotes", "shallot", "Shallot"],
  ["carotte", "carrot", "Carrot"],
  ["carottes", "carrot", "Carrot"],
  ["pomme de terre", "potato", "Potato"],
  ["pommes de terre", "potato", "Potato"],
  ["tomate", "tomato", "Tomato"],
  ["tomates", "tomato", "Tomato"],
  ["poivron", "bell-pepper", "Bell pepper"],
  ["poivrons", "bell-pepper", "Bell pepper"],
  ["persil", "parsley", "Parsley"],
  ["basilic", "basil", "Basil"],
  ["coriandre fraîche", "cilantro", "Cilantro"],
  ["sel", "salt", "Salt"],
  ["poivre noir", "black-pepper", "Black pepper"],
  ["vin blanc", "white-wine", "White wine"],
  ["vin rouge", "red-wine", "Red wine"],
  ["eau", "water", "Water"],
  // German
  ["mehl", "all-purpose-flour", "All-purpose flour"],
  ["weizenmehl", "all-purpose-flour", "All-purpose flour"],
  ["zucker", "granulated-sugar", "Granulated sugar"],
  ["puderzucker", "powdered-sugar", "Powdered sugar"],
  ["brauner zucker", "brown-sugar", "Brown sugar"],
  ["olivenöl", "olive-oil", "Olive oil"],
  ["pflanzenöl", "neutral-oil", "Neutral oil"],
  ["sonnenblumenöl", "neutral-oil", "Neutral oil"],
  ["rapsöl", "neutral-oil", "Neutral oil"],
  ["knoblauch", "garlic", "Garlic"],
  ["knoblauchzehe", "garlic", "Garlic"],
  ["knoblauchzehen", "garlic", "Garlic"],
  ["hühnerbrühe", "chicken-broth", "Chicken broth"],
  ["rinderbrühe", "beef-broth", "Beef broth"],
  ["gemüsebrühe", "vegetable-broth", "Vegetable broth"],
  ["schweinehackfleisch", "ground-pork", "Ground pork"],
  ["rinderhackfleisch", "ground-beef", "Ground beef"],
  ["sojamilch", "soy-milk", "Soy milk"],
  ["sesampaste", "sesame-paste", "Sesame paste"],
  ["sesamsaat", "sesame-seed", "Sesame seeds"],
  ["chili-öl", "chili-oil", "Chili oil"],
  ["ramen-nudeln", "ramen-noodles", "Ramen noodles"],
  ["sojasprossen", "bean-sprouts", "Bean sprouts"],
  ["zwiebel", "onion", "Onion"],
  ["zwiebeln", "onion", "Onion"],
  ["karotte", "carrot", "Carrot"],
  ["karotten", "carrot", "Carrot"],
  ["möhre", "carrot", "Carrot"],
  ["möhren", "carrot", "Carrot"],
  ["kartoffel", "potato", "Potato"],
  ["kartoffeln", "potato", "Potato"],
  ["ei", "whole-egg", "Whole egg"],
  ["eier", "whole-egg", "Whole egg"],
  ["milch", "milk", "Milk"],
  ["sahne", "heavy-cream", "Heavy cream"],
  ["schlagsahne", "heavy-cream", "Heavy cream"],
  ["salz", "salt", "Salt"],
  ["schwarzer pfeffer", "black-pepper", "Black pepper"],
  ["wasser", "water", "Water"],
  ["weißwein", "white-wine", "White wine"],
  ["rotwein", "red-wine", "Red wine"],
  // Spanish
  ["harina", "all-purpose-flour", "All-purpose flour"],
  ["azúcar", "granulated-sugar", "Granulated sugar"],
  ["mantequilla", "butter", "Butter"],
  ["aceite de oliva", "olive-oil", "Olive oil"],
  ["ajo", "garlic", "Garlic"],
  ["cebolla", "onion", "Onion"],
  ["cebollas", "onion", "Onion"],
  ["zanahoria", "carrot", "Carrot"],
  ["zanahorias", "carrot", "Carrot"],
  ["huevo", "whole-egg", "Whole egg"],
  ["huevos", "whole-egg", "Whole egg"],
  ["leche", "milk", "Milk"],
  ["sal", "salt", "Salt"],
  ["pimienta negra", "black-pepper", "Black pepper"],
  ["agua", "water", "Water"],
  ["perejil", "parsley", "Parsley"],
  ["albahaca", "basil", "Basil"],
  // Italian
  ["farina", "all-purpose-flour", "All-purpose flour"],
  ["zucchero", "granulated-sugar", "Granulated sugar"],
  ["burro", "butter", "Butter"],
  ["olio d'oliva", "olive-oil", "Olive oil"],
  ["olio extravergine d'oliva", "olive-oil", "Olive oil"],
  ["aglio", "garlic", "Garlic"],
  ["cipolla", "onion", "Onion"],
  ["cipolle", "onion", "Onion"],
  ["uovo", "whole-egg", "Whole egg"],
  ["uova", "whole-egg", "Whole egg"],
  ["latte", "milk", "Milk"],
  ["sale", "salt", "Salt"],
  ["pepe nero", "black-pepper", "Black pepper"],
  ["acqua", "water", "Water"],
  ["prezzemolo", "parsley", "Parsley"],
  ["basilico", "basil", "Basil"],
  ["pomodoro", "tomato", "Tomato"],
  ["pomodori", "tomato", "Tomato"],
  // Dutch
  ["ui", "onion", "Onion"],
  ["uien", "onion", "Onion"],
  ["knoflook", "garlic", "Garlic"],
  ["boter", "butter", "Butter"],
  ["bloem", "all-purpose-flour", "All-purpose flour"],
  ["suiker", "granulated-sugar", "Granulated sugar"],
  ["zout", "salt", "Salt"],
  ["melk", "milk", "Milk"],
  ["slagroom", "heavy-cream", "Heavy cream"],
  // Japanese
  ["醤油", "soy-sauce", "Soy sauce"],
  ["しょうゆ", "soy-sauce", "Soy sauce"],
  ["みりん", "mirin", "Mirin"],
  ["味醂", "mirin", "Mirin"],
  ["酒", "sake", "Sake"],
  ["料理酒", "sake", "Sake"],
  ["砂糖", "granulated-sugar", "Granulated sugar"],
  ["塩", "salt", "Salt"],
  ["水", "water", "Water"],
  ["にんにく", "garlic", "Garlic"],
  ["玉ねぎ", "onion", "Onion"],
  ["たまねぎ", "onion", "Onion"],
  ["生姜", "fresh-ginger", "Fresh ginger"],
  ["しょうが", "fresh-ginger", "Fresh ginger"],
  ["ごま油", "sesame-oil", "Sesame oil"],
  ["卵", "whole-egg", "Whole egg"],
  ["牛乳", "milk", "Milk"],
  ["バター", "butter", "Butter"],
  ["薄力粉", "cake-flour", "Cake flour"],
  ["強力粉", "bread-flour", "Bread flour"],
  ["片栗粉", "cornstarch", "Cornstarch"],
  ["鶏もも肉", "chicken-thigh", "Chicken thigh"],
  ["鶏むね肉", "chicken-breast", "Chicken breast"],
  ["豆乳", "soy-milk", "Soy milk"],
  ["ラー油", "chili-oil", "Chili oil"],
  ["豆板醤", "doubanjiang", "Doubanjiang"],
  ["練りごま", "sesame-paste", "Sesame paste"],
  ["もやし", "bean-sprouts", "Bean sprouts"],
  ["中華麺", "ramen-noodles", "Ramen noodles"],
  ["長ねぎ", "scallions", "Scallions"],
  ["長ネギ", "scallions", "Scallions"],
  ["ねぎ", "scallions", "Scallions"],
  ["ネギ", "scallions", "Scallions"],
  ["青ねぎ", "scallions", "Scallions"],
  ["万能ねぎ", "scallions", "Scallions"],
  ["味噌", "miso", "Miso"],
  ["みそ", "miso", "Miso"],
  ["しいたけ", "mushroom", "Mushroom"],
  ["椎茸", "mushroom", "Mushroom"],
  // Regional UK / AU / Indian / Asian English synonyms
  ["beetroot", "beet", "Beet"],
  ["beetroots", "beet", "Beet"],
  ["pak choi", "bok-choy", "Bok choy"],
  ["pok choi", "bok-choy", "Bok choy"],
  ["swede", "rutabaga", "Rutabaga"],
  ["mangetout", "snow-pea", "Snow peas"],
  ["broad beans", "fava-bean", "Fava beans"],
  ["broad bean", "fava-bean", "Fava beans"],
  ["cos lettuce", "romaine-lettuce", "Romaine lettuce"],
  ["ladyfinger", "okra", "Okra"],
  ["bhindi", "okra", "Okra"],
  ["jeera", "cumin", "Cumin"],
  ["haldi", "turmeric", "Turmeric"],
  ["elaichi", "cardamom", "Cardamom"],
  ["laung", "cloves", "Cloves"],
  ["dalchini", "cinnamon", "Cinnamon"],
  ["besan", "chickpea-flour", "Chickpea flour"],
  ["gram flour", "chickpea-flour", "Chickpea flour"],
  ["shoyu", "soy-sauce", "Soy sauce"],
  ["tamari", "soy-sauce", "Soy sauce"],
  ["katsuobushi", "bonito-flakes", "Bonito flakes"],
  ["minced pork", "ground-pork", "Ground pork"],
  ["pork mince", "ground-pork", "Ground pork"],
  ["minced lamb", "ground-lamb", "Ground lamb"],
  ["lamb mince", "ground-lamb", "Ground lamb"],
  ["minced turkey", "ground-turkey", "Ground turkey"],
  ["minced chicken", "ground-chicken", "Ground chicken"],
  ["golden raisins", "raisin", "Raisins"],
  ["sultanas", "raisin", "Raisins"],
  ["black peppercorns", "black-pepper", "Black pepper"],
];

for (const [term, groupKey, groupLabel] of CURATED_MULTILINGUAL_ADDITIONS) {
  synonymsMap.set(term.toLowerCase(), [groupKey, groupLabel]);
}

const compactSynonyms = {};
for (const term of [...synonymsMap.keys()].sort()) {
  compactSynonyms[term] = synonymsMap.get(term);
}

const offOutPath = path.join(OUT_DIR, "openfoodfacts-synonyms.json");
fs.writeFileSync(offOutPath, JSON.stringify(compactSynonyms), "utf8");
console.log(
  `Compiled OpenFoodFacts culinary synonyms: ${Object.keys(compactSynonyms).length} terms -> ${(
    fs.statSync(offOutPath).size / 1024
  ).toFixed(1)} KB`,
);
