import { expect, it } from "vitest";
import { importRecipeFromUrl } from "./import-recipe";
import type { RequestPage, ResolveTarget } from "./fetch-public-html";

it("turns fetched JSON-LD into an editable recipe draft", async () => {
  const resolveTarget: ResolveTarget = async (url) => ({
    url: new URL(url),
    address: "93.184.216.34",
    family: 4,
  });
  const requestPage: RequestPage = async () => ({
    status: 200,
    contentType: "text/html",
    body: `
      <script type="application/ld+json">
        {
          "@context":"https://schema.org",
          "@type":"Recipe",
          "name":"Fixture soup",
          "recipeYield":"4 bowls",
          "recipeIngredient":["1 onion","2 carrots","1 litre stock"]
        }
      </script>`,
  });

  await expect(
    importRecipeFromUrl("https://www.fixture.example/soup", {
      resolveTarget,
      requestPage,
    }),
  ).resolves.toEqual({
    title: "Fixture soup",
    sourceLabel: "fixture.example",
    sourceUrl: "https://www.fixture.example/soup",
    servings: "4 bowls",
    ingredientLines: ["1 onion", "2 carrots", "1 litre stock"],
    warnings: [],
  });
});

