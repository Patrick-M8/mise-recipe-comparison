import { lookupUsdaPortionWeight } from "./food-catalog";

export type PortionSize = "small" | "medium" | "large" | "extra-large" | "jumbo";

export type PortionReferenceSource = "USDA FDC" | "FAO/INFOODS" | "King Arthur";

export type PortionWeightEntry = {
  /** Standard volume density in grams per US cup (236.588 ml). */
  gramsPerCup?: number;
  /** Prepared-form cup overrides (e.g. grated, shredded, chopped, cooked). */
  gramsPerCupByPrep?: Readonly<Record<string, number>>;
  /** Count-based whole-item weight in grams (defaults to USDA medium for produce). */
  gramsPerEach?: number;
  /** Size-specific whole-item weights in grams. */
  gramsPerEachBySize?: Readonly<Partial<Record<PortionSize, number>>>;
  /** Singular culinary unit weights in grams (clove, stalk, rib, slice, strip, head). */
  gramsPerUnit?: Readonly<Record<string, number>>;
  /** Auditable data source surfaced in Inspect weights. */
  reference: PortionReferenceSource;
};

/**
 * Curated, inspectable portion & density table derived from public-domain
 * USDA FoodData Central (CC0 1.0), FAO/INFOODS Density Database v2.0,
 * and King Arthur Baking standard cup weights.
 *
 * Unlisted ingredients intentionally stay unconvertible rather than guessing.
 */
