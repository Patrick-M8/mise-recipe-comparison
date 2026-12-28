import { lookupOpenFoodFactsSynonym } from "./food-catalog";

/**
 * Deterministic Germanic/Dutch culinary compound-noun splitter.
 *
 * Splits closed and hyphenated compounds (e.g. "Zitronensaft" -> "lemon juice",
 * "Rinderbrühe" -> "beef broth", "Erdnussbutter" -> "peanut butter",
 * "Ingwerpulver" -> "ground ginger", "Knoblauchsalz" -> "garlic salt") into
 * candidate English phrases while NEVER dropping identity-defining modifiers
 * (so "Erdnussbutter" never collapses to "butter" and "Mandelmilch" never
 * collapses to "milk").
 */

const STEM_TO_ENGLISH: Readonly<Record<string, string>> = {
  // Citrus & fruits
  zitron: "lemon",
  zitrone: "lemon",
  zitronen: "lemon",
  citroen: "lemon",
  limett: "lime",
  limette: "lime",
  limetten: "lime",
  limoen: "lime",
  orang: "orange",
  orange: "orange",
  orangen: "orange",
  sinaasappel: "orange",
  apfel: "apple",
  äpfel: "apple",
  appel: "apple",
  // Proteins & broths
  hühner: "chicken",
  huhner: "chicken",
  huhn: "chicken",
  hähnchen: "chicken",
  hahnchen: "chicken",
  geflügel: "chicken",
  kip: "chicken",
  kippen: "chicken",
  rinder: "beef",
  rind: "beef",
  rund: "beef",
  runder: "beef",
  schweine: "pork",
  schwein: "pork",
  varken: "pork",
  varkens: "pork",
  lamm: "lamb",
  pute: "turkey",
  puten: "turkey",
  kalb: "veal",
  kalbs: "veal",
  fisch: "fish",
  vis: "fish",
  lachs: "salmon",
  zalm: "salmon",
  gemüse: "vegetable",
  gemuse: "vegetable",
  groente: "vegetable",
  groenten: "vegetable",
  // Nuts, seeds, legumes, grains & milks
  kokos: "coconut",
  kokosnuss: "coconut",
  mandel: "almond",
  mandeln: "almond",
  amandel: "almond",
  hafer: "oat",
  haver: "oat",
  soja: "soy",
  erdnuss: "peanut",
  pinda: "peanut",
  walnuss: "walnut",
  pinien: "pine",
  kürbis: "pumpkin",
  kurbis: "pumpkin",
  pompoen: "pumpkin",
  sonnenblumen: "sunflower",
  zonnebloem: "sunflower",
  sesam: "sesame",
  kichererbsen: "chickpea",
  kichererbse: "chickpea",
  reis: "rice",
  rijst: "rice",
  mais: "corn",
  weizen: "wheat",
  tarwe: "wheat",
  roggen: "rye",
  dinkel: "spelt",
  kartoffel: "potato",
  aardappel: "potato",
  // Aromatics, veggies, spices & condiments
  tomaten: "tomato",
  tomate: "tomato",
  knoblauch: "garlic",
  knoflook: "garlic",
  zwiebel: "onion",
  zwiebeln: "onion",
  ui: "onion",
  ingwer: "ginger",
  gember: "ginger",
  chili: "chili",
  chilli: "chili",
  curry: "curry",
  kakao: "cocoa",
  cacao: "cocoa",
  vanille: "vanilla",
  rohr: "cane",
  ziegen: "goat",
  geiten: "goat",
  schafs: "feta",
  rotwein: "red wine",
  rodewijn: "red wine",
  weißwein: "white wine",
  weisswein: "white wine",
  wittewijn: "white wine",
  balsamico: "balsamic",
  lorbeer: "bay",
  laurier: "bay",
  basilikum: "basil",
  koriander: "cilantro",
  minz: "mint",
  minze: "mint",
  sellerie: "celery",
  austern: "oyster",
  oester: "oyster",
  avocado: "avocado",
  oliven: "olive",
  olijf: "olive",
  butter: "butter",
  back: "baking",
  raps: "rapeseed",
  pflanzen: "vegetable",
};

type CompoundSuffixRule = {
  suffixes: readonly string[];
  buildCandidates: (stemEnglish: string) => string[];
};

