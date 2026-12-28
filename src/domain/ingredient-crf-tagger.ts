import crfWeightsRaw from "../data/ingredient-crf-weights.json";
import {
  CRF_LABELS,
  CRF_NUM_LABELS,
  extractCrfFeatures,
  type CrfLabel,
} from "./ingredient-crf-features";
import type {
  IngredientMeasurement,
  ParseConfidence,
  ParsedIngredientLine,
} from "./ingredient-line-parser";
import {
  tokenizeIngredientLine,
  type CulinaryToken,
} from "./ingredient-tokenizer";

type CrfModelWeights = {
  labels: readonly CrfLabel[];
  bos: readonly number[];
  eos: readonly number[];
  transitions: readonly (readonly number[])[];
  emissions: Readonly<Record<string, readonly number[]>>;
};

const MODEL = crfWeightsRaw as unknown as CrfModelWeights;

export type CrfTaggedToken = {
  token: CulinaryToken;
  label: CrfLabel;
};

export type CrfTagResult = {
  tokens: CrfTaggedToken[];
  score: number;
  /** Minimum Viterbi max-marginal gap across all token positions. */
  minTokenMargin: number;
};

const PHYSICAL_SIZE_WORDS = new Set([
  "small",
  "medium",
  "large",
  "extra-large",
  "jumbo",
  "mini",
  "baby",
  "petite",
  "big",
]);

const LEADING_PARTITIVE = /^(?:of\s+|de\s+la\s+|de\s+l'|des\s+|du\s+|de\s+|di\s+|d')/i;
const AMBIGUOUS_NAME_PHRASE = /\b(?:or|and\/or|plus|divided)\b|(?:^|\s)\+(?:\s|$)/i;
const POST_COMMA_MODIFIER_ONLY =
  /^(?:(?:boneless|skinless|bone-in|skin-on|low-sodium|reduced-sodium|unsalted|salted|fresh|frozen|thawed|raw|organic|peeled|deveined|trimmed|seeded|deseeded|pitted|cored|halved|quartered|optional|creamy|smooth|crunchy|chunky|silken|firm|extra-firm|soft|full-fat|low-fat|reduced-fat|nonfat|non-fat|skim|whole-milk|unsweetened|sweetened|unflavored|plain|refined|unrefined|extra-virgin|virgin|cold-pressed|unbleached|bleached|coarse|fine|flaky|kosher|ripe|overripe|unripe|soft-boiled|hard-boiled|poached|room-temperature|chilled|cold|warm|hot|lukewarm|melted|softened|sifted|packed|divided|toasted|roasted|blanched|smoked|dried|dry|canned|jarred|bottled)(?:\s+(?:and|&)\s+|\s+)?)+$/i;

/**
 * Decodes an ingredient line into culinary role tags using exact Viterbi dynamic
 * programming over the trained Linear-Chain CRF weight table.
 *
 * Also runs backward Viterbi max-marginals in O(N * L^2) to report the tightest
 * decision margin across the sequence for confidence calibration.
 */
