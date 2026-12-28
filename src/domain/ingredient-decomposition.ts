import {
  hasUsdaFood,
  lookupOpenFoodFactsSynonym,
  lookupUsdaRole,
} from "./food-catalog";
import { expandGermanicCompoundCandidates } from "./ingredient-compound-splitter";
import type { IngredientDistinction, IngredientRole, MatchConfidence } from "./recipe";

export type ExtractedModifiers = {
  quality: string[];
  size: string[];
  temperature: string[];
  preparation: string[];
  technique: string[];
  specification: string[];
  form: string[];
};

export type CompositionalMatch = {
  rootFood: string;
  groupKey: string;
  groupLabel: string;
  confidence: MatchConfidence;
  distinctions: IngredientDistinction[];
  extractedModifiers: ExtractedModifiers;
  matchedVia: "explicit-rule" | "usda-catalog" | "openfoodfacts-synonym";
};

type ExactRuleResolver = (candidate: string) =>
  | {
      groupKey: string;
      groupLabel: string;
      confidence: MatchConfidence;
      distinctions: IngredientDistinction[];
    }
  | undefined;

type KeyFormatter = (value: string) => string;

const QUALITY_MODIFIERS =
  /^(?:(?:bio|öko|oko|organic)-|(?:certified\s+organic|organic|cold-pressed|expeller-pressed|first-press|unrefined|homemade|home-made|store-bought|store\s+bought|good-quality|good\s+quality|high-quality|high\s+quality|best-quality|quality|premium|artisan|artisanal|locally[- ]grown|local|heirloom|heritage|wild-caught|wild|farm-raised|grass-fed|pasture-raised|free-range|cage-free|humanely-raised|all-natural|natural|pure|real|authentic|traditional|classic|regular|standard|everyday|imported|domestic|seasonal|fresh-picked|extra-ripe|very\s+ripe|overripe|underripe|unripe|ripe|plump|juicy|tender|young|atlantic|pacific)\s+)(.+)$/i;

const SIZE_MODIFIERS =
  /^(?:extra[- ]large|medium[- ]large|medium[- ]small|small|medium|large|jumbo|miniature|mini|petite|giant|thick|thin|extra-wide|wide|broad)\s+(.+)$/i;

const TEMPERATURE_MODIFIERS =
  /^(?:hot|warm|lukewarm|cold|chilled|cool|boiling|iced|ice|room[- ]temperature)\s+(.+)$/i;

const PREP_MODIFIERS =
  /^(?:(?:finely|roughly|coarsely|thinly|thickly|freshly|lightly|firmly)\s+(?:chopped|diced|sliced|minced|grated|shredded|julienned|crushed|cracked|squeezed|packed)|chopped|diced|sliced|minced|grated|shredded|julienned|cubed|halved|quartered|mashed|crumbled|shaved|flaked|slivered|torn|peeled|unpeeled|seeded|deseeded|pitted|cored|stemmed|trimmed|deveined|shelled|husked|hulled|rinsed|drained|squeezed|pressed|cold-pressed|strained|sifted|packed|beaten|whisked|separated|blanched|soaked|thawed|defrosted|fresh|raw|whole|uncooked|cooked|boiled|steamed|poached|pulled|rotisserie|leftover)\s+(.+)$/i;

const TECHNIQUE_MODIFIERS = /^(toasted|roasted)\s+(.+)$/i;

const BUTCHERY_SPEC_MODIFIERS =
  /^(?:\d{2}%\s+(?:extra[-\s]+)?lean|\d{2}\/\d{2}|extra[-\s]+lean|lean|boneless\s+skinless|boneless|skinless|bone-in|skin-on|center-cut|thick-cut|thin-cut)\s+(.+)$/i;

const SODIUM_SPEC_MODIFIERS =
  /^(?:low-sodium|reduced-sodium|unsalted|no-salt-added|less-sodium|sodium-free|salted)\s+(.+)$/i;

const DAIRY_SPEC_MODIFIERS =
  /^(?:full-fat|low-fat|reduced-fat|nonfat|non-fat|skim|whole-milk|part-skim|plain|unsweetened|unflavored)\s+(.+)$/i;

const FLOUR_SPEC_MODIFIERS =
  /^(?:unbleached|bleached|enriched|stone-ground)\s+(.+)$/i;

