import * as cheerio from "cheerio";
import { IngestionError } from "./errors";

const MAX_JSON_NODES = 10_000;
const MAX_INGREDIENTS = 300;
const MAX_INGREDIENT_LENGTH = 1_000;
const MAX_TITLE_LENGTH = 300;

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  deg: "°",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  gt: ">",
  ldquo: "“",
  lsquo: "‘",
  lt: "<",
  mdash: "—",
  nbsp: " ",
  ndash: "–",
  quot: '"',
  rdquo: "”",
  rsquo: "’",
};

function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (entity, body: string) => {
    if (body.startsWith("#")) {
      const codePoint = body.toLowerCase().startsWith("#x")
        ? Number.parseInt(body.slice(2), 16)
        : Number.parseInt(body.slice(1), 10);
      return Number.isInteger(codePoint) &&
        codePoint >= 0 &&
        codePoint <= 0x10ffff &&
        !(codePoint >= 0xd800 && codePoint <= 0xdfff)
        ? String.fromCodePoint(codePoint)
        : entity;
    }
    return NAMED_HTML_ENTITIES[body.toLowerCase()] ?? entity;
  });
}

function sanitizeJsonControlChars(source: string): string {
  let result = "";
  let inString = false;
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const code = source.charCodeAt(index);

    if (inString) {
      if (escaped) {
        result += char;
        escaped = false;
      } else if (char === "\\") {
        result += char;
        escaped = true;
      } else if (char === '"') {
        result += char;
        inString = false;
      } else if (code < 0x20) {
        result += char === "\n" || char === "\r" || char === "\t" ? " " : "";
      } else {
        result += char;
      }
    } else {
      if (char === '"') inString = true;
      result += char;
    }
  }

  return result;
}

function parseJsonLd(source: string): unknown {
  try {
    return JSON.parse(source);
  } catch {
    return JSON.parse(sanitizeJsonControlChars(source));
  }
}

type JsonObject = Record<string, unknown>;

export type StructuredRecipe = {
  title: string;
  servings?: string;
  ingredientLines: string[];
};

export type StructuredRecipeExtraction = {
  recipe: StructuredRecipe;
  warnings: string[];
};