export function tagIngredientLineWithCrf(rawLine: string): CrfTagResult {
  const tokens = tokenizeIngredientLine(rawLine);
  const n = tokens.length;
  if (n === 0) {
    return { tokens: [], score: 0, minTokenMargin: 0 };
  }

  const L = CRF_NUM_LABELS;
  const emitScores: Float64Array[] = new Array(n);
  for (let t = 0; t < n; t += 1) {
    const feats = extractCrfFeatures(tokens, t);
    const scores = new Float64Array(L);
    for (const feat of feats) {
      const weights = MODEL.emissions[feat];
      if (!weights) continue;
      for (let y = 0; y < L; y += 1) {
        scores[y] += weights[y];
      }
    }
    emitScores[t] = scores;
  }

  // Forward Viterbi pass
  const fwd: Float64Array[] = Array.from({ length: n }, () => new Float64Array(L));
  const back: Int32Array[] = Array.from({ length: n }, () => new Int32Array(L));

  for (let y = 0; y < L; y += 1) {
    fwd[0][y] = MODEL.bos[y] + emitScores[0][y];
  }

  for (let t = 1; t < n; t += 1) {
    for (let y = 0; y < L; y += 1) {
      let bestScore = -Infinity;
      let bestPrev = 0;
      const emitY = emitScores[t][y];
      for (let py = 0; py < L; py += 1) {
        const cand = fwd[t - 1][py] + MODEL.transitions[py][y] + emitY;
        if (cand > bestScore) {
          bestScore = cand;
          bestPrev = py;
        }
      }
      fwd[t][y] = bestScore;
      back[t][y] = bestPrev;
    }
  }

  let bestLast = 0;
  let bestTotal = -Infinity;
  for (let y = 0; y < L; y += 1) {
    const total = fwd[n - 1][y] + MODEL.eos[y];
    if (total > bestTotal) {
      bestTotal = total;
      bestLast = y;
    }
  }

  const labelIndices = new Array<number>(n);
  labelIndices[n - 1] = bestLast;
  for (let t = n - 2; t >= 0; t -= 1) {
    labelIndices[t] = back[t + 1][labelIndices[t + 1]];
  }

  // Backward Viterbi pass for exact max-marginal token margins
  const bwd: Float64Array[] = Array.from({ length: n }, () => new Float64Array(L));
  for (let y = 0; y < L; y += 1) {
    bwd[n - 1][y] = MODEL.eos[y];
  }
  for (let t = n - 2; t >= 0; t -= 1) {
    for (let y = 0; y < L; y += 1) {
      let bestScore = -Infinity;
      for (let ny = 0; ny < L; ny += 1) {
        const cand =
          MODEL.transitions[y][ny] + emitScores[t + 1][ny] + bwd[t + 1][ny];
        if (cand > bestScore) bestScore = cand;
      }
      bwd[t][y] = bestScore;
    }
  }

  let minTokenMargin = Infinity;
  for (let t = 0; t < n; t += 1) {
    const chosen = labelIndices[t];
    const chosenMax = fwd[t][chosen] + bwd[t][chosen];
    let runnerUp = -Infinity;
    for (let y = 0; y < L; y += 1) {
      if (y === chosen) continue;
      const altMax = fwd[t][y] + bwd[t][y];
      if (altMax > runnerUp) runnerUp = altMax;
    }
    const margin = chosenMax - runnerUp;
    if (margin < minTokenMargin) minTokenMargin = margin;
  }

  return {
    tokens: tokens.map((token, idx) => ({
      token,
      label: CRF_LABELS[labelIndices[idx]],
    })),
    score: bestTotal,
    minTokenMargin: Number.isFinite(minTokenMargin) ? minTokenMargin : 0,
  };
}

type TaggedSpan = {
  label: CrfLabel;
  text: string;
  start: number;
  end: number;
  parenDepth: number;
  afterComma: boolean;
};

function buildTaggedSpans(
  source: string,
  tagged: readonly CrfTaggedToken[],
): TaggedSpan[] {
  const spans: TaggedSpan[] = [];
  for (const item of tagged) {
    const prev = spans[spans.length - 1];
    // Keep SEP tokens distinct so parentheses/slashes/colons always act as span boundaries.
    if (
      prev &&
      prev.label === item.label &&
      item.label !== "SEP" &&
      prev.parenDepth === item.token.parenDepth
    ) {
      prev.end = item.token.end;
      prev.text = source.slice(prev.start, prev.end).trim();
    } else {
      spans.push({
        label: item.label,
        text: source.slice(item.token.start, item.token.end).trim(),
        start: item.token.start,
        end: item.token.end,
        parenDepth: item.token.parenDepth,
        afterComma: item.token.afterComma,
      });
    }
  }
  return spans;
}

/**
 * Converts a Linear-Chain CRF sequence decode into Mise's `ParsedIngredientLine`
 * structure. Handles standard US/UK/EU order, reversed-order ("Ingredient: qty unit"),
 * multi-measurement parentheticals, and CJK prefix-unit order ("大さじ2 醤油").
 */
