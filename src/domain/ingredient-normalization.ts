import type {
  Ingredient,
  IngredientDistinction,
  IngredientRole,
  MatchConfidence,
} from "./recipe";
import { lookupUsdaRole } from "./food-catalog";
import { decomposeIngredientPhrase } from "./ingredient-decomposition";
import {
  CHEESE_PREP_STRIPPABLE_GROUP_KEYS,
  DISTINCTIONS_BY_NAME,
  FLOUR_SPEC_STRIPPABLE_GROUP_KEYS,
  GRAIN_STATE_STRIPPABLE_GROUP_KEYS,
  NUT_PREP_STRIPPABLE_GROUP_KEYS,
  PRODUCE_PREP_STRIPPABLE_GROUP_KEYS,
  PROTEIN_PREP_STRIPPABLE_GROUP_KEYS,
  RULES,
  SIZE_STRIPPABLE_GROUP_KEYS,
  SODIUM_STRIPPABLE_GROUP_KEYS,
  TEMPERATURE_STRIPPABLE_GROUP_KEYS,
  WINE_STYLE_STRIPPABLE_GROUP_KEYS,
  type NormalizationRule,
} from "./ingredient-aliases";
import {
  parseIngredientLine,
  type ParsedIngredientLine,
} from "./ingredient-line-parser";

const PREPARATION_DISTINCTION_RULES: readonly {
  pattern: RegExp;
  distinction: IngredientDistinction;
}[] = [
  {
    pattern: /\bmelted\b/i,
    distinction: { key: "melted", label: "Melted", kind: "preparation" },
  },
  {
    pattern: /\bsoftened\b/i,
    distinction: { key: "softened", label: "Softened", kind: "preparation" },
  },
  {
    pattern: /\bcooled\b/i,
    distinction: { key: "cooled", label: "Cooled", kind: "preparation" },
  },
  {
    pattern: /\broom[- ]temperature\b/i,
    distinction: {
      key: "room-temperature",
      label: "Room temperature",
      kind: "preparation",
    },
  },
  {
    pattern: /\b(?:chilled|cold)\b/i,
    distinction: { key: "chilled", label: "Chilled", kind: "preparation" },
  },
  {
    pattern: /\btoasted\b/i,
    distinction: { key: "toasted", label: "Toasted", kind: "technique" },
  },
  {
    pattern: /\broasted\b/i,
    distinction: { key: "roasted", label: "Roasted", kind: "technique" },
  },
  {
    pattern: /\bsifted\b/i,
    distinction: { key: "sifted", label: "Sifted", kind: "preparation" },
  },
  {
    pattern: /\bpacked\b/i,
    distinction: { key: "packed", label: "Packed", kind: "preparation" },
  },
];

const INVARIANT_PLURAL_WORDS = new Set([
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
]);

function singularizeToken(word: string): string {
  if (word.length <= 3 || INVARIANT_PLURAL_WORDS.has(word)) return word;
  if (word === "chilies" || word === "chillies") return "chili";
  if (word === "leaves") return "leaf";
  if (/(?:ss|us|is|os)$/.test(word)) return word;
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith("oes") && word.length > 4) return word.slice(0, -2);
  if (word.endsWith("s")) return word.slice(0, -1);
  return word;
}

function singularizeFallbackName(value: string): string {
  const words = value.split(" ").filter(Boolean);
  if (!words.length) return value;
  const lastIndex = words.length - 1;
  words[lastIndex] = singularizeToken(words[lastIndex]);
  return words.join(" ");
}

function distinctionsFromPreparation(value: string): IngredientDistinction[] {
  return PREPARATION_DISTINCTION_RULES.filter((rule) => rule.pattern.test(value)).map(
    (rule) => ({ ...rule.distinction }),
  );
}

function deduplicateDistinctions(
  distinctions: readonly IngredientDistinction[],
): IngredientDistinction[] {
  const seen = new Set<string>();
  const unique: IngredientDistinction[] = [];
  for (const distinction of distinctions) {
    const token = `${distinction.kind}:${distinction.key}`;
    if (seen.has(token)) continue;
    seen.add(token);
    unique.push(distinction);
  }
  return unique;
}

function cleanName(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase("en")
    .replace(/\[([^\[\]]+)\]/g, "$1")
    .replace(/[*†‡.,;:]+$/g, "")
    .replace(/\s+/g, " ");
}

function normalizeCompoundSpelling(value: string): string {
  return value
    .replace(/\byoghurt\b/g, "yogurt")
    .replace(/\bchillies\b/g, "chilies")
    .replace(/\bchilli\b/g, "chili")
    .replace(/\bkasoori\b/g, "kasuri")
    .replace(/\bsemi[-\s]+sweet\b/g, "semisweet")
    .replace(/\bbitter[-\s]+sweet\b/g, "bittersweet")
    .replace(/\ball[-\s]+purpose\b/g, "all-purpose")
    .replace(/\bextra[-\s]+virgin\b/g, "extra-virgin")
    .replace(/\blow[-\s]+fat\b/g, "low-fat")
    .replace(/\blow[-\s]+sodium\b/g, "low-sodium")
    .replace(/\breduced[-\s]+sodium\b/g, "reduced-sodium")
    .replace(/\bdutch[-\s]+processed?\b/g, "dutch-process")
    .replace(/\bwhole[-\s]+wheat\b/g, "whole-wheat")
    .replace(/\bdouble[-\s]+acting\b/g, "double-acting")
    .replace(/\bfire[-\s]+roasted\b/g, "fire-roasted")
    .replace(/\bfreshly[-\s]+squeezed\b/g, "freshly squeezed")
    .replace(/\bfreshly[-\s]+ground\b/g, "freshly ground")
    .replace(/\bfreshly[-\s]+grated\b/g, "freshly grated")
    .replace(/\bfinely[-\s]+chopped\b/g, "finely chopped")
    .replace(/\b(?:skinless\s+boneless|boneless\s+and\s+skinless|skinless\s+and\s+boneless)\b/g, "boneless skinless")
    .replace(/\bbone[-\s]+in\b/g, "bone-in")
    .replace(/\bskin[-\s]+on\b/g, "skin-on");
}