const WINE_STYLE_MODIFIERS = /^dry\s+(.+)$/i;

const GRAIN_STATE_MODIFIERS = /^(?:dried|dry|canned)\s+(.+)$/i;

const TRAILING_FORM_NOUN =
  /^(.+?)\s+(fillets?|filets?|florets?|crowns?|spears?|leaves|leaf|fronds?|sprigs?|stalks?|ribs?|heads?|wedges?|cubes?|chunks?|pieces?|slices?|strips?|kernels?|pods?)$/i;

const FRENCH_OR_SPANISH_DE_ARTICLE = /^(?:d'|de\s+la\s+|de\s+l'|des\s+|du\s+|de\s+|di\s+)/i;

// Modifiers that change core culinary identity and must NEVER be peeled generically
// (e.g. "peanut butter" != "butter", "smoked paprika" != "paprika", "ground ginger" != "fresh ginger").
const PROTECTED_LEADING_MODIFIER =
  /^(?:peanut|almond|cashew|coconut|oat|soy|rice|apple|fish|oyster|garlic|celery|sweet|brown|white|black|powdered|confectioners|icing|smoked|pickled|candied|crystallized|condensed|evaporated|thai|japanese|chinese|korean|indian|mexican|greek|cream|cottage|goat|blue|swiss|ground|powder)\b/i;

const TEMPERATURE_ALLOWED_ROLES = new Set<IngredientRole>(["liquid-dairy", "fat"]);
const PREP_ALLOWED_ROLES = new Set<IngredientRole>([
  "aromatics",
  "protein",
  "flavor-mixin",
  "liquid-dairy",
  "dry-base",
]);
const GRAIN_STATE_ALLOWED_ROLES = new Set<IngredientRole>(["dry-base", "protein"]);
const BUTCHERY_ALLOWED_ROLES = new Set<IngredientRole>(["protein"]);
const SODIUM_ALLOWED_ROLES = new Set<IngredientRole>(["liquid-dairy", "fat", "flavor-mixin"]);
const DAIRY_ALLOWED_ROLES = new Set<IngredientRole>(["liquid-dairy"]);
const FLOUR_ALLOWED_ROLES = new Set<IngredientRole>(["dry-base"]);
const WINE_KEYS = new Set(["red-wine", "white-wine", "sherry", "vermouth"]);
const NUT_OR_SEED_KEYS = new Set([
  "walnut",
  "pecan",
  "almond",
  "peanut",
  "cashew",
  "pistachio",
  "hazelnut",
  "pine-nut",
  "macadamia-nut",
  "sesame-seed",
  "pumpkin-seed",
  "sunflower-seed",
  "chia-seed",
  "flax-seed",
]);

function formatTitle(value: string): string {
  return value
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[a-z]/i, (c) => c.toLocaleUpperCase("en")))
    .join(" ");
}

function emptyModifiers(): ExtractedModifiers {
  return {
    quality: [],
    size: [],
    temperature: [],
    preparation: [],
    technique: [],
    specification: [],
    form: [],
  };
}

function inferRootRole(
  groupKey: string,
  rootFood: string,
  roleResolver: (groupKey: string, name: string) => IngredientRole,
): IngredientRole {
  return lookupUsdaRole(groupKey) ?? roleResolver(groupKey, rootFood);
}

/**
 * Compositional head-noun + orthogonal modifier decomposer.
 *
 * Instead of enumerating the Cartesian product of quality × size × prep × form × food,
 * peels orthogonal non-identity modifiers in any order and validates each peel against
 * the resolved root food's culinary role so protected identities can never falsely merge.
 */