export function parseIngredientLineWithCrf(rawLine: string): ParsedIngredientLine {
  const source = rawLine.replace(/[\u00a0\u2009\u202f]/g, " ").trim();
  const tagged = tagIngredientLineWithCrf(source);
  const spans = buildTaggedSpans(source, tagged.tokens);

  const measurements: (IngredientMeasurement & { inParen: boolean })[] = [];
  const sizeParts: string[] = [];
  const nameParts: string[] = [];
  const prepParts: string[] = [];

  for (let i = 0; i < spans.length; i += 1) {
    const span = spans[i];
    if (span.label === "SEP") continue;

    if (span.label === "QTY") {
      const next = spans[i + 1];
      if (
        next &&
        next.label === "UNIT" &&
        next.parenDepth === span.parenDepth
      ) {
        measurements.push({
          quantityText: span.text,
          unit: next.text,
          inParen: span.parenDepth > 0,
        });
        i += 1;
      } else {
        measurements.push({
          quantityText: span.text,
          unit: "",
          inParen: span.parenDepth > 0,
        });
      }
      continue;
    }

    if (span.label === "UNIT") {
      const next = spans[i + 1];
      if (
        next &&
        next.label === "QTY" &&
        next.parenDepth === span.parenDepth
      ) {
        // CJK prefix-unit order (e.g. "大さじ2 醤油" or "醤油 大さじ2")
        measurements.push({
          quantityText: next.text,
          unit: span.text,
          inParen: span.parenDepth > 0,
        });
        i += 1;
      } else if (span.parenDepth > 0) {
        // A lone UNIT inside parentheses without a number (e.g. "(for serving)") is
        // commentary/prep rather than a bogus empty-quantity alternate measurement.
        const prev = spans[i - 1];
        if (
          prev &&
          (prev.label === "COMMENT" || prev.label === "PREP") &&
          prev.parenDepth === span.parenDepth &&
          prepParts.length > 0
        ) {
          prepParts[prepParts.length - 1] = `${prepParts[prepParts.length - 1]} ${span.text}`;
        } else {
          prepParts.push(span.text);
        }
      } else {
        measurements.push({
          quantityText: "",
          unit: span.text,
          inParen: false,
        });
      }
      continue;
    }

    if (span.label === "SIZE") {
      const lower = span.text.toLocaleLowerCase("en");
      if (PHYSICAL_SIZE_WORDS.has(lower)) {
        sizeParts.push(span.text);
      }
      continue;
    }

    if (span.label === "NAME") {
      if (span.parenDepth > 0) {
        prepParts.push(span.text);
      } else if (
        span.afterComma &&
        nameParts.length > 0 &&
        POST_COMMA_MODIFIER_ONLY.test(span.text)
      ) {
        prepParts.push(span.text);
      } else {
        nameParts.push(span.text);
      }
      continue;
    }

    if (span.label === "PREP" || span.label === "COMMENT") {
      prepParts.push(span.text);
    }
  }

  // Prefer non-parenthetical measurement as primary; remaining become alternates.
  const orderedMeasurements = [
    ...measurements.filter((m) => !m.inParen),
    ...measurements.filter((m) => m.inParen),
  ];

  const primary = orderedMeasurements[0];
  const quantityText = primary?.quantityText ?? "";
  const unit = primary?.unit ?? "";
  const alternateMeasurements: IngredientMeasurement[] = orderedMeasurements
    .slice(1)
    .map(({ quantityText: q, unit: u }) => ({ quantityText: q, unit: u }));

  let rawName = [...sizeParts, ...nameParts]
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (unit) {
    rawName = rawName.replace(LEADING_PARTITIVE, "").trim();
  }
  const ingredientName = rawName
    .replace(/\[([^\[\]]+)\]/g, "$1")
    .replace(/[*†‡.,;:]+$/g, "")
    .trim();
  const preparation = prepParts.filter(Boolean).join(", ");

  let parseConfidence: ParseConfidence = "confirmed";
  let parseNote: string | undefined;

  if (!ingredientName) {
    parseConfidence = "suggested";
    parseNote = "No clear ingredient identity was found.";
  } else if (AMBIGUOUS_NAME_PHRASE.test(ingredientName)) {
    parseConfidence = "suggested";
    parseNote = "Alternative, addition, or division wording needs review.";
  } else if (tagged.minTokenMargin < 0.75) {
    parseConfidence = "suggested";
    parseNote = "Unusual ingredient format — verify parsed quantity and name.";
  }

  return {
    quantityText,
    unit,
    alternateMeasurements,
    ingredientName: ingredientName || source || "Unparsed ingredient",
    preparation,
    parseConfidence,
    parseNote,
  };
}
