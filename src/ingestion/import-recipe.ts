import { extractStructuredRecipe } from "./extract-json-ld";
import { fetchPublicHtml, type FetchPublicHtmlOptions } from "./fetch-public-html";
import type { ExtractedRecipe } from "./types";

export async function importRecipeFromUrl(
  submittedUrl: string,
  options: FetchPublicHtmlOptions = {},
): Promise<ExtractedRecipe> {
  const fetched = await fetchPublicHtml(submittedUrl, options);
  const extracted = extractStructuredRecipe(fetched.html);
  const finalUrl = new URL(fetched.finalUrl);
  const sourceLabel = finalUrl.hostname.replace(/^www\./i, "");

  return {
    ...extracted.recipe,
    sourceLabel,
    sourceUrl: fetched.finalUrl,
    warnings: extracted.warnings,
  };
}

