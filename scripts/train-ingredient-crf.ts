/**
 * Reproducible offline trainer for Mise's Linear-Chain CRF ingredient sequence tagger.
 *
 * Uses Averaged Structured Perceptron with exact Viterbi decoding over the shared
 * feature extractor in src/domain/ingredient-crf-features.ts (zero training-serving skew).
 *
 * Outputs a compact, inspectable weight table to src/data/ingredient-crf-weights.json.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import {
  CRF_LABELS,
  CRF_NUM_LABELS,
  extractCrfFeatures,
  type CrfLabel,
} from "../src/domain/ingredient-crf-features";
import { tokenizeIngredientLine } from "../src/domain/ingredient-tokenizer";

const LABEL_TO_IDX: Record<CrfLabel, number> = {
  QTY: 0,
  UNIT: 1,
  NAME: 2,
  PREP: 3,
  COMMENT: 4,
  SIZE: 5,
  SEP: 6,
};

type LabeledExample = {
  text: string;
  labels: CrfLabel[];
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildLabeled(segments: [string, CrfLabel][]): LabeledExample {
  const textParts: string[] = [];
  const labels: CrfLabel[] = [];
  for (const [segText] of segments) {
    if (!segText) continue;
    const prev = textParts[textParts.length - 1] ?? "";
    const needsSpace =
      textParts.length > 0 &&
      !/^[,;:)\/]$/.test(segText) &&
      prev !== "(" &&
      prev !== "/";
    textParts.push(needsSpace ? ` ${segText}` : segText);
  }
  const fullText = textParts.join("");
  // Tokenize each segment individually to align labels cleanly with fullText tokens.
  for (const [segText, segLabel] of segments) {
    if (!segText) continue;
    const segTokens = tokenizeIngredientLine(segText);
    for (const tok of segTokens) {
      if (tok.text === "(" || tok.text === ")" || tok.text === "," || tok.text === ":" || tok.text === ";") {
        labels.push("SEP");
      } else {
        labels.push(segLabel);
      }
    }
  }
  const fullTokens = tokenizeIngredientLine(fullText);
  if (fullTokens.length !== labels.length) {
    throw new Error(
      `Token alignment mismatch for "${fullText}": full=${fullTokens.length} vs labels=${labels.length}`,
    );
  }
  return { text: fullText, labels };
}

function generateCorpus(): LabeledExample[] {
  const rand = mulberry32(20261227);
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];

  const QTYS = [
    "1", "2", "3", "4", "1/2", "1/4", "3/4", "1/3", "2/3", "1 1/2", "2 1/4",
    "1-1/2", "½", "¼", "¾", "1½", "2-3", "1 to 2", "1.5", "225", "250", "400",
    "500", "750", "1,5", "0,5", "2,5", "100", "150", "120", "14", "28", "12",
  ];
  const UNITS_EN = [
    "cup", "cups", "tbsp", "Tbsp", "tablespoons", "tsp", "teaspoons",
    "g", "grams", "kg", "oz", "ounces", "lb", "lbs", "pounds",
    "ml", "l", "cl", "dl", "cloves", "stalks", "slices", "sticks", "pinch", "handful", "bunch",
  ];
  const UNITS_ALT = ["g", "ml", "oz", "lb", "Tbsp", "cups", "tsp"];
  const FOODS_EN = [
    "all-purpose flour", "bread flour", "unsalted butter", "salted butter",
    "granulated sugar", "light brown sugar", "dark brown sugar", "olive oil",
    "extra-virgin olive oil", "sesame oil", "vegetable oil", "whole milk",
    "heavy cream", "plain yogurt", "chicken broth", "beef stock", "soy sauce",
    "fish sauce", "oyster sauce", "mirin", "sake", "dry white wine",
    "yellow onion", "red onion", "garlic", "fresh ginger", "carrots", "celery",
    "broccoli florets", "spinach", "cremini mushrooms", "cherry tomatoes",
    "crushed tomatoes", "tomato paste", "chicken thighs", "chicken breasts",
    "flank steak", "ground beef", "salmon fillets", "shrimp", "firm tofu",
    "chickpeas", "black beans", "parmesan cheese", "gruyère cheese",
    "feta cheese", "walnuts", "pecans", "semisweet chocolate chips",
    "ground cumin", "garam masala", "paprika", "kosher salt", "black pepper",
    "fresh basil leaves", "fresh cilantro", "fresh parsley", "eggs", "egg yolks",
    "quinoa", "jasmine rice", "spaghetti", "pasta", "baguette", "tahini",
  ];
  const SIZES = ["small", "medium", "large", "extra-large"];
  const PREPS_EN = [
    "finely chopped", "roughly chopped", "minced", "diced", "thinly sliced",
    "grated", "shredded", "softened", "melted", "melted and cooled",
    "sifted", "packed", "crushed", "peeled and diced", "drained and rinsed",
    "trimmed and halved", "cut into bite-sized pieces", "cut into chunks",
    "beaten", "at room temperature", "divided", "toasted", "crumbled",
  ];
  const COMMENTS_EN = [
    "optional", "to taste", "for serving", "to serve", "for garnish",
    "for frying", "plus more to taste", "plus extra for serving", "as needed",
  ];

  const FOODS_FR = [
    "farine de blé", "beurre doux", "huile d'olive", "sucre en poudre",
    "lait entier", "crème liquide", "oignons", "ail", "carottes",
    "courgettes", "aubergines", "tomates", "vin blanc", "persil", "sel",
  ];
  const UNITS_FR = ["g", "kg", "ml", "cl", "dl", "c. à s.", "c. à c.", "gousses", "tranches", "pincée"];
  const PREPS_FR = ["hachées", "émincés", "coupées", "râpé", "fondu"];

  const FOODS_DE = [
    "Mehl", "Butter", "Olivenöl", "Zucker", "Milch", "Sahne",
    "Zwiebeln", "Knoblauch", "Karotten", "Kartoffeln", "Salz", "Wasser",
  ];
  const UNITS_DE = ["g", "kg", "ml", "l", "EL", "TL", "Zehen", "Scheiben", "Prise", "Bund"];
  const PREPS_DE = ["gewürfelt", "gehackt", "fein gehackt", "geschnitten", "gerieben"];

  const FOODS_ES = [
    "harina", "mantequilla", "aceite de oliva", "azúcar", "leche",
    "cebolla", "ajo", "zanahorias", "tomates", "agua", "perejil",
  ];
  const UNITS_ES = ["g", "kg", "ml", "cda", "cdas", "cdta", "tazas", "dientes", "pizca"];
  const PREPS_ES = ["picada", "cortado", "rallado"];

  const FOODS_JA = [
    "醤油", "みりん", "酒", "砂糖", "塩", "水", "ごま油",
    "にんにく", "玉ねぎ", "生姜", "鶏もも肉", "薄力粉", "牛乳", "バター",
  ];
  const UNITS_JA_PREFIX = ["大さじ", "小さじ"];
  const UNITS_JA_SUFFIX = ["g", "ml", "カップ", "個", "片"];

  const examples: LabeledExample[] = [];

  // Family 1: Standard US/UK/AU leading qty + unit + food (+ prep / comment) — 700 examples
  for (let i = 0; i < 700; i += 1) {
    const qty = pick(QTYS);
    const unit = pick(UNITS_EN);
    const food = pick(FOODS_EN);
    const segs: [string, CrfLabel][] = [
      [qty, "QTY"],
      [unit, "UNIT"],
    ];
    if (rand() < 0.15) segs.push(["of", "SEP"]);
    if (rand() < 0.15) segs.push([pick(SIZES), "SIZE"]);
    segs.push([food, "NAME"]);
    const style = rand();
    if (style < 0.45) {
      segs.push([",", "SEP"], [pick(PREPS_EN), "PREP"]);
    } else if (style < 0.65) {
      segs.push(["(", "SEP"], [pick(PREPS_EN), "PREP"], [")", "SEP"]);
    } else if (style < 0.8) {
      segs.push([",", "SEP"], [pick(COMMENTS_EN), "COMMENT"]);
    } else if (style < 0.9) {
      segs.push(["(", "SEP"], [pick(COMMENTS_EN), "COMMENT"], [")", "SEP"]);
    }
    examples.push(buildLabeled(segs));
  }

  // Family 2: Count-only produce/eggs (no unit: "2 large yellow onions, diced") — 260 examples
  for (let i = 0; i < 260; i += 1) {
    const qty = pick(["1", "2", "3", "4", "6", "1-2", "2 to 3"]);
    const food = pick([
      "eggs", "yellow onion", "red onion", "carrots", "garlic cloves",
      "celery stalks", "red bell pepper", "zucchini", "bananas", "apples",
      "lemons", "limes", "bay leaves", "cloves", "scallions",
    ]);
    const segs: [string, CrfLabel][] = [[qty, "QTY"]];
    if (rand() < 0.6) segs.push([pick(SIZES), "SIZE"]);
    segs.push([food, "NAME"]);
    if (rand() < 0.5) segs.push([",", "SEP"], [pick(PREPS_EN), "PREP"]);
    else if (rand() < 0.75) segs.push([pick(PREPS_EN), "PREP"]);
    else if (rand() < 0.9) segs.push(["(", "SEP"], [pick(COMMENTS_EN), "COMMENT"], [")", "SEP"]);
    examples.push(buildLabeled(segs));
  }

  // Family 3: Dual-measurement parenthetical & slash alternates — 320 examples
  for (let i = 0; i < 320; i += 1) {
    const q1 = pick(QTYS);
    const u1 = pick(["cup", "cups", "lb", "lbs", "tbsp", "oz"]);
    const q2 = pick(["113", "150", "240", "250", "450", "500", "750", "30"]);
    const u2 = pick(UNITS_ALT);
    const food = pick(FOODS_EN);
    const segs: [string, CrfLabel][] =
      rand() < 0.65
        ? [
            [q1, "QTY"],
            [u1, "UNIT"],
            ["(", "SEP"],
            [q2, "QTY"],
            [u2, "UNIT"],
            [")", "SEP"],
            [food, "NAME"],
          ]
        : [
            [q1, "QTY"],
            [u1, "UNIT"],
            ["/", "SEP"],
            [q2, "QTY"],
            [u2, "UNIT"],
            [food, "NAME"],
          ];
    if (rand() < 0.5) segs.push([",", "SEP"], [pick(PREPS_EN), "PREP"]);
    examples.push(buildLabeled(segs));
  }

  // Family 4: REVERSED ORDER (Ingredient-first with colon, dash, comma, or space!) — 950 examples
  // Covers cookbook style, European lists, pasted notes, Japanese style!
  for (let i = 0; i < 950; i += 1) {
    const food = pick(FOODS_EN);
    const q1 = pick(QTYS);
    const u1 = pick(UNITS_EN);
    const q2 = pick(["250", "450", "750", "115", "120", "2"]);
    const u2 = pick(["g", "ml", "cups", "oz"]);
    const pattern = rand();
    const segs: [string, CrfLabel][] = [];

    if (pattern < 0.25) {
      // "Chicken thighs: 750 g, cut into chunks"
      segs.push([food, "NAME"], [":", "SEP"], [q1, "QTY"], [u1, "UNIT"]);
      if (rand() < 0.4) segs.push(["(", "SEP"], [q2, "QTY"], [u2, "UNIT"], [")", "SEP"]);
      if (rand() < 0.5) segs.push([",", "SEP"], [pick(PREPS_EN), "PREP"]);
      else if (rand() < 0.7) segs.push(["(", "SEP"], [pick(COMMENTS_EN), "COMMENT"], [")", "SEP"]);
    } else if (pattern < 0.45) {
      // "All-purpose flour, sifted - 250 g (2 cups)"
      segs.push([food, "NAME"]);
      if (rand() < 0.6) segs.push([",", "SEP"], [pick(PREPS_EN), "PREP"]);
      segs.push([pick(["-", "—", "–"]), "SEP"], [q1, "QTY"], [u1, "UNIT"]);
      if (rand() < 0.4) segs.push(["(", "SEP"], [q2, "QTY"], [u2, "UNIT"], [")", "SEP"]);
      else if (rand() < 0.65) segs.push(["/", "SEP"], [q2, "QTY"], [u2, "UNIT"]);
      if (rand() < 0.35) segs.push(["(", "SEP"], [pick(COMMENTS_EN), "COMMENT"], [")", "SEP"]);
    } else if (pattern < 0.65) {
      // "Garlic, 3 cloves, minced" or "Onion, 1 large, finely diced"
      segs.push([food, "NAME"], [",", "SEP"], [q1, "QTY"]);
      if (rand() < 0.75) segs.push([u1, "UNIT"]);
      else segs.push([pick(SIZES), "SIZE"]);
      if (rand() < 0.65) segs.push([",", "SEP"], [pick(PREPS_EN), "PREP"]);
    } else if (pattern < 0.85) {
      // "Soy sauce 2 Tbsp" or "Flour 200 g, sifted" or "Butter (softened) — 115 g"
      segs.push([food, "NAME"]);
      if (rand() < 0.35) {
        segs.push(["(", "SEP"], [pick(PREPS_EN), "PREP"], [")", "SEP"]);
      }
      if (rand() < 0.35) segs.push(["—", "SEP"]);
      segs.push([q1, "QTY"], [u1, "UNIT"]);
      if (rand() < 0.4) segs.push([",", "SEP"], [pick(PREPS_EN), "PREP"]);
      else if (rand() < 0.6) segs.push(["(", "SEP"], [pick(COMMENTS_EN), "COMMENT"], [")", "SEP"]);
    } else {
      // "Eggs: 2 large, beaten" (count-only after colon)
      const countFood = pick(["eggs", "yellow onions", "carrots", "lemons", "bananas"]);
      segs.push([countFood, "NAME"], [":", "SEP"], [pick(["1", "2", "3", "4"]), "QTY"]);
      if (rand() < 0.7) segs.push([pick(SIZES), "SIZE"]);
      if (rand() < 0.5) segs.push([",", "SEP"], [pick(PREPS_EN), "PREP"]);
    }
    examples.push(buildLabeled(segs));
  }

  // Family 5: French / German / Spanish / Italian standard & reversed — 520 examples
  for (let i = 0; i < 180; i += 1) {
    const q = pick(QTYS);
    const u = pick(UNITS_FR);
    const f = pick(FOODS_FR);
    const reversed = rand() < 0.35;
    const segs: [string, CrfLabel][] = reversed
      ? [[f, "NAME"], [":", "SEP"], [q, "QTY"], [u, "UNIT"]]
      : [
          [q, "QTY"],
          [u, "UNIT"],
          ...(rand() < 0.6 ? [["de", "SEP"] as [string, CrfLabel]] : []),
          [f, "NAME"],
        ];
    if (rand() < 0.4) segs.push([",", "SEP"], [pick(PREPS_FR), "PREP"]);
    examples.push(buildLabeled(segs));
  }
  for (let i = 0; i < 180; i += 1) {
    const q = pick(QTYS);
    const u = pick(UNITS_DE);
    const f = pick(FOODS_DE);
    const reversed = rand() < 0.35;
    const segs: [string, CrfLabel][] = reversed
      ? [[f, "NAME"], [pick([":", ","]), "SEP"], [q, "QTY"], [u, "UNIT"]]
      : [[q, "QTY"], [u, "UNIT"], [f, "NAME"]];
    if (rand() < 0.4) segs.push([",", "SEP"], [pick(PREPS_DE), "PREP"]);
    examples.push(buildLabeled(segs));
  }
  for (let i = 0; i < 160; i += 1) {
    const q = pick(QTYS);
    const u = pick(UNITS_ES);
    const f = pick(FOODS_ES);
    const reversed = rand() < 0.35;
    const segs: [string, CrfLabel][] = reversed
      ? [[f, "NAME"], [":", "SEP"], [q, "QTY"], [u, "UNIT"]]
      : [
          [q, "QTY"],
          [u, "UNIT"],
          ...(rand() < 0.5 ? [["de", "SEP"] as [string, CrfLabel]] : []),
          [f, "NAME"],
        ];
    if (rand() < 0.35) segs.push([",", "SEP"], [pick(PREPS_ES), "PREP"]);
    examples.push(buildLabeled(segs));
  }

  // Family 6: Japanese CJK (prefix-unit "大さじ2 醤油", ingredient-first "醤油 大さじ2" / "鶏もも肉 300g",
  // and trailing imprecise measure "塩 少々" / "胡椒 ひとつまみ") — 320 examples
  for (let i = 0; i < 320; i += 1) {
    const f = pick(FOODS_JA);
    const q = pick(["1", "2", "3", "1/2", "1.5", "100", "200", "300"]);
    const style = rand();
    const segs: [string, CrfLabel][] =
      style < 0.3
        ? [[pick(UNITS_JA_PREFIX), "UNIT"], [q, "QTY"], [f, "NAME"]]
        : style < 0.6
          ? [[f, "NAME"], [pick(UNITS_JA_PREFIX), "UNIT"], [q, "QTY"]]
          : style < 0.82
            ? [[f, "NAME"], [q, "QTY"], [pick(UNITS_JA_SUFFIX), "UNIT"]]
            : [[f, "NAME"], [pick(["少々", "ひとつまみ", "適量"]), "UNIT"]];
    examples.push(buildLabeled(segs));
  }

  // Family 7: Unquantified & imprecise units ("Pinch of salt", "Salt to taste", "Fresh basil") — 160 examples
  for (let i = 0; i < 160; i += 1) {
    const f = pick(FOODS_EN);
    const style = rand();
    if (style < 0.4) {
      examples.push(
        buildLabeled([
          [pick(["Pinch", "Handful", "Sprinkle"]), "UNIT"],
          ["of", "SEP"],
          [f, "NAME"],
        ]),
      );
    } else if (style < 0.75) {
      examples.push(
        buildLabeled([
          [f, "NAME"],
          [",", "SEP"],
          [pick(COMMENTS_EN), "COMMENT"],
        ]),
      );
    } else {
      examples.push(buildLabeled([[f, "NAME"]]));
    }
  }

  // Family 8: Real-world messy blog templates (double parens, inline glosses,
  // mid-line dual weights after size, syntactic count units) — 300 examples
  const GLOSS_PAIRS: [string, string][] = [
    ["la-yu", "Japanese chili oil"],
    ["Japanese sesame paste", "neri goma"],
    ["doubanjiang", "spicy chili bean paste"],
    ["nam pla", "fish sauce"],
    ["tomato passata", "aka tomato puree"],
    ["gochujang", "Korean chili paste"],
    ["besan", "chickpea flour"],
    ["ghee", "clarified butter"],
  ];
  for (let i = 0; i < 300; i += 1) {
    const style = rand();
    if (style < 0.35) {
      // Inline bilingual glosses: "1 Tbsp la-yu (Japanese chili oil)"
      const [food, gloss] = pick(GLOSS_PAIRS);
      const segs: [string, CrfLabel][] = [
        [pick(["1", "2", "1/2"]), "QTY"],
        [pick(["Tbsp", "tbsp", "tsp", "cup"]), "UNIT"],
        [food, "NAME"],
        ["(", "SEP"],
        [gloss, "COMMENT"],
        [")", "SEP"],
      ];
      examples.push(buildLabeled(segs));
    } else if (style < 0.65) {
      // Mid-line parenthetical weight after size: "3 large (500 g) potatoes, peeled and diced"
      const segs: [string, CrfLabel][] = [
        [pick(["2", "3", "4"]), "QTY"],
        [pick(SIZES), "SIZE"],
        ["(", "SEP"],
        [pick(["250", "450", "500"]), "QTY"],
        [pick(["g", "oz"]), "UNIT"],
        [")", "SEP"],
        [pick(["yellow onion", "carrots", "eggs", "chicken thighs", "cherry tomatoes"]), "NAME"],
      ];
      if (rand() < 0.6) segs.push([",", "SEP"], [pick(PREPS_EN), "PREP"]);
      examples.push(buildLabeled(segs));
    } else {
      // Reversed order with syntactic count units & parenthetical "(for serving)" comment
      const isCountServing = rand() < 0.45;
      const segs: [string, CrfLabel][] = isCountServing
        ? [
            [pick(["Eggs", "Scallions", "Cilantro", "Lime"]), "NAME"],
            [":", "SEP"],
            [pick(["1", "2", "3"]), "QTY"],
            [pick(SIZES), "SIZE"],
            [",", "SEP"],
            [pick(["soft-boiled", "chopped", "sliced", "beaten"]), "PREP"],
            ["(", "SEP"],
            [pick(["for serving", "for garnish", "optional"]), "COMMENT"],
            [")", "SEP"],
          ]
        : [
            [pick(["ramen noodles", "fresh ginger", "broccoli", "olive oil", "soy sauce"]), "NAME"],
            [pick([":", "—"]), "SEP"],
            [pick(["1", "2", "3"]), "QTY"],
            [pick(["servings", "knob", "crown", "splash", "drizzle", "spears", "ears"]), "UNIT"],
          ];
      if (!isCountServing && rand() < 0.4) segs.push([",", "SEP"], [pick(PREPS_EN), "PREP"]);
      examples.push(buildLabeled(segs));
    }
  }

  return examples;
}

function viterbi(
  featSeq: readonly (readonly string[])[],
  emissions: Map<string, Float64Array>,
  transitions: Float64Array[],
  bos: Float64Array,
  eos: Float64Array,
): number[] {
  const n = featSeq.length;
  if (n === 0) return [];

  const dp: Float64Array[] = Array.from({ length: n }, () => new Float64Array(CRF_NUM_LABELS));
  const back: Int32Array[] = Array.from({ length: n }, () => new Int32Array(CRF_NUM_LABELS));

  for (let y = 0; y < CRF_NUM_LABELS; y += 1) {
    let score = bos[y];
    for (const f of featSeq[0]) {
      const w = emissions.get(f);
      if (w) score += w[y];
    }
    dp[0][y] = score;
  }

  for (let t = 1; t < n; t += 1) {
    const emit = new Float64Array(CRF_NUM_LABELS);
    for (const f of featSeq[t]) {
      const w = emissions.get(f);
      if (w) {
        for (let y = 0; y < CRF_NUM_LABELS; y += 1) emit[y] += w[y];
      }
    }
    for (let y = 0; y < CRF_NUM_LABELS; y += 1) {
      let bestScore = -Infinity;
      let bestPrev = 0;
      for (let py = 0; py < CRF_NUM_LABELS; py += 1) {
        const cand = dp[t - 1][py] + transitions[py][y] + emit[y];
        if (cand > bestScore) {
          bestScore = cand;
          bestPrev = py;
        }
      }
      dp[t][y] = bestScore;
      back[t][y] = bestPrev;
    }
  }

  let bestLast = 0;
  let bestTotal = -Infinity;
  for (let y = 0; y < CRF_NUM_LABELS; y += 1) {
    const total = dp[n - 1][y] + eos[y];
    if (total > bestTotal) {
      bestTotal = total;
      bestLast = y;
    }
  }

  const pathOut = new Array<number>(n);
  pathOut[n - 1] = bestLast;
  for (let t = n - 2; t >= 0; t -= 1) {
    pathOut[t] = back[t + 1][pathOut[t + 1]];
  }
  return pathOut;
}

function main() {
  const corpus = generateCorpus();
  const rand = mulberry32(42);
  // Deterministic shuffle
  for (let i = corpus.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [corpus[i], corpus[j]] = [corpus[j], corpus[i]];
  }

  const splitIdx = Math.floor(corpus.length * 0.85);
  const trainSet = corpus.slice(0, splitIdx);
  const valSet = corpus.slice(splitIdx);

  const precompute = (set: LabeledExample[]) =>
    set.map((ex) => {
      const tokens = tokenizeIngredientLine(ex.text);
      return {
        text: ex.text,
        feats: tokens.map((_, idx) => extractCrfFeatures(tokens, idx)),
        gold: ex.labels.map((l) => LABEL_TO_IDX[l]),
      };
    });

  const trainData = precompute(trainSet);
  const valData = precompute(valSet);

  const emissions = new Map<string, Float64Array>();
  const emissionsAcc = new Map<string, Float64Array>();
  const transitions = Array.from({ length: CRF_NUM_LABELS }, () => new Float64Array(CRF_NUM_LABELS));
  const transitionsAcc = Array.from({ length: CRF_NUM_LABELS }, () => new Float64Array(CRF_NUM_LABELS));
  const bos = new Float64Array(CRF_NUM_LABELS);
  const bosAcc = new Float64Array(CRF_NUM_LABELS);
  const eos = new Float64Array(CRF_NUM_LABELS);
  const eosAcc = new Float64Array(CRF_NUM_LABELS);

  const getOrInit = (map: Map<string, Float64Array>, key: string) => {
    let arr = map.get(key);
    if (!arr) {
      arr = new Float64Array(CRF_NUM_LABELS);
      map.set(key, arr);
    }
    return arr;
  };

  const EPOCHS = 14;
  let step = 0;
  const totalSteps = EPOCHS * trainData.length;

  for (let epoch = 0; epoch < EPOCHS; epoch += 1) {
    for (let i = trainData.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      [trainData[i], trainData[j]] = [trainData[j], trainData[i]];
    }

    for (const item of trainData) {
      step += 1;
      const weight = totalSteps - step + 1;
      const pred = viterbi(item.feats, emissions, transitions, bos, eos);

      let differs = false;
      for (let t = 0; t < pred.length; t += 1) {
        if (pred[t] !== item.gold[t]) {
          differs = true;
          break;
        }
      }
      if (!differs) continue;

      const n = item.gold.length;
      if (n === 0) continue;

      // Update BOS & EOS transitions
      if (item.gold[0] !== pred[0]) {
        bos[item.gold[0]] += 1;
        bos[pred[0]] -= 1;
        bosAcc[item.gold[0]] += weight;
        bosAcc[pred[0]] -= weight;
      }
      if (item.gold[n - 1] !== pred[n - 1]) {
        eos[item.gold[n - 1]] += 1;
        eos[pred[n - 1]] -= 1;
        eosAcc[item.gold[n - 1]] += weight;
        eosAcc[pred[n - 1]] -= weight;
      }

      for (let t = 0; t < n; t += 1) {
        const g = item.gold[t];
        const p = pred[t];
        if (g !== p) {
          for (const f of item.feats[t]) {
            const w = getOrInit(emissions, f);
            const acc = getOrInit(emissionsAcc, f);
            w[g] += 1;
            w[p] -= 1;
            acc[g] += weight;
            acc[p] -= weight;
          }
        }
        if (t > 0) {
          const gp = item.gold[t - 1];
          const pp = pred[t - 1];
          if (gp !== pp || g !== p) {
            transitions[gp][g] += 1;
            transitions[pp][p] -= 1;
            transitionsAcc[gp][g] += weight;
            transitionsAcc[pp][p] -= weight;
          }
        }
      }
    }
  }

  // Compute averaged weights
  const avgEmissions = new Map<string, Float64Array>();
  for (const [feat, acc] of emissionsAcc.entries()) {
    const arr = new Float64Array(CRF_NUM_LABELS);
    let maxAbs = 0;
    for (let y = 0; y < CRF_NUM_LABELS; y += 1) {
      arr[y] = Math.round((acc[y] / totalSteps) * 1000) / 1000;
      if (Math.abs(arr[y]) > maxAbs) maxAbs = Math.abs(arr[y]);
    }
    if (maxAbs >= 0.04) avgEmissions.set(feat, arr);
  }
  const avgTransitions = transitionsAcc.map((row) =>
    Float64Array.from(row, (v) => Math.round((v / totalSteps) * 1000) / 1000),
  );
  const avgBos = Float64Array.from(bosAcc, (v) => Math.round((v / totalSteps) * 1000) / 1000);
  const avgEos = Float64Array.from(eosAcc, (v) => Math.round((v / totalSteps) * 1000) / 1000);

  // Evaluate on held-out validation set
  let totalTokens = 0;
  let correctTokens = 0;
  let exactSentences = 0;
  for (const item of valData) {
    const pred = viterbi(item.feats, avgEmissions, avgTransitions, avgBos, avgEos);
    let allRight = true;
    for (let t = 0; t < pred.length; t += 1) {
      totalTokens += 1;
      if (pred[t] === item.gold[t]) correctTokens += 1;
      else allRight = false;
    }
    if (allRight) exactSentences += 1;
  }

  console.log(
    `CRF trained on ${trainData.length} examples | Held-out (${valData.length}): token acc=${(
      (correctTokens / totalTokens) *
      100
    ).toFixed(2)}% | exact sentence acc=${((exactSentences / valData.length) * 100).toFixed(2)}% | features=${avgEmissions.size}`,
  );

  // Serialize compact JSON weights
  const serializedEmissions: Record<string, number[]> = {};
  for (const key of [...avgEmissions.keys()].sort()) {
    serializedEmissions[key] = Array.from(avgEmissions.get(key)!);
  }
  const modelJson = {
    labels: CRF_LABELS,
    bos: Array.from(avgBos),
    eos: Array.from(avgEos),
    transitions: avgTransitions.map((row) => Array.from(row)),
    emissions: serializedEmissions,
  };

  const outPath = path.resolve("src/data/ingredient-crf-weights.json");
  fs.writeFileSync(outPath, JSON.stringify(modelJson), "utf8");
  console.log(
    `Wrote ${outPath} (${(fs.statSync(outPath).size / 1024).toFixed(1)} KB)`,
  );
}

main();