export function decomposeIngredientPhrase(
  cleanedPhrase: string,
  options: {
    resolveDirectRule: ExactRuleResolver;
    toFallbackKey: KeyFormatter;
    formatDisplay: (value: string) => string;
    inferRole: (groupKey: string, name: string) => IngredientRole;
  },
): CompositionalMatch | null {
  const { resolveDirectRule, toFallbackKey, formatDisplay, inferRole } = options;

  let current = cleanedPhrase
    .replace(/,\s*/g, " ")
    .replace(FRENCH_OR_SPANISH_DE_ARTICLE, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!current) return null;

  const mods = emptyModifiers();
  const appliedKinds: string[] = [];

  const tryMatchRoot = (
    candidate: string,
  ): {
    groupKey: string;
    groupLabel: string;
    confidence: MatchConfidence;
    distinctions: IngredientDistinction[];
    matchedVia: CompositionalMatch["matchedVia"];
  } | null => {
    const direct = resolveDirectRule(candidate);
    if (direct) {
      return { ...direct, matchedVia: "explicit-rule" };
    }

    // Try exact OpenFoodFacts lookup, then singularized English head noun,
    // then Romance plural-agreement singularization (e.g. "poivrons rouges" -> "poivron rouge").
    const offCandidates = [candidate];
    const words = candidate.split(" ").filter(Boolean);
    if (words.length >= 1) {
      const stripS = (w: string) =>
        w.length > 3 && w.endsWith("s") && !/(?:ss|us|is|os)$/.test(w)
          ? w.slice(0, -1)
          : w;
      const lastSingular = [
        ...words.slice(0, -1),
        stripS(words[words.length - 1]),
      ].join(" ");
      if (lastSingular !== candidate) offCandidates.push(lastSingular);
      if (words.length >= 2) {
        const allSingular = words.map(stripS).join(" ");
        if (allSingular !== candidate && allSingular !== lastSingular) {
          offCandidates.push(allSingular);
        }
      }
    }

    for (const offCandidate of offCandidates) {
      const offHit = lookupOpenFoodFactsSynonym(offCandidate);
      if (offHit) {
        return {
          groupKey: offHit.groupKey,
          groupLabel: formatDisplay(offHit.groupLabel),
          confidence: "suggested",
          distinctions: [],
          matchedVia: "openfoodfacts-synonym",
        };
      }
    }

    const key = toFallbackKey(candidate);
    if (key && hasUsdaFood(key)) {
      return {
        groupKey: key,
        groupLabel: formatDisplay(candidate),
        confidence: "confirmed",
        distinctions: [],
        matchedVia: "usda-catalog",
      };
    }

    // Germanic/Dutch compound-noun fallback (e.g. "Zitronensaft" -> "lemon juice",
    // "Erdnussbutter" -> "peanut butter", "Ingwerpulver" -> "ground ginger")
    const compoundCandidates = expandGermanicCompoundCandidates(candidate);
    for (const expanded of compoundCandidates) {
      const expandedDirect = resolveDirectRule(expanded);
      if (expandedDirect) {
        return {
          ...expandedDirect,
          confidence: "suggested",
          matchedVia: "openfoodfacts-synonym",
        };
      }
      const expandedKey = toFallbackKey(expanded);
      if (expandedKey && hasUsdaFood(expandedKey)) {
        return {
          groupKey: expandedKey,
          groupLabel: formatDisplay(expanded),
          confidence: "suggested",
          distinctions: [],
          matchedVia: "usda-catalog",
        };
      }
    }

    return null;
  };

  // Validate that every peeled modifier category is safe for the resolved root food.
  const isPeelSafeForRoot = (
    groupKey: string,
    rootFood: string,
  ): boolean => {
    const role = inferRootRole(groupKey, rootFood, inferRole);
    for (const kind of appliedKinds) {
      if (kind === "temperature" && !TEMPERATURE_ALLOWED_ROLES.has(role)) return false;
      if (kind === "butchery" && !BUTCHERY_ALLOWED_ROLES.has(role)) return false;
      if (kind === "sodium" && !SODIUM_ALLOWED_ROLES.has(role)) return false;
      if (kind === "dairy" && !DAIRY_ALLOWED_ROLES.has(role)) return false;
      if (kind === "flour" && !FLOUR_ALLOWED_ROLES.has(role)) return false;
      if (kind === "wine" && !WINE_KEYS.has(groupKey)) return false;
      if (kind === "grain-state" && !GRAIN_STATE_ALLOWED_ROLES.has(role)) return false;
      if (kind === "prep" && !PREP_ALLOWED_ROLES.has(role)) return false;
      if (kind === "technique" && !NUT_OR_SEED_KEYS.has(groupKey) && role !== "aromatics") {
        return false;
      }
      if (kind === "form" && role !== "aromatics" && role !== "protein" && role !== "flavor-mixin") {
        return false;
      }
    }
    return true;
  };

  // Direct OpenFoodFacts / USDA match without any peeling
  const initialHit = tryMatchRoot(current);
  if (initialHit) {
    return {
      rootFood: current,
      ...initialHit,
      extractedModifiers: mods,
    };
  }

  for (let pass = 0; pass < 6; pass += 1) {
    if (PROTECTED_LEADING_MODIFIER.test(current)) break;

    let peeled = false;
    let match: RegExpMatchArray | null = null;

    if ((match = current.match(QUALITY_MODIFIERS))) {
      mods.quality.push(current.slice(0, current.length - match[1].length).trim());
      appliedKinds.push("quality");
      current = match[1].trim();
      peeled = true;
    } else if ((match = current.match(SIZE_MODIFIERS))) {
      mods.size.push(current.slice(0, current.length - match[1].length).trim());
      appliedKinds.push("size");
      current = match[1].trim();
      peeled = true;
    } else if ((match = current.match(TEMPERATURE_MODIFIERS))) {
      mods.temperature.push(current.slice(0, current.length - match[1].length).trim());
      appliedKinds.push("temperature");
      current = match[1].trim();
      peeled = true;
    } else if ((match = current.match(BUTCHERY_SPEC_MODIFIERS))) {
      mods.specification.push(current.slice(0, current.length - match[1].length).trim());
      appliedKinds.push("butchery");
      current = match[1].trim();
      peeled = true;
    } else if ((match = current.match(SODIUM_SPEC_MODIFIERS))) {
      mods.specification.push(current.slice(0, current.length - match[1].length).trim());
      appliedKinds.push("sodium");
      current = match[1].trim();
      peeled = true;
    } else if ((match = current.match(DAIRY_SPEC_MODIFIERS))) {
      mods.specification.push(current.slice(0, current.length - match[1].length).trim());
      appliedKinds.push("dairy");
      current = match[1].trim();
      peeled = true;
    } else if ((match = current.match(FLOUR_SPEC_MODIFIERS))) {
      mods.specification.push(current.slice(0, current.length - match[1].length).trim());
      appliedKinds.push("flour");
      current = match[1].trim();
      peeled = true;
    } else if ((match = current.match(WINE_STYLE_MODIFIERS))) {
      mods.specification.push("dry");
      appliedKinds.push("wine");
      current = match[1].trim();
      peeled = true;
    } else if ((match = current.match(GRAIN_STATE_MODIFIERS))) {
      mods.preparation.push(current.slice(0, current.length - match[1].length).trim());
      appliedKinds.push("grain-state");
      current = match[1].trim();
      peeled = true;
    } else if ((match = current.match(TECHNIQUE_MODIFIERS))) {
      mods.technique.push(match[1].toLowerCase());
      appliedKinds.push("technique");
      current = match[2].trim();
      peeled = true;
    } else if ((match = current.match(PREP_MODIFIERS))) {
      mods.preparation.push(current.slice(0, current.length - match[1].length).trim());
      appliedKinds.push("prep");
      current = match[1].trim();
      peeled = true;
    } else if ((match = current.match(TRAILING_FORM_NOUN))) {
      const head = match[1].trim();
      // Only peel a trailing form noun if the preceding head has at least 1 word >= 3 chars.
      if (head.length >= 3) {
        mods.form.push(match[2].toLowerCase());
        appliedKinds.push("form");
        current = head;
        peeled = true;
      }
    }

    if (!peeled || !current) break;

    const hit = tryMatchRoot(current);
    if (hit && isPeelSafeForRoot(hit.groupKey, current)) {
      const autoDistinctions: IngredientDistinction[] = [...hit.distinctions];
      for (const tech of mods.technique) {
        autoDistinctions.push({
          key: tech,
          label: formatTitle(tech),
          kind: "technique",
        });
      }
      const forceSuggested =
        mods.technique.length > 0 ||
        (NUT_OR_SEED_KEYS.has(hit.groupKey) &&
          (mods.preparation.length > 0 || mods.specification.length > 0));

      return {
        rootFood: current,
        groupKey: hit.groupKey,
        groupLabel: hit.groupLabel,
        confidence: forceSuggested ? "suggested" : hit.confidence,
        distinctions: autoDistinctions,
        extractedModifiers: mods,
        matchedVia: hit.matchedVia,
      };
    }
  }

  return null;
}