function hasRecipeType(value: unknown): boolean {
  const types = Array.isArray(value) ? value : [value];
  return types.some((type) => {
    if (typeof type !== "string") return false;
    const terminalType = type.trim().replace(/\/+$/, "").split(/[\/#]/).at(-1);
    return terminalType?.toLowerCase() === "recipe";
  });
}

function findRecipeObjects(root: unknown): JsonObject[] {
  const found: JsonObject[] = [];
  const pending: unknown[] = [root];
  const seen = new Set<object>();
  let visited = 0;

  while (pending.length && visited < MAX_JSON_NODES) {
    const value = pending.pop();
    if (!value || typeof value !== "object" || seen.has(value)) continue;
    seen.add(value);
    visited += 1;

    if (Array.isArray(value)) {
      pending.push(...value);
      continue;
    }

    const object = value as JsonObject;
    if (hasRecipeType(object["@type"])) found.push(object);
    pending.push(...Object.values(object));
  }

  return found;
}

function readIngredientLines(recipe: JsonObject): string[] {
  const raw = recipe.recipeIngredient ?? recipe.ingredients;
  if (!Array.isArray(raw)) return [];

  const lines = raw
    .filter((value): value is string => typeof value === "string")
    .map(decodeHtmlEntities);
  if (
    lines.length > MAX_INGREDIENTS ||
    lines.some((line) => line.length > MAX_INGREDIENT_LENGTH)
  ) {
    throw new IngestionError("RESPONSE_TOO_LARGE");
  }

  return lines.filter((line) => line.trim().length > 0);
}

function readServings(value: unknown): string | undefined {
  if (typeof value === "string" || typeof value === "number") {
    return decodeHtmlEntities(String(value)).trim() || undefined;
  }
  if (Array.isArray(value)) {
    const servings = value
      .filter((item): item is string | number =>
        typeof item === "string" || typeof item === "number",
      )
      .map((item) => decodeHtmlEntities(String(item)).trim())
      .filter(Boolean);
    return servings.length ? servings.join(" / ") : undefined;
  }
  return undefined;
}

function toStructuredRecipe(value: JsonObject): StructuredRecipe | null {
  const ingredientLines = readIngredientLines(value);
  if (ingredientLines.length < 2) return null;

  const rawTitle =
    typeof value.name === "string" ? decodeHtmlEntities(value.name).trim() : "";
  if (rawTitle.length > MAX_TITLE_LENGTH) {
    throw new IngestionError("RESPONSE_TOO_LARGE");
  }

  return {
    title: rawTitle || "Untitled imported recipe",
    servings: readServings(value.recipeYield),
    ingredientLines,
  };
}

function isRecipeItemType(itemType: string | undefined): boolean {
  if (!itemType) return false;
  return itemType
    .trim()
    .split(/\s+/)
    .some((token) => /^https?:\/\/schema\.org\/recipe\/?$/i.test(token));
}

function extractMicrodataRecipes($: cheerio.CheerioAPI): StructuredRecipe[] {
  const candidates: StructuredRecipe[] = [];

  $("[itemscope][itemtype]").each((_index, scopeElement) => {
    if (!isRecipeItemType($(scopeElement).attr("itemtype"))) return;

    const ingredientLines: string[] = [];
    const servingsList: string[] = [];
    let title = "";

    $(scopeElement)
      .find("[itemprop]")
      .each((_propIndex, propElement) => {
        const nearestScope = $(propElement).parent().closest("[itemscope]")[0];
        if (nearestScope && nearestScope !== scopeElement) return;

        const props = ($(propElement).attr("itemprop") ?? "")
          .trim()
          .split(/\s+/)
          .map((prop) => prop.toLowerCase());
        const rawValue =
          $(propElement).attr("content") ??
          $(propElement).text().replace(/\s+/g, " ");
        const value = decodeHtmlEntities(rawValue).trim();
        if (!value) return;

        if (props.includes("recipeingredient") || props.includes("ingredients")) {
          if (value.length > MAX_INGREDIENT_LENGTH) {
            throw new IngestionError("RESPONSE_TOO_LARGE");
          }
          ingredientLines.push(value);
          if (ingredientLines.length > MAX_INGREDIENTS) {
            throw new IngestionError("RESPONSE_TOO_LARGE");
          }
        } else if (props.includes("name") && !title) {
          if (value.length > MAX_TITLE_LENGTH) {
            throw new IngestionError("RESPONSE_TOO_LARGE");
          }
          title = value;
        } else if (props.includes("recipeyield")) {
          servingsList.push(value);
        }
      });

    if (ingredientLines.length >= 2) {
      candidates.push({
        title: title || "Untitled imported recipe",
        servings: servingsList.length ? servingsList.join(" / ") : undefined,
        ingredientLines,
      });
    }
  });

  return candidates;
}

function isRdfaRecipeType(typeofAttr: string | undefined): boolean {
  if (!typeofAttr) return false;
  return typeofAttr
    .trim()
    .split(/\s+/)
    .some((token) => {
      const terminal = token.replace(/\/+$/, "").split(/[\/#:]/).at(-1);
      return terminal?.toLowerCase() === "recipe";
    });
}

function extractRdfaRecipes($: cheerio.CheerioAPI): StructuredRecipe[] {
  const candidates: StructuredRecipe[] = [];

  $("[typeof]").each((_index, scopeElement) => {
    if (!isRdfaRecipeType($(scopeElement).attr("typeof"))) return;

    const ingredientLines: string[] = [];
    const servingsList: string[] = [];
    let title = "";

    $(scopeElement)
      .find("[property]")
      .each((_propIndex, propElement) => {
        const nearestScope = $(propElement).parent().closest("[typeof]")[0];
        if (nearestScope && nearestScope !== scopeElement) return;

        const props = ($(propElement).attr("property") ?? "")
          .trim()
          .split(/\s+/)
          .map((prop) => prop.split(/[\/#:]/).at(-1)?.toLowerCase() ?? "");
        const rawValue =
          $(propElement).attr("content") ??
          $(propElement).text().replace(/\s+/g, " ");
        const value = decodeHtmlEntities(rawValue).trim();
        if (!value) return;

        if (props.includes("recipeingredient") || props.includes("ingredients")) {
          if (value.length > MAX_INGREDIENT_LENGTH) {
            throw new IngestionError("RESPONSE_TOO_LARGE");
          }
          ingredientLines.push(value);
          if (ingredientLines.length > MAX_INGREDIENTS) {
            throw new IngestionError("RESPONSE_TOO_LARGE");
          }
        } else if (props.includes("name") && !title) {
          if (value.length > MAX_TITLE_LENGTH) {
            throw new IngestionError("RESPONSE_TOO_LARGE");
          }
          title = value;
        } else if (props.includes("recipeyield")) {
          servingsList.push(value);
        }
      });

    if (ingredientLines.length >= 2) {
      candidates.push({
        title: title || "Untitled imported recipe",
        servings: servingsList.length ? servingsList.join(" / ") : undefined,
        ingredientLines,
      });
    }
  });

  return candidates;
}

function extractHRecipeMicroformats($: cheerio.CheerioAPI): StructuredRecipe[] {
  const candidates: StructuredRecipe[] = [];

  $(".h-recipe, .hrecipe").each((_index, root) => {
    const ingredientLines: string[] = [];
    $(root)
      .find(".p-ingredient, .ingredient")
      .each((_i, el) => {
        const value = decodeHtmlEntities($(el).text().replace(/\s+/g, " ")).trim();
        if (!value) return;
        if (value.length > MAX_INGREDIENT_LENGTH) {
          throw new IngestionError("RESPONSE_TOO_LARGE");
        }
        ingredientLines.push(value);
        if (ingredientLines.length > MAX_INGREDIENTS) {
          throw new IngestionError("RESPONSE_TOO_LARGE");
        }
      });

    if (ingredientLines.length < 2) return;

    const rawTitle = decodeHtmlEntities(
      $(root).find(".p-name, .fn").first().text().replace(/\s+/g, " "),
    ).trim();
    if (rawTitle.length > MAX_TITLE_LENGTH) {
      throw new IngestionError("RESPONSE_TOO_LARGE");
    }
    const rawYield = decodeHtmlEntities(
      $(root).find(".p-yield, .yield").first().text().replace(/\s+/g, " "),
    ).trim();

    candidates.push({
      title: rawTitle || "Untitled imported recipe",
      servings: rawYield || undefined,
      ingredientLines,
    });
  });

  return candidates;
}

const INGREDIENTS_HEADING_PATTERN =
  /^(?:ingredients|ingr[eé]dients|ingredi[eë]nten|zutaten|ingredientes|ingredienti|材料)\b[:\s]*$/i;
const STOP_SECTION_HEADING_PATTERN =
  /^(?:instructions?|directions?|method|steps?|preparation|pr[eé]paration|zubereitung|preparaci[oó]n|procedimento|bereiding(?:swijze)?|作り方|手順|notes?|nutrition|equipment|tools|tips?)\b/i;
const SUBSECTION_HEADING_PATTERN =
  /^(?:for\s+the\s+|for\s+|to\s+serve|f[üu]r\s+(?:die|den|das)\s+|zum\s+(?:servieren|garnieren|anrichten|braten|abschmecken)|pour\s+(?:la|le|les|l['’]|servir|garnir)|para\s+(?:la|el|los|las|servir|decorar)|per\s+(?:la|il|lo|i|gli|le|servire|guarnire)|voor\s+(?:de|het)\s+|sauces?|so[ßs]en?|marinades?|dressings?|fillings?|f[üu]llung|frostings?|glazes?|toppings?|garnish(?:es)?|garnitur|dough|teig|p[âa]te|crust|batter|broths?|br[üu]he|bouillon|caldo|brodo|base|rubs?|seasonings?|tare|aromatics?|noodles?|スープ|たれ|タレ|具材|トッピング|下味|仕上げ|ソース|だし|出汁)/i;
const QUANTITY_OR_UNIT_SIGNAL =
  /(?:^|\s)(?:\d|[¼½¾⅓⅔⅛⅜⅝⅞])|\b(?:cups?|tbsp|tsp|tablespoons?|teaspoons?|oz|lbs?|grams?|kg|ml|cl|dl|pinch|cloves?|bunch|handful|el|tl|c\.\s*à\s*[sc]\.?|大さじ|小さじ)\b/i;

function looksLikeIngredientListItem(text: string, linkCount: number): boolean {
  if (!text || text.length > 220) return false;
  // Navigation / related-post list items are almost entirely links.
  if (linkCount > 0 && text.length < 40 && !QUANTITY_OR_UNIT_SIGNAL.test(text)) {
    return false;
  }
  if (QUANTITY_OR_UNIT_SIGNAL.test(text)) return true;
  // Allow short unquantified staple lines ("Salt and pepper to taste", "Fresh basil").
  const wordCount = text.split(/\s+/).length;
  return wordCount <= 6 && !/[?!]$/.test(text);
}

function extractSemanticHtmlFallback($: cheerio.CheerioAPI): StructuredRecipe[] {
  const candidates: StructuredRecipe[] = [];

  $("h1, h2, h3, h4, h5, h6, strong, p").each((_index, headingEl) => {
    if ($(headingEl).closest("nav, header, footer, aside").length > 0) return;
    const headingText = decodeHtmlEntities(
      $(headingEl).text().replace(/\s+/g, " "),
    ).trim();
    if (!headingText || headingText.length > 40) return;
    if (!INGREDIENTS_HEADING_PATTERN.test(headingText)) return;

    const ingredientLines: string[] = [];
    let plausibleCount = 0;

    // Walk following siblings (or if heading is wrapped in a container div, walk its parent's siblings).
    let cursor = $(headingEl).next();
    if (!cursor.length && $(headingEl).parent().children().length === 1) {
      cursor = $(headingEl).parent().next();
    }

    const headingTag = $(headingEl).prop("tagName")?.toLowerCase() ?? "";
    const headingLevel = /^h([1-6])$/.test(headingTag)
      ? Number(headingTag[1])
      : 2;

    let stepsWalked = 0;
    while (cursor.length && stepsWalked < 16) {
      stepsWalked += 1;
      const tag = cursor.prop("tagName")?.toLowerCase() ?? "";

      if (tag === "ul" || tag === "ol") {
        cursor.find("> li").each((_liIdx, li) => {
          const text = decodeHtmlEntities($(li).text().replace(/\s+/g, " ")).trim();
          if (!text || text.length > 220) return;
          const linkCount = $(li).find("a").length;
          if (looksLikeIngredientListItem(text, linkCount)) {
            plausibleCount += 1;
          }
          ingredientLines.push(text);
          if (ingredientLines.length > MAX_INGREDIENTS) {
            throw new IngestionError("RESPONSE_TOO_LARGE");
          }
        });
      } else if (/^h([1-6])$/.test(tag)) {
        const subLevel = Number(tag[1]);
        const subText = decodeHtmlEntities(cursor.text().replace(/\s+/g, " ")).trim();
        if (STOP_SECTION_HEADING_PATTERN.test(subText)) {
          break;
        }
        const nextTag = cursor.next().prop("tagName")?.toLowerCase() ?? "";
        const isValidNestedSubheading =
          subLevel > headingLevel &&
          subText.length <= 60 &&
          (nextTag === "ul" || nextTag === "ol");
        if (!SUBSECTION_HEADING_PATTERN.test(subText) && !isValidNestedSubheading) {
          break;
        }
      } else {
        const blockText = decodeHtmlEntities(cursor.text().replace(/\s+/g, " ")).trim();
        if (STOP_SECTION_HEADING_PATTERN.test(blockText)) break;
        // Look inside wrapper divs that contain an ingredient <ul>/<ol>.
        const nestedLists = cursor.find("ul, ol");
        if (nestedLists.length > 0 && nestedLists.length <= 4 && ingredientLines.length === 0) {
          nestedLists.each((_listIdx, listEl) => {
            $(listEl)
              .find("> li")
              .each((_liIdx, li) => {
                const text = decodeHtmlEntities($(li).text().replace(/\s+/g, " ")).trim();
                if (!text || text.length > 220) return;
                const linkCount = $(li).find("a").length;
                if (looksLikeIngredientListItem(text, linkCount)) {
                  plausibleCount += 1;
                }
                ingredientLines.push(text);
                if (ingredientLines.length > MAX_INGREDIENTS) {
                  throw new IngestionError("RESPONSE_TOO_LARGE");
                }
              });
          });
          break;
        }
      }

      cursor = cursor.next();
    }

    if (
      ingredientLines.length >= 3 &&
      plausibleCount / ingredientLines.length >= 0.5
    ) {
      const h1Title = decodeHtmlEntities($("h1").first().text().replace(/\s+/g, " ")).trim();
      const docTitle = decodeHtmlEntities($("title").first().text().replace(/\s+/g, " "))
        .split(/\s+[|–—-]\s+/)[0]
        ?.trim();
      const rawTitle = (h1Title || docTitle || "Untitled imported recipe").slice(
        0,
        MAX_TITLE_LENGTH,
      );
      candidates.push({
        title: rawTitle,
        ingredientLines,
      });
    }
  });

  return candidates;
}

export function extractStructuredRecipe(html: string): StructuredRecipeExtraction {
  const $ = cheerio.load(html);
  const candidates: StructuredRecipe[] = [];
  let usedHtmlFallback = false;

  $('script[type="application/ld+json"]').each((_index, element) => {
    const source = $(element).html();
    if (!source) return;

    let parsed: unknown;
    try {
      parsed = parseJsonLd(source);
    } catch {
      return;
    }

    for (const recipeObject of findRecipeObjects(parsed)) {
      const recipe = toStructuredRecipe(recipeObject);
      if (recipe) candidates.push(recipe);
    }
  });

  if (!candidates.length) {
    candidates.push(...extractMicrodataRecipes($));
  }

  if (!candidates.length) {
    candidates.push(...extractRdfaRecipes($));
  }

  if (!candidates.length) {
    candidates.push(...extractHRecipeMicroformats($));
  }

  if (!candidates.length) {
    candidates.push(...extractSemanticHtmlFallback($));
    if (candidates.length) usedHtmlFallback = true;
  }

  if (!candidates.length) throw new IngestionError("RECIPE_NOT_FOUND");

  // Some pages embed related recipes alongside the primary one. Choosing the
  // most complete candidate is deterministic, and the review screen still
  // makes every selected field correctable before it enters the comparison.
  candidates.sort((a, b) => b.ingredientLines.length - a.ingredientLines.length);
  const warnings: string[] = [];
  if (usedHtmlFallback) {
    warnings.push(
      "Extracted from page HTML headings (no Schema.org metadata found) — review ingredients carefully.",
    );
  }
  if (candidates.length > 1) {
    warnings.push(
      "Multiple structured recipes were found; the most complete one was selected.",
    );
  }
  return {
    recipe: candidates[0],
    warnings,
  };
}