const COMPOUND_SUFFIX_RULES: readonly CompoundSuffixRule[] = [
  { suffixes: ["saft", "sap"], buildCandidates: (s) => [`${s} juice`] },
  { suffixes: ["öl", "ol", "olie"], buildCandidates: (s) => [`${s} oil`] },
  {
    suffixes: ["brühe", "bruhe", "fond", "bouillon"],
    buildCandidates: (s) => [`${s} broth`, `${s} stock`],
  },
  {
    suffixes: ["milch", "melk"],
    buildCandidates: (s) => [`${s} milk`, `${s}milk`],
  },
  {
    suffixes: ["mehl", "meel"],
    buildCandidates: (s) => [`${s} flour`, `${s}meal`],
  },
  {
    suffixes: ["essig", "azijn"],
    buildCandidates: (s) => [`${s} vinegar`, `${s} cider vinegar`],
  },
  { suffixes: ["paste", "mark"], buildCandidates: (s) => [`${s} paste`] },
  {
    suffixes: ["pulver", "poeder"],
    buildCandidates: (s) => [`${s} powder`, `ground ${s}`],
  },
  {
    suffixes: ["hackfleisch", "gehacktes", "gehakt"],
    buildCandidates: (s) => [`ground ${s}`],
  },
  { suffixes: ["schale", "abrieb"], buildCandidates: (s) => [`${s} zest`] },
  { suffixes: ["zehen", "zehe"], buildCandidates: (s) => [s] },
  { suffixes: ["zucker", "suiker"], buildCandidates: (s) => [`${s} sugar`] },
  { suffixes: ["butter", "boter"], buildCandidates: (s) => [`${s} butter`] },
  { suffixes: ["käse", "kase", "kaas"], buildCandidates: (s) => [`${s} cheese`] },
  { suffixes: ["salz", "zout"], buildCandidates: (s) => [`${s} salt`] },
  {
    suffixes: ["flocken", "vlokken"],
    buildCandidates: (s) => [`${s} flakes`, `rolled ${s}`, `red pepper flakes`].filter((c) => c !== "red pepper flakes" || s === "chili"),
  },
  {
    suffixes: ["kerne", "samen", "saat", "zaad", "pitten"],
    buildCandidates: (s) => [`${s} seeds`, `${s} nuts`],
  },
  {
    suffixes: ["blätter", "blatter", "blatt", "blaadjes"],
    buildCandidates: (s) => [`${s} leaf`, `${s} leaves`, s],
  },
  {
    suffixes: ["brustfilets", "brustfilet", "brust", "borst"],
    buildCandidates: (s) => [`${s} breast`],
  },
  {
    suffixes: ["schenkel", "keulen", "keule", "dij"],
    buildCandidates: (s) => [`${s} thigh`],
  },
  { suffixes: ["filets", "filet"], buildCandidates: (s) => [s] },
  { suffixes: ["sauce", "soße", "sosse", "saus"], buildCandidates: (s) => [`${s} sauce`] },
  {
    suffixes: ["sprossen", "kiemen"],
    buildCandidates: (s) => [`${s} sprouts`, "bean sprouts"],
  },
];

function resolveGermanicStem(rawStem: string): string | null {
  const cleaned = rawStem.replace(/-+$/g, "").trim();
  if (cleaned.length < 2) return null;

  const direct = STEM_TO_ENGLISH[cleaned];
  if (direct) return direct;

  // Try stripping common Germanic linking fugenelemente (-en, -n, -es, -s, -e)
  const variants: string[] = [cleaned];
  for (const link of ["en", "es", "n", "s", "e"]) {
    if (cleaned.length > link.length + 2 && cleaned.endsWith(link)) {
      const stripped = cleaned.slice(0, -link.length);
      if (STEM_TO_ENGLISH[stripped]) return STEM_TO_ENGLISH[stripped];
      variants.push(stripped);
    }
  }

  for (const candidate of variants) {
    const offHit = lookupOpenFoodFactsSynonym(candidate);
    if (offHit) {
      return offHit.groupLabel.toLocaleLowerCase("en");
    }
  }

  return null;
}

/**
 * Generates English candidate phrases for a single Germanic/Dutch compound word
 * (e.g. "zitronensaft" -> ["lemon juice"], "erdnussbutter" -> ["peanut butter"]).
 * Returns an empty array if the phrase is multi-word or has no recognized compound structure.
 */
export function expandGermanicCompoundCandidates(phrase: string): string[] {
  const trimmed = phrase.trim().toLocaleLowerCase("en");
  // Only split single compound words (allowing internal hyphens like "Chili-Öl" or "Kürbis-Kerne")
  if (!trimmed || /\s/.test(trimmed) || trimmed.length < 5) return [];

  const compact = trimmed.replace(/-/g, "");
  const out: string[] = [];
  const seen = new Set<string>();

  for (const rule of COMPOUND_SUFFIX_RULES) {
    for (const suffix of rule.suffixes) {
      if (!compact.endsWith(suffix)) continue;
      const stemRaw = compact.slice(0, compact.length - suffix.length);
      if (stemRaw.length < 2) continue;

      const stemEnglish = resolveGermanicStem(stemRaw);
      if (!stemEnglish) continue;

      for (const candidate of rule.buildCandidates(stemEnglish)) {
        const normalized = candidate.replace(/\s+/g, " ").trim();
        if (normalized && !seen.has(normalized)) {
          seen.add(normalized);
          out.push(normalized);
        }
      }
      break;
    }
  }

  return out;
}