export function toCollapsedSpellingKey(value: string): string {
  const cleaned = singularizeFallbackName(cleanName(value));
  return cleaned
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function findDirectRuleOnly(normalizedName: string): NormalizationRule | undefined {
  const spelled = normalizeCompoundSpelling(normalizedName);
  const commaCollapsed = spelled.replace(/,\s*/g, " ").replace(/\s+/g, " ").trim();
  const singularCollapsed = singularizeFallbackName(commaCollapsed);
  return RULES.find(
    (candidate) =>
      candidate.variants.includes(normalizedName) ||
      candidate.variants.includes(spelled) ||
      candidate.variants.includes(commaCollapsed) ||
      candidate.variants.includes(singularCollapsed),
  );
}

const LEADING_SIZE_PATTERN =
  /^(?:small|medium|large|extra[- ]large|jumbo)\s+(.+)$/i;
const LEADING_SOURCE_QUALITY_PATTERN =
  /^(?:homemade|store[- ]bought|organic|good[- ]quality|high[- ]quality|best[- ]quality|quality)\s+(.+)$/i;
const ALLOWLISTED_PREFIX_STRIPPERS: readonly {
  pattern: RegExp;
  allowedGroupKeys: ReadonlySet<string>;
  forceSuggested?: boolean;
}[] = [
  { pattern: LEADING_SIZE_PATTERN, allowedGroupKeys: SIZE_STRIPPABLE_GROUP_KEYS },
  {
    pattern: /^(?:hot|warm|lukewarm|cold|chilled|cool|boiling|iced|ice)\s+(.+)$/i,
    allowedGroupKeys: TEMPERATURE_STRIPPABLE_GROUP_KEYS,
  },
  {
    pattern:
      /^(?:low-sodium|reduced-sodium|unsalted|no-salt-added|less-sodium|sodium-free)\s+(.+)$/i,
    allowedGroupKeys: SODIUM_STRIPPABLE_GROUP_KEYS,
  },
  {
    pattern:
      /^(?:(?:very|extra)\s+ripe|overripe|ripe|fresh|mashed|(?:finely|roughly|coarsely|thinly|freshly)\s+(?:chopped|diced|sliced|minced|grated|shredded|julienned)|chopped|diced|sliced|minced|grated|shredded|julienned|peeled|seeded|trimmed|halved|quartered|raw|whole|new)\s+(.+)$/i,
    allowedGroupKeys: PRODUCE_PREP_STRIPPABLE_GROUP_KEYS,
  },
  {
    pattern:
      /^(?:raw|whole|(?:finely|roughly|coarsely)\s+chopped|chopped|sliced|flaked|slivered|halved|blanched|unsalted|salted|toasted|roasted)\s+(.+)$/i,
    allowedGroupKeys: NUT_PREP_STRIPPABLE_GROUP_KEYS,
    forceSuggested: true,
  },
  {
    pattern:
      /^(?:(?:freshly|finely)\s+grated|grated|shaved|shredded|crumbled|sliced|cubed|diced|ball|fresh)\s+(.+)$/i,
    allowedGroupKeys: CHEESE_PREP_STRIPPABLE_GROUP_KEYS,
  },
  {
    pattern: /^(?:unbleached|bleached|enriched|stone-ground)\s+(.+)$/i,
    allowedGroupKeys: FLOUR_SPEC_STRIPPABLE_GROUP_KEYS,
  },
  {
    pattern:
      /^(?:\d{2}%\s+(?:extra[-\s]+)?lean|\d{2}\/\d{2}|extra[-\s]+lean|lean|boneless\s+skinless|boneless|skinless|bone-in|skin-on|raw|fresh|cooked)\s+(.+)$/i,
    allowedGroupKeys: PROTEIN_PREP_STRIPPABLE_GROUP_KEYS,
  },
  {
    pattern: /^(?:cooked|uncooked|boiled|dried|dry|canned|rinsed|drained)\s+(.+)$/i,
    allowedGroupKeys: GRAIN_STATE_STRIPPABLE_GROUP_KEYS,
  },
  {
    pattern: /^dry\s+(.+)$/i,
    allowedGroupKeys: WINE_STYLE_STRIPPABLE_GROUP_KEYS,
  },
];

function findExplicitRule(normalizedName: string, depth = 0): NormalizationRule | undefined {
  const spelled = normalizeCompoundSpelling(normalizedName);
  const commaCollapsed = spelled.replace(/,\s*/g, " ").replace(/\s+/g, " ").trim();
  const singularCollapsed = singularizeFallbackName(commaCollapsed);
  const direct = RULES.find(
    (candidate) =>
      candidate.variants.includes(normalizedName) ||
      candidate.variants.includes(spelled) ||
      candidate.variants.includes(commaCollapsed) ||
      candidate.variants.includes(singularCollapsed),
  );
  if (direct) return direct;
  if (depth >= 3) return undefined;

  const qualityStripped = commaCollapsed.match(LEADING_SOURCE_QUALITY_PATTERN);
  if (qualityStripped) {
    const tail = qualityStripped[1].trim();
    const tailRule = findExplicitRule(tail, depth + 1);
    if (tailRule) return tailRule;
  }

  for (const stripper of ALLOWLISTED_PREFIX_STRIPPERS) {
    const matched = commaCollapsed.match(stripper.pattern);
    if (!matched) continue;
    const tail = matched[1].trim();
    if (!tail || tail === commaCollapsed) continue;
    const tailRule = findExplicitRule(tail, depth + 1);
    if (tailRule && stripper.allowedGroupKeys.has(tailRule.groupKey)) {
      return stripper.forceSuggested
        ? { ...tailRule, confidence: "suggested" }
        : tailRule;
    }
  }

  return undefined;
}

export function hasExplicitNormalizationRule(name: string): boolean {
  return Boolean(findExplicitRule(cleanName(name)));
}

function getRuleDistinctions(normalizedName: string): IngredientDistinction[] {
  const spelled = normalizeCompoundSpelling(normalizedName);
  const commaCollapsed = spelled.replace(/,\s*/g, " ").replace(/\s+/g, " ").trim();
  const singularCollapsed = singularizeFallbackName(commaCollapsed);
  const direct =
    DISTINCTIONS_BY_NAME[normalizedName] ??
    DISTINCTIONS_BY_NAME[spelled] ??
    DISTINCTIONS_BY_NAME[commaCollapsed] ??
    DISTINCTIONS_BY_NAME[singularCollapsed];
  if (direct) {
    return direct.map((distinction) => ({ ...distinction }));
  }

  const qualityStripped = commaCollapsed.match(LEADING_SOURCE_QUALITY_PATTERN);
  if (qualityStripped) {
    const tail = qualityStripped[1].trim();
    const tailEntries = getRuleDistinctions(tail);
    if (tailEntries.length) return tailEntries;
  }

  const sizeStripped = commaCollapsed.match(LEADING_SIZE_PATTERN);
  if (sizeStripped) {
    const tail = sizeStripped[1].trim();
    const tailEntries = DISTINCTIONS_BY_NAME[tail];
    if (tailEntries) {
      return tailEntries.map((distinction) => ({ ...distinction }));
    }
  }

  const techniqueDistinctions: IngredientDistinction[] = [];
  if (/\btoasted\b/i.test(commaCollapsed)) {
    techniqueDistinctions.push({
      key: "toasted",
      label: "Toasted",
      kind: "technique",
    });
  } else if (
    /\broasted\b/i.test(commaCollapsed) &&
    !/\bfire-roasted\b/i.test(commaCollapsed)
  ) {
    techniqueDistinctions.push({
      key: "roasted",
      label: "Roasted",
      kind: "technique",
    });
  }

  return techniqueDistinctions;
}

const MODIFIER_CHOICE_PATTERN =
  /^([a-z][a-z-]*)\s+(?:or|\/|and\/or)\s+([a-z][a-z-]*)\s+(.+)$/i;

function resolveModifierChoice(normalizedName: string): {
  groupKey: string;
  groupLabel: string;
  confidence: MatchConfidence;
  distinctions: IngredientDistinction[];
} | null {
  const sizePrefix = normalizedName.match(LEADING_SIZE_PATTERN);
  const candidateName = sizePrefix ? sizePrefix[1].trim() : normalizedName;
  const match = candidateName.match(MODIFIER_CHOICE_PATTERN);
  if (!match) return null;

  const leftMod = cleanName(match[1]);
  const rightMod = cleanName(match[2]);
  const tail = cleanName(match[3]);
  if (!leftMod || !rightMod || !tail || leftMod === rightMod) return null;

  const leftName = `${leftMod} ${tail}`;
  const rightName = `${rightMod} ${tail}`;
  const leftRule = findExplicitRule(leftName);
  const rightRule = findExplicitRule(rightName);
  if (!leftRule || !rightRule || leftRule.groupKey !== rightRule.groupKey) {
    return null;
  }
  if (sizePrefix && !SIZE_STRIPPABLE_GROUP_KEYS.has(leftRule.groupKey)) {
    return null;
  }

  const leftDistinctions = getRuleDistinctions(leftName);
  const rightDistinctions = getRuleDistinctions(rightName);
  const sharedDistinctions = leftDistinctions.filter((leftItem) =>
    rightDistinctions.some(
      (rightItem) =>
        rightItem.key === leftItem.key && rightItem.kind === leftItem.kind,
    ),
  );
  const primaryLeft = leftDistinctions.find(
    (item) => !sharedDistinctions.some((shared) => shared.key === item.key),
  );
  const primaryRight = rightDistinctions.find(
    (item) => !sharedDistinctions.some((shared) => shared.key === item.key),
  );
  const choiceKind: IngredientDistinction["kind"] =
    primaryLeft && primaryRight && primaryLeft.kind === primaryRight.kind
      ? primaryLeft.kind
      : "variety";
  const leftLabel = primaryLeft?.label ?? formatDisplayIngredient(leftMod);
  const rightLabel = (
    primaryRight?.label ?? formatDisplayIngredient(rightMod)
  ).toLocaleLowerCase("en");

  return {
    groupKey: leftRule.groupKey,
    groupLabel: formatDisplayIngredient(leftRule.groupLabel),
    confidence: "suggested",
    distinctions: deduplicateDistinctions([
      {
        key: `${toNormalizedKey(leftMod)}-or-${toNormalizedKey(rightMod)}`,
        label: `${leftLabel} or ${rightLabel}`,
        kind: choiceKind,
      },
      ...sharedDistinctions,
    ]),
  };
}

const SAME_FAMILY_ALT_SPLIT = /\s*(?:\/|\band\/or\b|\bor\b)\s*/i;

function resolveSlashSynonym(normalizedName: string): {
  groupKey: string;
  groupLabel: string;
  confidence: MatchConfidence;
  distinctions: IngredientDistinction[];
} | null {
  if (!SAME_FAMILY_ALT_SPLIT.test(normalizedName)) return null;
  const isSlashOnly =
    normalizedName.includes("/") && !/\b(?:and\/or|or)\b/i.test(normalizedName);
  const parts = normalizedName
    .split(SAME_FAMILY_ALT_SPLIT)
    .map((part) => cleanName(part))
    .filter(Boolean);
  if (parts.length < 2) return null;

  const candidatePartLists: string[][] = [parts];
  if (parts.length === 2) {
    const words0 = parts[0].split(" ").filter(Boolean);
    const words1 = parts[1].split(" ").filter(Boolean);
    // Distributed shared prefix: e.g. "chicken stock/broth" -> ["chicken stock", "chicken broth"]
    if (words0.length >= 2 && words1.length === 1) {
      candidatePartLists.push([
        parts[0],
        `${words0.slice(0, -1).join(" ")} ${parts[1]}`,
      ]);
    }
    // Distributed shared suffix: e.g. "canola/vegetable oil" -> ["canola oil", "vegetable oil"]
    if (words0.length === 1 && words1.length >= 2) {
      candidatePartLists.push([
        `${parts[0]} ${words1.slice(1).join(" ")}`,
        parts[1],
      ]);
    }
  }

  for (const candidateParts of candidatePartLists) {
    const matchedRules = candidateParts.map((part) => findExplicitRule(part));
    if (matchedRules.some((rule) => !rule)) continue;

    const firstRule = matchedRules[0]!;
    if (!matchedRules.every((rule) => rule!.groupKey === firstRule.groupKey)) {
      continue;
    }

    const allConfirmed =
      isSlashOnly && matchedRules.every((rule) => rule!.confidence === "confirmed");
    const distinctions = deduplicateDistinctions(
      candidateParts.flatMap((part) => getRuleDistinctions(part)),
    );

    return {
      groupKey: firstRule.groupKey,
      groupLabel: formatDisplayIngredient(firstRule.groupLabel),
      confidence: allConfirmed ? "confirmed" : "suggested",
      distinctions,
    };
  }

  return null;
}

export function toNormalizedKey(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase("en")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
}

function fallbackKey(value: string): string {
  return toNormalizedKey(singularizeFallbackName(value));
}

const MINOR_TITLE_WORDS = new Set([
  "of",
  "or",
  "and",
  "in",
  "to",
  "with",
  "for",
  "a",
  "an",
  "the",
]);

export function formatDisplayIngredient(value: string): string {
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) return "Unparsed Ingredient";
  return trimmed
    .toLocaleLowerCase("en")
    .split(" ")
    .map((word, index) => {
      if (index > 0 && MINOR_TITLE_WORDS.has(word)) return word;
      return word.replace(/[a-z]/, (char) => char.toLocaleUpperCase("en"));
    })
    .join(" ");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripGroupBaseWords(normalizedName: string, groupLabel: string): string {
  const groupLower = cleanName(groupLabel);
  if (!groupLower) return normalizedName;

  const exactPhrase = new RegExp(`\\b${escapeRegExp(groupLower)}s?\\b`, "gi");
  let stripped = normalizedName.replace(exactPhrase, " ").replace(/\s+/g, " ").trim();
  if (stripped && stripped !== normalizedName) return stripped;

  const groupWords = groupLower.split(" ").filter(Boolean);
  const headWord = groupWords.at(-1);
  if (headWord && headWord.length > 2) {
    const singularHead = singularizeToken(headWord);
    const headPattern = new RegExp(
      `\\b(?:${escapeRegExp(headWord)}|${escapeRegExp(singularHead)}(?:es|s)?)\\b`,
      "gi",
    );
    stripped = normalizedName.replace(headPattern, " ").replace(/\s+/g, " ").trim();
    if (stripped) return stripped;
  }

  return normalizedName;
}

export function describeOccurrenceInGroup(
  groupLabel: string,
  ingredient: Pick<
    Ingredient,
    "ingredientName" | "normalizedName" | "confidence" | "distinctions"
  >,
): string | null {
  const name = cleanName(ingredient.ingredientName || ingredient.normalizedName);
  const groupLower = cleanName(groupLabel);
  if (!name) return null;

  const isDirectMatch =
    name === groupLower ||
    singularizeFallbackName(name) === singularizeFallbackName(groupLower) ||
    toNormalizedKey(name) === toNormalizedKey(groupLower);

  if (isDirectMatch) {
    const prepLabels = ingredient.distinctions
      .map((distinction) => distinction.label.trim())
      .filter(Boolean);
    return prepLabels.length ? formatDisplayIngredient(prepLabels.join(", ")) : null;
  }

  // Confirmed standard synonyms that carry no culinary distinction (e.g. "Large egg"
  // in "Whole egg", "Vanilla extract" in "Vanilla", "AP flour" in "All-purpose flour")
  // stay visually quiet as standard presence marks unless they look like a distinct term.
  if (ingredient.confidence === "confirmed" && ingredient.distinctions.length === 0) {
    const groupWords = groupLower.split(/[\s-]+/).filter((word) => word.length > 2);
    const nameWords = name
      .split(/[\s-]+/)
      .filter((word) => Boolean(word) && !/^(?:large|medium|small)$/.test(word));
    const matchesWord = (left: string, right: string) =>
      left === right || singularizeToken(left) === singularizeToken(right);
    const allGroupInName =
      groupWords.length > 0 &&
      groupWords.every((word) => nameWords.some((candidate) => matchesWord(word, candidate)));
    const allNameInGroup =
      nameWords.length > 0 &&
      nameWords.every((word) => groupWords.some((candidate) => matchesWord(word, candidate)));
    if (allGroupInName || allNameInGroup || name === "ap flour") {
      return null;
    }
    return formatDisplayIngredient(name);
  }

  const concise = stripGroupBaseWords(name, groupLabel);
  if (!concise || concise === groupLower) return null;
  return formatDisplayIngredient(concise);
}

export type OccurrenceTextPart = {
  text: string;
  emphasize: boolean;
};

export function formatOccurrenceParts(
  groupLabel: string,
  ingredient: Pick<
    Ingredient,
    "ingredientName" | "normalizedName" | "confidence" | "distinctions"
  >,
  options: { isUnique?: boolean } = {},
): OccurrenceTextPart[] {
  const display = formatDisplayIngredient(
    ingredient.ingredientName || ingredient.normalizedName,
  );
  if (!display) return [];
  if (options.isUnique) {
    return [{ text: display, emphasize: true }];
  }

  const delta = describeOccurrenceInGroup(groupLabel, ingredient);
  if (!delta) {
    return [{ text: display, emphasize: false }];
  }

  // Confirmed regional synonyms (e.g. "Bicarbonate of soda" under "Baking soda")
  // or manually merged unrelated names emphasize the full differing wording.
  if (ingredient.confidence === "confirmed" && ingredient.distinctions.length === 0) {
    return [{ text: display, emphasize: true }];
  }

  const groupLower = cleanName(groupLabel);
  if (!groupLower) return [{ text: display, emphasize: true }];

  const patterns: RegExp[] = [
    new RegExp(`\\b${escapeRegExp(groupLower)}s?\\b`, "i"),
  ];
  const headWord = groupLower.split(" ").filter(Boolean).at(-1);
  if (headWord && headWord.length > 2) {
    const singularHead = singularizeToken(headWord);
    patterns.push(
      new RegExp(
        `\\b(?:${escapeRegExp(headWord)}|${escapeRegExp(singularHead)}(?:es|s)?)\\b`,
        "i",
      ),
    );
  }

  for (const pattern of patterns) {
    const match = pattern.exec(display);
    if (!match || match.index === undefined) continue;
    const before = display.slice(0, match.index);
    const matched = match[0];
    const after = display.slice(match.index + matched.length);
    if (!before.trim() && !after.trim()) {
      return [{ text: display, emphasize: false }];
    }
    const parts: OccurrenceTextPart[] = [];
    if (before.trim()) {
      parts.push({ text: before.trimEnd(), emphasize: true });
      const leadingSpace = before.slice(before.trimEnd().length);
      parts.push({ text: `${leadingSpace}${matched}`, emphasize: false });
    } else {
      parts.push({ text: matched, emphasize: false });
    }
    if (after.trim()) {
      const trailingSpace = after.slice(0, after.length - after.trimStart().length);
      if (trailingSpace) {
        parts[parts.length - 1] = {
          ...parts[parts.length - 1],
          text: `${parts[parts.length - 1].text}${trailingSpace}`,
        };
      }
      parts.push({ text: after.trimStart(), emphasize: true });
    }
    return parts;
  }

  return [{ text: display, emphasize: true }];
}

export const INGREDIENT_ROLE_ORDER: readonly IngredientRole[] = [
  "dry-base",
  "fat",
  "sweetener",
  "liquid-dairy",
  "protein",
  "egg",
  "leavener-salt",
  "flavor-mixin",
  "aromatics",
  "other",
] as const;

export const INGREDIENT_ROLE_LABELS: Readonly<Record<IngredientRole, string>> = {
  "dry-base": "Flour & Starches",
  fat: "Fats & Oils",
  sweetener: "Sugars & Syrups",
  "liquid-dairy": "Dairy & Liquids",
  protein: "Protein",
  egg: "Eggs",
  "leavener-salt": "Leaveners & Salt",
  "flavor-mixin": "Flavorings & Mix-ins",
  aromatics: "Aromatics & Produce",
  other: "Other Ingredients",
};

const ROLE_BY_GROUP_KEY: Readonly<Record<string, IngredientRole>> = {
  "all-purpose-flour": "dry-base",
  "bread-flour": "dry-base",
  "cake-flour": "dry-base",
  "whole-wheat-flour": "dry-base",
  "almond-flour": "dry-base",
  "chickpea-flour": "dry-base",
  cornstarch: "dry-base",
  "rolled-oats": "dry-base",
  "cocoa-powder": "dry-base",
  "white-rice": "dry-base",
  "brown-rice": "dry-base",
  "egg-noodles": "dry-base",
  pasta: "dry-base",
  spaghetti: "dry-base",
  noodles: "dry-base",
  baguette: "dry-base",
  butter: "fat",
  ghee: "fat",
  "peanut-butter": "fat",
  tahini: "fat",
  oil: "fat",
  "olive-oil": "fat",
  "neutral-oil": "fat",
  "sesame-oil": "fat",
  "coconut-oil": "fat",
  "granulated-sugar": "sweetener",
  "brown-sugar": "sweetener",
  "powdered-sugar": "sweetener",
  "maple-syrup": "sweetener",
  honey: "sweetener",
  "palm-sugar": "sweetener",
  water: "liquid-dairy",
  milk: "liquid-dairy",
  buttermilk: "liquid-dairy",
  "evaporated-milk": "liquid-dairy",
  "sweetened-condensed-milk": "liquid-dairy",
  "heavy-cream": "liquid-dairy",
  "sour-cream": "liquid-dairy",
  yogurt: "liquid-dairy",
  "greek-yogurt": "liquid-dairy",
  "cream-cheese": "liquid-dairy",
  "coconut-milk": "liquid-dairy",
  parmesan: "liquid-dairy",
  cheddar: "liquid-dairy",
  mozzarella: "liquid-dairy",
  feta: "liquid-dairy",
  ricotta: "liquid-dairy",
  gruyere: "liquid-dairy",
  "lemon-juice": "liquid-dairy",
  "lime-juice": "liquid-dairy",
  "orange-juice": "liquid-dairy",
  "red-wine": "liquid-dairy",
  "white-wine": "liquid-dairy",
  sherry: "liquid-dairy",
  vermouth: "liquid-dairy",
  brandy: "liquid-dairy",
  "rice-wine": "liquid-dairy",
  "shaoxing-wine": "liquid-dairy",
  sake: "liquid-dairy",
  mirin: "liquid-dairy",
  beer: "liquid-dairy",
  "worcestershire-sauce": "liquid-dairy",
  "soy-sauce": "liquid-dairy",
  "fish-sauce": "liquid-dairy",
  "oyster-sauce": "liquid-dairy",
  broth: "liquid-dairy",
  stock: "liquid-dairy",
  "chicken-broth": "liquid-dairy",
  "beef-broth": "liquid-dairy",
  "vegetable-broth": "liquid-dairy",
  "apple-cider-vinegar": "liquid-dairy",
  "balsamic-vinegar": "liquid-dairy",
  "rice-vinegar": "liquid-dairy",
  "red-wine-vinegar": "liquid-dairy",
  "white-wine-vinegar": "liquid-dairy",
  chicken: "protein",
  "chicken-breast": "protein",
  "chicken-thigh": "protein",
  "ground-beef": "protein",
  beef: "protein",
  pork: "protein",
  bacon: "protein",
  sausage: "protein",
  turkey: "protein",
  lamb: "protein",
  salmon: "protein",
  shrimp: "protein",
  tuna: "protein",
  tofu: "protein",
  tempeh: "protein",
  chickpeas: "protein",
  "black-beans": "protein",
  "kidney-beans": "protein",
  "pinto-beans": "protein",
  lentils: "protein",
  "cannellini-beans": "protein",
  "white-beans": "protein",
  edamame: "protein",
  "whole-egg": "egg",
  "egg-yolk": "egg",
  "egg-white": "egg",
  "baking-soda": "leavener-salt",
  "baking-powder": "leavener-salt",
  yeast: "leavener-salt",
  salt: "leavener-salt",
  chocolate: "flavor-mixin",
  vanilla: "flavor-mixin",
  cumin: "flavor-mixin",
  "ground-coriander": "flavor-mixin",
  turmeric: "flavor-mixin",
  paprika: "flavor-mixin",
  "smoked-paprika": "flavor-mixin",
  "garam-masala": "flavor-mixin",
  cinnamon: "flavor-mixin",
  oregano: "flavor-mixin",
  thyme: "flavor-mixin",
  "cayenne-pepper": "flavor-mixin",
  "chili-powder": "flavor-mixin",
  "red-chili-powder": "flavor-mixin",
  "red-pepper-flake": "flavor-mixin",
  "white-pepper": "flavor-mixin",
  "ground-ginger": "flavor-mixin",
  "kasuri-methi": "flavor-mixin",
  "bay-leaf": "flavor-mixin",
  cardamom: "flavor-mixin",
  cloves: "flavor-mixin",
  "garlic-powder": "flavor-mixin",
  "onion-powder": "flavor-mixin",
  "green-curry-paste": "flavor-mixin",
  walnut: "flavor-mixin",
  pecan: "flavor-mixin",
  almond: "flavor-mixin",
  peanut: "flavor-mixin",
  cashew: "flavor-mixin",
  "pine-nut": "flavor-mixin",
  raisin: "flavor-mixin",
  "sesame-seed": "flavor-mixin",
  garlic: "aromatics",
  onion: "aromatics",
  shallot: "aromatics",
  scallions: "aromatics",
  carrot: "aromatics",
  celery: "aromatics",
  potato: "aromatics",
  "sweet-potato": "aromatics",
  broccoli: "aromatics",
  "green-beans": "aromatics",
  cucumber: "aromatics",
  dill: "aromatics",
  zucchini: "aromatics",
  eggplant: "aromatics",
  arugula: "aromatics",
  "bell-pepper": "aromatics",
  tomato: "aromatics",
  "canned-tomatoes": "aromatics",
  "tomato-passata": "aromatics",
  "tomato-paste": "aromatics",
  spinach: "aromatics",
  mushroom: "aromatics",
  corn: "aromatics",
  cilantro: "aromatics",
  basil: "aromatics",
  "thai-basil": "aromatics",
  "makrut-lime-leaves": "aromatics",
  parsley: "aromatics",
  "fresh-ginger": "aromatics",
  banana: "aromatics",
  apple: "aromatics",
  lemon: "aromatics",
  lime: "aromatics",
  avocado: "aromatics",
  "black-pepper": "aromatics",
  "bok-choy": "aromatics",
  "bean-sprouts": "aromatics",
  "ramen-noodles": "dry-base",
  "soy-milk": "liquid-dairy",
  "non-dairy-milk": "liquid-dairy",
  "sesame-paste": "fat",
  "chili-oil": "fat",
  doubanjiang: "other",
  miso: "other",
};

const ROLE_PATTERNS: readonly { pattern: RegExp; role: IngredientRole }[] = [
  { pattern: /\b(?:baking soda|baking powder|yeast|cream of tartar|salt)\b/i, role: "leavener-salt" },
  { pattern: /\b(?:milk(?!\s+chocolate)|cream|buttermilk|yogurt|yoghurt|cheese|parmesan|cheddar|mozzarella|feta|ricotta|gruy[eè]re|water|broth|stock|juice|vinegar|wine|sherry|vermouth|brandy|cognac|sake|mirin|beer|lager|coffee|espresso|sauce)\b/i, role: "liquid-dairy" },
  { pattern: /\b(?:flour|cornstarch|cornmeal|starch|oats?|cocoa|rice|pasta|noodles?|spaghetti|macaroni|penne|fusilli|rotini|farfalle|rigatoni|linguine|fettuccine|pappardelle|tagliatelle|bucatini|orzo|ditalini|vermicelli|ramen|udon|soba|gnocchi|tortellini|ravioli|couscous|quinoa|barley|farro|breadcrumbs?|panko|naan|pita|baguette|bread|tortillas?)\b/i, role: "dry-base" },
  { pattern: /\b(?:shrimp\s+paste|curry\s+paste)\b/i, role: "flavor-mixin" },
  { pattern: /\b(?:chicken|turkey|beef|steak|pork|bacon|ham|pancetta|prosciutto|sausage|chorizo|lamb|duck|veal|salmon|tuna|cod|halibut|tilapia|trout|fish|shrimp|prawns?|scallops?|crab|lobster|clams?|mussels?|squid|calamari|tofu|tempeh|seitan|chickpeas?|garbanzo|lentils?|edamame|(?:black|kidney|pinto|navy|cannellini|white|lima|fava)\s+beans?)\b/i, role: "protein" },
  { pattern: /\b(?:eggs?|yolks?|egg whites?)\b/i, role: "egg" },
  { pattern: /\b(?:butter|oil|shortening|ghee|margarine|lard|tahini|mayonnaise)\b/i, role: "fat" },
  { pattern: /\b(?:sugar|honey|syrup|molasses|agave|sweetener)\b/i, role: "sweetener" },
  { pattern: /\b(?:chocolate|chocolate\s+chips|chocolate\s+chunks|vanilla|extract|cinnamon|nutmeg|cumin|paprika|turmeric|tumeric|garam masala|curry powder|cayenne|cardamom|cloves|fenugreek|kasu?ri methi|kasoori methi|bay lea(?:f|ves)|oregano|dried\s+(?:thyme|rosemary|sage|basil|parsley|dill|mint|tarragon|marjoram)|white pepper|pepper flakes|chilli flakes|chili flakes|powder|nuts?|walnuts?|pecans?|almonds?|peanuts?|cashews?|pine nuts?|seeds?|raisins?)\b/i, role: "flavor-mixin" },
  { pattern: /\b(?:garlic|onion|shallot|scallions?|spring onions?|chives?|tomato(?:es)?|passata|pepper|herb|basil|parsley|thyme|rosemary|cilantro|coriander|ginger|carrot|celery|potato(?:es)?|zucchini|courgette|eggplant|aubergine|spinach|mushrooms?|arugula|rocket|corn|sweetcorn|peas?|green beans?|broccoli|cauliflower|cabbage|kale|bok choy|leeks?|parsnips?|turnips?|radish(?:es)?|squash|pumpkin|asparagus|artichoke|fennel|cucumber|beets?|jalape[nñ]o|serrano|chill?ies|chilli|chili|chiles?|lemon|lime|apple|banana|avocado)\b/i, role: "aromatics" },
];

export function inferIngredientRole(
  groupKey: string,
  labelOrName: string,
): IngredientRole {
  const direct = ROLE_BY_GROUP_KEY[groupKey];
  if (direct) return direct;

  const usdaRole = lookupUsdaRole(groupKey);
  if (usdaRole) return usdaRole;

  const canonicalText = groupKey.replace(/-/g, " ");
  const cleaned = cleanName(labelOrName);
  for (const candidate of ROLE_PATTERNS) {
    if (candidate.pattern.test(cleaned) || candidate.pattern.test(canonicalText)) {
      return candidate.role;
    }
  }
  return "other";
}

const GLOSS_LEAD_IN =
  /^(?:a\.k\.a\.?|aka|also\s+known\s+as|i\.e\.?|meaning|or\s+called)\s+/i;

// Reject substitution instructions, alternatives, notes, and prep verbs so a
// parenthetical like "(may substitute with peanut butter)" or "(bok choy, gai lan,
// or spinach)" NEVER silently rewrites the primary ingredient identity.
const DISALLOWED_GLOSS_PATTERN =
  /\b(?:or|and\/or|substitute|sub|replace|replacement|instead|swap|option(?:al)?|may\s+use|can\s+use|could\s+use|you\s+can|use|using|works|work|if|for|to\s+taste|to\s+serve|as\s+needed|such\s+as|like|prefer|preferred|recommended|note|notes|see|divided|plus|extra|more|less|about|approx|without|with|from|cut|chopped|diced|sliced|minced|grated|peeled|drained|rinsed|melted|softened|beaten|whisked|toasted|roasted|cooked|uncooked|frozen|thawed|room\s+temperature|gluten[- ]free|vegan|vegetarian)\b/i;

function extractParentheticalGlossCandidates(preparation: string): string[] {
  const trimmed = preparation.trim();
  if (!trimmed) return [];
  // Reject alternative lists like "bok choy, gai lan, or spinach" as a whole.
  if (/,\s*[^,]*\bor\b/i.test(trimmed)) return [];

  const clauses = trimmed
    .split(/[;,]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const candidates: string[] = [];

  for (const rawClause of clauses) {
    // Only inspect short gloss clauses (leading clause or explicit "aka ..." clause)
    const isExplicitAka = GLOSS_LEAD_IN.test(rawClause);
    if (!isExplicitAka && candidates.length > 0) break;

    const cleaned = cleanName(rawClause.replace(GLOSS_LEAD_IN, ""));
    if (!cleaned || cleaned.length < 3 || cleaned.length > 36) continue;
    if (/\d/.test(cleaned)) continue;
    if (cleaned.split(" ").length > 4) continue;
    if (DISALLOWED_GLOSS_PATTERN.test(cleaned)) continue;
    candidates.push(cleaned);
    // Only take the first clean gloss unless explicitly marked "aka"
    if (!isExplicitAka) break;
  }

  return candidates;
}

function normalizePrimaryIdentity(normalizedName: string): Pick<
  Ingredient,
  "groupKey" | "groupLabel" | "confidence" | "distinctions"
> | null {
  const rule = findExplicitRule(normalizedName);
  const distinctions = getRuleDistinctions(normalizedName);

  if (rule) {
    return {
      groupKey: rule.groupKey,
      groupLabel: formatDisplayIngredient(rule.groupLabel),
      confidence: rule.confidence,
      distinctions,
    };
  }

  const modifierChoice = resolveModifierChoice(normalizedName);
  if (modifierChoice) {
    return modifierChoice;
  }

  const slashSynonym = resolveSlashSynonym(normalizedName);
  if (slashSynonym) {
    return slashSynonym;
  }

  // Compositional head-noun + modifier decomposition against RULES, OpenFoodFacts
  // multilingual/regional synonyms, Germanic compounds, and compiled USDA FDC catalog.
  const decomposed = decomposeIngredientPhrase(
    normalizeCompoundSpelling(normalizedName),
    {
      resolveDirectRule: (candidate) => {
        const directRule = findDirectRuleOnly(candidate);
        if (!directRule) return undefined;
        return {
          groupKey: directRule.groupKey,
          groupLabel: formatDisplayIngredient(directRule.groupLabel),
          confidence: directRule.confidence,
          distinctions: getRuleDistinctions(candidate),
        };
      },
      toFallbackKey: fallbackKey,
      formatDisplay: formatDisplayIngredient,
      inferRole: inferIngredientRole,
    },
  );
  if (decomposed) {
    return {
      groupKey: decomposed.groupKey,
      groupLabel: decomposed.groupLabel,
      confidence: decomposed.confidence,
      distinctions: deduplicateDistinctions([
        ...distinctions,
        ...decomposed.distinctions,
      ]),
    };
  }

  return null;
}

export function normalizeIngredientName(
  original: string,
  preparation?: string,
): Pick<
  Ingredient,
  | "normalizedName"
  | "groupKey"
  | "groupLabel"
  | "confidence"
  | "distinctions"
> {
  const normalizedName = cleanName(original);
  const primary = normalizePrimaryIdentity(normalizedName);
  if (primary) {
    return { normalizedName, ...primary };
  }

  // Parenthetical gloss fallback: when an unfamiliar regional/transliterated ingredient
  // carries a short English gloss (e.g. "nam pla (fish sauce)", "passata (aka tomato puree)"),
  // resolve the gloss as a visibly reviewable "suggested" family match without overwriting source wording.
  if (preparation) {
    for (const gloss of extractParentheticalGlossCandidates(preparation)) {
      const glossMatch = normalizePrimaryIdentity(gloss);
      if (glossMatch) {
        return {
          normalizedName,
          groupKey: glossMatch.groupKey,
          groupLabel: glossMatch.groupLabel,
          confidence: "suggested",
          distinctions: deduplicateDistinctions([
            ...getRuleDistinctions(normalizedName),
            ...glossMatch.distinctions,
          ]),
        };
      }
    }
  }

  return {
    normalizedName,
    groupKey: fallbackKey(normalizedName) || "unparsed-ingredient",
    groupLabel: formatDisplayIngredient(original),
    confidence: "confirmed",
    distinctions: getRuleDistinctions(normalizedName),
  };
}

export function createIngredient(
  id: string,
  original: string,
  parsed: ParsedIngredientLine = parseIngredientLine(original),
): Ingredient {
  const normalized = normalizeIngredientName(
    parsed.ingredientName,
    parsed.preparation,
  );
  const resolvedChoice = resolveModifierChoice(cleanName(parsed.ingredientName));
  const shouldConfirmChoiceParse =
    Boolean(resolvedChoice) &&
    parsed.parseNote === "Alternative, addition, or division wording needs review.";

  return {
    id,
    original,
    ...parsed,
    ...(shouldConfirmChoiceParse
      ? { parseConfidence: "confirmed" as const, parseNote: undefined }
      : {}),
    ...normalized,
    distinctions: deduplicateDistinctions([
      ...normalized.distinctions,
      ...distinctionsFromPreparation(parsed.preparation),
    ]),
  };
}