export const PORTION_WEIGHTS_BY_GROUP_KEY: Readonly<Record<string, PortionWeightEntry>> = {
  // --- Baking dry & starches ---
  "all-purpose-flour": { gramsPerCup: 120, reference: "King Arthur" },
  "bread-flour": { gramsPerCup: 120, reference: "King Arthur" },
  "cake-flour": { gramsPerCup: 114, reference: "King Arthur" },
  "pastry-flour": { gramsPerCup: 106, reference: "King Arthur" },
  "whole-wheat-flour": { gramsPerCup: 113, reference: "King Arthur" },
  "rye-flour": { gramsPerCup: 106, reference: "King Arthur" },
  "almond-flour": { gramsPerCup: 96, reference: "King Arthur" },
  "chickpea-flour": { gramsPerCup: 92, reference: "USDA FDC" },
  "oat-flour": { gramsPerCup: 92, reference: "King Arthur" },
  "coconut-flour": { gramsPerCup: 128, reference: "King Arthur" },
  cornstarch: { gramsPerCup: 128, reference: "USDA FDC" },
  cornmeal: { gramsPerCup: 138, reference: "USDA FDC" },
  "cocoa-powder": { gramsPerCup: 85, reference: "King Arthur" },
  "rolled-oats": { gramsPerCup: 90, reference: "King Arthur" },
  "steel-cut-oats": { gramsPerCup: 170, reference: "King Arthur" },
  breadcrumbs: { gramsPerCup: 108, reference: "USDA FDC" },
  panko: { gramsPerCup: 60, reference: "USDA FDC" },
  "baking-soda": { gramsPerCup: 230, reference: "USDA FDC" },
  "baking-powder": { gramsPerCup: 230, reference: "USDA FDC" },
  yeast: { gramsPerCup: 150, reference: "King Arthur" },
  salt: { gramsPerCup: 288, reference: "USDA FDC" },

  // --- Sugars & syrups ---
  "granulated-sugar": { gramsPerCup: 200, reference: "King Arthur" },
  "brown-sugar": { gramsPerCup: 213, reference: "King Arthur" },
  "powdered-sugar": { gramsPerCup: 120, reference: "King Arthur" },
  honey: { gramsPerCup: 340, reference: "USDA FDC" },
  "maple-syrup": { gramsPerCup: 312, reference: "USDA FDC" },
  molasses: { gramsPerCup: 340, reference: "USDA FDC" },
  "corn-syrup": { gramsPerCup: 312, reference: "USDA FDC" },
  agave: { gramsPerCup: 336, reference: "USDA FDC" },
  "agave-nectar": { gramsPerCup: 336, reference: "USDA FDC" },
  "palm-sugar": {
    gramsPerCup: 200,
    gramsPerCupByPrep: { packed: 240, chopped: 200 },
    reference: "USDA FDC",
  },

  // --- Fats & oils ---
  butter: { gramsPerCup: 227, gramsPerUnit: { stick: 113.4 }, reference: "USDA FDC" },
  ghee: { gramsPerCup: 205, reference: "USDA FDC" },
  oil: { gramsPerCup: 218, reference: "FAO/INFOODS" },
  "olive-oil": { gramsPerCup: 218, reference: "FAO/INFOODS" },
  "neutral-oil": { gramsPerCup: 218, reference: "FAO/INFOODS" },
  "sesame-oil": { gramsPerCup: 218, reference: "USDA FDC" },
  "chili-oil": { gramsPerCup: 218, reference: "FAO/INFOODS" },
  "coconut-oil": { gramsPerCup: 218, reference: "USDA FDC" },
  shortening: { gramsPerCup: 205, reference: "USDA FDC" },
  lard: { gramsPerCup: 205, reference: "USDA FDC" },
  tahini: { gramsPerCup: 240, reference: "USDA FDC" },
  "sesame-paste": { gramsPerCup: 240, reference: "USDA FDC" },
  "peanut-butter": { gramsPerCup: 258, reference: "USDA FDC" },
  "almond-butter": { gramsPerCup: 250, reference: "USDA FDC" },
  mayonnaise: { gramsPerCup: 220, reference: "USDA FDC" },

  // --- Dairy, plant milks & cheeses ---
  milk: { gramsPerCup: 240, reference: "USDA FDC" },
  buttermilk: { gramsPerCup: 240, reference: "USDA FDC" },
  "evaporated-milk": { gramsPerCup: 252, reference: "USDA FDC" },
  "sweetened-condensed-milk": { gramsPerCup: 306, reference: "USDA FDC" },
  "heavy-cream": { gramsPerCup: 240, reference: "USDA FDC" },
  "half-and-half": { gramsPerCup: 242, reference: "USDA FDC" },
  "sour-cream": { gramsPerCup: 240, reference: "USDA FDC" },
  yogurt: { gramsPerCup: 245, reference: "USDA FDC" },
  "greek-yogurt": { gramsPerCup: 245, reference: "USDA FDC" },
  "cream-cheese": { gramsPerCup: 227, reference: "USDA FDC" },
  ricotta: { gramsPerCup: 246, reference: "USDA FDC" },
  "coconut-milk": { gramsPerCup: 240, reference: "USDA FDC" },
  "almond-milk": { gramsPerCup: 240, reference: "USDA FDC" },
  "oat-milk": { gramsPerCup: 240, reference: "USDA FDC" },
  "soy-milk": { gramsPerCup: 243, reference: "USDA FDC" },
  "non-dairy-milk": { gramsPerCup: 243, reference: "USDA FDC" },
  doubanjiang: { gramsPerCup: 275, reference: "USDA FDC" },
  miso: { gramsPerCup: 275, reference: "USDA FDC" },
  parmesan: {
    gramsPerCup: 100,
    gramsPerCupByPrep: { grated: 100, shredded: 85 },
    reference: "USDA FDC",
  },
  cheddar: {
    gramsPerCup: 113,
    gramsPerCupByPrep: { shredded: 113, grated: 113, diced: 132 },
    reference: "USDA FDC",
  },
  mozzarella: {
    gramsPerCup: 112,
    gramsPerCupByPrep: { shredded: 112, grated: 112, diced: 132 },
    reference: "USDA FDC",
  },
  "feta-cheese": { gramsPerCup: 150, reference: "USDA FDC" },
  feta: { gramsPerCup: 150, reference: "USDA FDC" },
  gruyere: {
    gramsPerCup: 108,
    gramsPerCupByPrep: { grated: 108, shredded: 108, diced: 132 },
    reference: "USDA FDC",
  },

  // --- Eggs ---
  "whole-egg": {
    gramsPerEach: 50,
    gramsPerEachBySize: {
      small: 38,
      medium: 44,
      large: 50,
      "extra-large": 56,
      jumbo: 63,
    },
    reference: "USDA FDC",
  },
  "egg-yolk": { gramsPerEach: 18, reference: "USDA FDC" },
  "egg-white": { gramsPerEach: 32, reference: "USDA FDC" },

  // --- Liquids, stocks, acids & sauces ---
  water: { gramsPerCup: 240, reference: "FAO/INFOODS" },
  broth: { gramsPerCup: 240, reference: "USDA FDC" },
  stock: { gramsPerCup: 240, reference: "USDA FDC" },
  "chicken-broth": { gramsPerCup: 240, reference: "USDA FDC" },
  "beef-broth": { gramsPerCup: 240, reference: "USDA FDC" },
  "vegetable-broth": { gramsPerCup: 240, reference: "USDA FDC" },
  "lemon-juice": { gramsPerCup: 240, reference: "USDA FDC" },
  "lime-juice": { gramsPerCup: 240, reference: "USDA FDC" },
  "orange-juice": { gramsPerCup: 248, reference: "USDA FDC" },
  "soy-sauce": { gramsPerCup: 255, reference: "USDA FDC" },
  "fish-sauce": { gramsPerCup: 288, reference: "USDA FDC" },
  "oyster-sauce": { gramsPerCup: 288, reference: "USDA FDC" },
  "worcestershire-sauce": { gramsPerCup: 272, reference: "USDA FDC" },
  "apple-cider-vinegar": { gramsPerCup: 239, reference: "USDA FDC" },
  "balsamic-vinegar": { gramsPerCup: 255, reference: "USDA FDC" },
  "rice-vinegar": { gramsPerCup: 239, reference: "USDA FDC" },
  "red-wine-vinegar": { gramsPerCup: 239, reference: "USDA FDC" },
  "white-wine-vinegar": { gramsPerCup: 239, reference: "USDA FDC" },
  "white-wine": { gramsPerCup: 235, reference: "USDA FDC" },
  "red-wine": { gramsPerCup: 235, reference: "USDA FDC" },
  sherry: { gramsPerCup: 235, reference: "USDA FDC" },
  vermouth: { gramsPerCup: 235, reference: "USDA FDC" },
  brandy: { gramsPerCup: 222, reference: "USDA FDC" },
  "rice-wine": { gramsPerCup: 235, reference: "FAO/INFOODS" },
  "shaoxing-wine": { gramsPerCup: 235, reference: "FAO/INFOODS" },
  sake: { gramsPerCup: 235, reference: "USDA FDC" },
  mirin: { gramsPerCup: 256, reference: "USDA FDC" },
  beer: { gramsPerCup: 237, reference: "USDA FDC" },
  vanilla: { gramsPerCup: 208, reference: "USDA FDC" },
  "tomato-paste": { gramsPerCup: 262, reference: "USDA FDC" },
  "tomato-passata": { gramsPerCup: 250, reference: "USDA FDC" },
  "canned-tomatoes": { gramsPerCup: 240, reference: "USDA FDC" },
  "green-curry-paste": { gramsPerCup: 256, reference: "FAO/INFOODS" },

  // --- Produce, aromatics & fresh herbs (USDA FDC standard weights) ---
  carrot: {
    gramsPerEach: 61,
    gramsPerEachBySize: { small: 50, medium: 61, large: 72 },
    gramsPerCup: 128,
    gramsPerCupByPrep: { chopped: 128, diced: 128, sliced: 122, grated: 110, shredded: 110 },
    reference: "USDA FDC",
  },
  onion: {
    gramsPerEach: 110,
    gramsPerEachBySize: { small: 70, medium: 110, large: 150 },
    gramsPerCup: 160,
    gramsPerCupByPrep: { chopped: 160, diced: 160, sliced: 115 },
    reference: "USDA FDC",
  },
  shallot: {
    gramsPerEach: 40,
    gramsPerEachBySize: { small: 25, medium: 40, large: 60 },
    gramsPerCup: 160,
    reference: "USDA FDC",
  },
  garlic: {
    gramsPerUnit: { clove: 3, head: 45 },
    gramsPerCup: 136,
    gramsPerCupByPrep: { minced: 136, chopped: 136 },
    reference: "USDA FDC",
  },
  celery: {
    gramsPerUnit: { stalk: 40, rib: 40 },
    gramsPerCup: 101,
    gramsPerCupByPrep: { chopped: 101, diced: 101, sliced: 101 },
    reference: "USDA FDC",
  },
  potato: {
    gramsPerEach: 213,
    gramsPerEachBySize: { small: 170, medium: 213, large: 369 },
    gramsPerCup: 150,
    gramsPerCupByPrep: { diced: 150, chopped: 150, mashed: 210 },
    reference: "USDA FDC",
  },
  "sweet-potato": {
    gramsPerEach: 130,
    gramsPerEachBySize: { small: 85, medium: 130, large: 180 },
    gramsPerCup: 133,
    gramsPerCupByPrep: { diced: 133, mashed: 255 },
    reference: "USDA FDC",
  },
  broccoli: {
    gramsPerCup: 91,
    gramsPerCupByPrep: { chopped: 91, florets: 91, cooked: 156 },
    gramsPerUnit: { head: 300 },
    reference: "USDA FDC",
  },
  "green-beans": {
    gramsPerCup: 100,
    gramsPerCupByPrep: { cooked: 125, boiled: 125 },
    reference: "USDA FDC",
  },
  cucumber: {
    gramsPerEach: 301,
    gramsPerCup: 104,
    gramsPerCupByPrep: { sliced: 104, chopped: 119, diced: 119 },
    reference: "USDA FDC",
  },
  tomato: {
    gramsPerEach: 123,
    gramsPerEachBySize: { small: 91, medium: 123, large: 182 },
    gramsPerCup: 180,
    gramsPerCupByPrep: { chopped: 180, diced: 180 },
    reference: "USDA FDC",
  },
  "bell-pepper": {
    gramsPerEach: 119,
    gramsPerEachBySize: { small: 74, medium: 119, large: 164 },
    gramsPerCup: 149,
    gramsPerCupByPrep: { chopped: 149, diced: 149, sliced: 92 },
    reference: "USDA FDC",
  },
  zucchini: {
    gramsPerEach: 196,
    gramsPerEachBySize: { small: 118, medium: 196, large: 323 },
    gramsPerCup: 124,
    gramsPerCupByPrep: { chopped: 124, diced: 124, sliced: 113, shredded: 124, grated: 124 },
    reference: "USDA FDC",
  },
  eggplant: {
    gramsPerEach: 458,
    gramsPerEachBySize: { small: 300, medium: 458, large: 600 },
    gramsPerCup: 82,
    reference: "USDA FDC",
  },
  scallions: {
    gramsPerEach: 15,
    gramsPerUnit: { stalk: 15 },
    gramsPerCup: 100,
    gramsPerCupByPrep: { chopped: 100, sliced: 100 },
    reference: "USDA FDC",
  },
  spinach: {
    gramsPerCup: 30,
    gramsPerCupByPrep: { cooked: 180, packed: 30 },
    reference: "USDA FDC",
  },
  arugula: { gramsPerCup: 20, reference: "USDA FDC" },
  mushroom: {
    gramsPerEach: 18,
    gramsPerEachBySize: { small: 10, medium: 18, large: 23 },
    gramsPerCup: 70,
    gramsPerCupByPrep: { sliced: 70, chopped: 70, whole: 96 },
    reference: "USDA FDC",
  },
  corn: { gramsPerCup: 164, reference: "USDA FDC" },
  cilantro: { gramsPerCup: 16, reference: "USDA FDC" },
  basil: { gramsPerCup: 24, reference: "USDA FDC" },
  "thai-basil": { gramsPerCup: 24, reference: "USDA FDC" },
  parsley: { gramsPerCup: 60, reference: "USDA FDC" },
  dill: { gramsPerCup: 9, reference: "USDA FDC" },
  "fresh-ginger": {
    gramsPerCup: 96,
    gramsPerCupByPrep: { grated: 96, minced: 96, sliced: 96 },
    gramsPerEach: 24,
    gramsPerUnit: { knob: 24, inch: 24, piece: 24, clove: 15 },
    reference: "USDA FDC",
  },
  "bok-choy": {
    gramsPerCup: 70,
    gramsPerCupByPrep: { raw: 70, shredded: 70, chopped: 70, cooked: 170 },
    gramsPerEach: 170,
    gramsPerEachBySize: { small: 110, medium: 170, large: 350 },
    gramsPerUnit: { head: 170, leaf: 14 },
    reference: "USDA FDC",
  },
  "bean-sprouts": {
    gramsPerCup: 104,
    reference: "USDA FDC",
  },
  banana: {
    gramsPerEach: 118,
    gramsPerEachBySize: { small: 101, medium: 118, large: 136 },
    gramsPerCup: 225,
    gramsPerCupByPrep: { mashed: 225, sliced: 150 },
    reference: "USDA FDC",
  },
  apple: {
    gramsPerEach: 182,
    gramsPerEachBySize: { small: 149, medium: 182, large: 223 },
    gramsPerCup: 125,
    gramsPerCupByPrep: { chopped: 125, diced: 125, sliced: 109 },
    reference: "USDA FDC",
  },
  lemon: {
    gramsPerEach: 58,
    gramsPerEachBySize: { small: 48, medium: 58, large: 84 },
    reference: "USDA FDC",
  },
  lime: {
    gramsPerEach: 67,
    gramsPerEachBySize: { small: 50, medium: 67, large: 80 },
    reference: "USDA FDC",
  },
  avocado: {
    gramsPerEach: 150,
    gramsPerEachBySize: { small: 115, medium: 150, large: 200 },
    gramsPerCup: 150,
    gramsPerCupByPrep: { mashed: 230, diced: 150, sliced: 146 },
    reference: "USDA FDC",
  },
  "black-pepper": { gramsPerCup: 102, reference: "USDA FDC" },
  "white-pepper": { gramsPerCup: 96, reference: "USDA FDC" },
  cumin: { gramsPerCup: 100, reference: "USDA FDC" },
  "ground-coriander": { gramsPerCup: 86, reference: "USDA FDC" },
  turmeric: { gramsPerCup: 144, reference: "USDA FDC" },
  paprika: { gramsPerCup: 110, reference: "USDA FDC" },
  "smoked-paprika": { gramsPerCup: 110, reference: "USDA FDC" },
  cinnamon: { gramsPerCup: 125, reference: "USDA FDC" },
  oregano: { gramsPerCup: 48, reference: "USDA FDC" },
  thyme: { gramsPerCup: 48, reference: "USDA FDC" },
  "cayenne-pepper": { gramsPerCup: 86, reference: "USDA FDC" },
  "chili-powder": { gramsPerCup: 130, reference: "USDA FDC" },
  "red-chili-powder": { gramsPerCup: 130, reference: "USDA FDC" },
  "red-pepper-flake": { gramsPerCup: 86, reference: "USDA FDC" },
  "ground-ginger": { gramsPerCup: 86, reference: "USDA FDC" },
  "garlic-powder": { gramsPerCup: 149, reference: "USDA FDC" },
  "onion-powder": { gramsPerCup: 115, reference: "USDA FDC" },

  // --- Grains, pasta, legumes & proteins ---
  "white-rice": {
    gramsPerCup: 185,
    gramsPerCupByPrep: { cooked: 158, uncooked: 185 },
    reference: "USDA FDC",
  },
  "brown-rice": {
    gramsPerCup: 185,
    gramsPerCupByPrep: { cooked: 195, uncooked: 185 },
    reference: "USDA FDC",
  },
  "egg-noodles": {
    gramsPerCup: 38,
    gramsPerCupByPrep: { cooked: 160, uncooked: 38, dry: 38, dried: 38 },
    reference: "USDA FDC",
  },
  noodles: {
    gramsPerCup: 55,
    gramsPerCupByPrep: { cooked: 160, uncooked: 55, dry: 55, dried: 55 },
    reference: "USDA FDC",
  },
  pasta: {
    gramsPerCup: 100,
    gramsPerCupByPrep: { cooked: 140, uncooked: 100, dry: 100, dried: 100 },
    reference: "USDA FDC",
  },
  farfalle: {
    gramsPerCup: 75,
    gramsPerCupByPrep: { cooked: 140, uncooked: 75, dry: 75, dried: 75 },
    reference: "USDA FDC",
  },
  penne: {
    gramsPerCup: 95,
    gramsPerCupByPrep: { cooked: 140, uncooked: 95, dry: 95, dried: 95 },
    reference: "USDA FDC",
  },
  rotini: {
    gramsPerCup: 85,
    gramsPerCupByPrep: { cooked: 140, uncooked: 85, dry: 85, dried: 85 },
    reference: "USDA FDC",
  },
  fusilli: {
    gramsPerCup: 85,
    gramsPerCupByPrep: { cooked: 140, uncooked: 85, dry: 85, dried: 85 },
    reference: "USDA FDC",
  },
  rigatoni: {
    gramsPerCup: 85,
    gramsPerCupByPrep: { cooked: 140, uncooked: 85, dry: 85, dried: 85 },
    reference: "USDA FDC",
  },
  macaroni: {
    gramsPerCup: 105,
    gramsPerCupByPrep: { cooked: 140, uncooked: 105, dry: 105, dried: 105 },
    reference: "USDA FDC",
  },
  ditalini: {
    gramsPerCup: 115,
    gramsPerCupByPrep: { cooked: 150, uncooked: 115, dry: 115, dried: 115 },
    reference: "USDA FDC",
  },
  orzo: {
    gramsPerCup: 185,
    gramsPerCupByPrep: { cooked: 165, uncooked: 185, dry: 185, dried: 185 },
    reference: "USDA FDC",
  },
  spaghetti: {
    gramsPerCup: 100,
    gramsPerCupByPrep: { cooked: 140, uncooked: 100, dry: 100, dried: 100 },
    reference: "USDA FDC",
  },
  chickpeas: {
    gramsPerCup: 164,
    gramsPerCupByPrep: { cooked: 164, canned: 164, dried: 200, dry: 200, uncooked: 200 },
    reference: "USDA FDC",
  },
  "black-beans": { gramsPerCup: 172, reference: "USDA FDC" },
  "kidney-beans": { gramsPerCup: 177, reference: "USDA FDC" },
  "pinto-beans": { gramsPerCup: 171, reference: "USDA FDC" },
  lentils: {
    gramsPerCup: 192,
    gramsPerCupByPrep: { cooked: 198, uncooked: 192 },
    reference: "USDA FDC",
  },
  chicken: { gramsPerCup: 140, reference: "USDA FDC" },
  "chicken-breast": { gramsPerEach: 174, gramsPerCup: 140, reference: "USDA FDC" },
  "chicken-thigh": { gramsPerEach: 116, gramsPerCup: 140, reference: "USDA FDC" },
  turkey: { gramsPerCup: 140, reference: "USDA FDC" },
  pork: { gramsPerCup: 140, reference: "USDA FDC" },
  bacon: { gramsPerUnit: { slice: 28, strip: 28 }, reference: "USDA FDC" },
  bread: { gramsPerUnit: { slice: 28 }, reference: "USDA FDC" },
  baguette: { gramsPerUnit: { slice: 28 }, gramsPerEach: 250, reference: "USDA FDC" },

  // --- Mix-ins, nuts & seeds ---
  chocolate: { gramsPerCup: 170, reference: "King Arthur" },
  "sesame-seed": { gramsPerCup: 144, reference: "USDA FDC" },
  "chia-seed": { gramsPerCup: 160, reference: "USDA FDC" },
  "flax-seed": { gramsPerCup: 168, reference: "USDA FDC" },
  walnut: { gramsPerCup: 115, reference: "USDA FDC" },
  pecan: { gramsPerCup: 110, reference: "USDA FDC" },
  almond: { gramsPerCup: 140, reference: "USDA FDC" },
  peanut: { gramsPerCup: 146, reference: "USDA FDC" },
  cashew: { gramsPerCup: 137, reference: "USDA FDC" },
  "pine-nut": { gramsPerCup: 135, reference: "USDA FDC" },
  raisin: { gramsPerCup: 145, reference: "USDA FDC" },
  "dried-cranberry": { gramsPerCup: 120, reference: "USDA FDC" },
  "shredded-coconut": { gramsPerCup: 85, reference: "USDA FDC" },
};

/**
 * Looks up a verified portion/density entry: curated overrides (King Arthur baking
 * cup weights and hand-audited staples) take precedence, falling back to the
 * build-time compiled USDA FoodData Central SR Legacy catalog (~835 foods).
 */
export function lookupPortionWeight(
  groupKey: string,
): PortionWeightEntry | undefined {
  return (
    PORTION_WEIGHTS_BY_GROUP_KEY[groupKey] ??
    lookupUsdaPortionWeight(groupKey)
  );
}
