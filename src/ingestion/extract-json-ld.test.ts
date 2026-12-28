import { describe, expect, it } from "vitest";
import { extractStructuredRecipe } from "./extract-json-ld";

describe("extractStructuredRecipe", () => {
  it("extracts a Recipe from a JSON-LD graph and preserves ingredient wording", () => {
    const html = `
      <html><head>
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@graph": [
              {"@type": "WebPage", "name": "Example"},
              {
                "@type": ["Thing", "Recipe"],
                "name": "Brown Butter Cookies",
                "recipeYield": ["12 cookies", "6 servings"],
                "recipeIngredient": [
                  " 225 g unsalted butter ",
                  "200 g brown sugar",
                  "1 large egg"
                ]
              }
            ]
          }
        </script>
      </head></html>`;

    expect(extractStructuredRecipe(html)).toEqual({
      recipe: {
        title: "Brown Butter Cookies",
        servings: "12 cookies / 6 servings",
        ingredientLines: [
          " 225 g unsalted butter ",
          "200 g brown sugar",
          "1 large egg",
        ],
      },
      warnings: [],
    });
  });

  it("ignores malformed JSON-LD and chooses the most complete recipe", () => {
    const html = `
      <script type="application/ld+json">{not json}</script>
      <script type="application/ld+json">
        [
          {"@type":"Recipe","name":"Short","recipeIngredient":["A","B"]},
          {"@type":"Recipe","name":"Complete","recipeIngredient":["A","B","C"]}
        ]
      </script>`;

    const result = extractStructuredRecipe(html);
    expect(result.recipe.title).toBe("Complete");
    expect(result.warnings).toEqual([
      "Multiple structured recipes were found; the most complete one was selected.",
    ]);
  });

  it("fails clearly when no usable structured recipe exists", () => {
    expect(() =>
      extractStructuredRecipe(
        '<script type="application/ld+json">{"@type":"Article"}</script>',
      ),
    ).toThrow(expect.objectContaining({ code: "RECIPE_NOT_FOUND" }));
  });

  it("decodes HTML entities in extracted title, servings, and ingredient lines", () => {
    const html = `
      <script type="application/ld+json">
        {
          "@type": "Recipe",
          "name": "Mac &amp; Cheese &#39;Classic&#39;",
          "recipeYield": "4 &ndash; 6 servings",
          "recipeIngredient": [
            "1&frac12; cups butter, melted &amp; cooled",
            "2 cups cheddar"
          ]
        }
      </script>`;

    expect(extractStructuredRecipe(html)).toEqual({
      recipe: {
        title: "Mac & Cheese 'Classic'",
        servings: "4 – 6 servings",
        ingredientLines: [
          "1½ cups butter, melted & cooled",
          "2 cups cheddar",
        ],
      },
      warnings: [],
    });
  });

  it("recovers JSON-LD containing raw newlines inside string literals", () => {
    const html = `
      <script type="application/ld+json">
        {
          "@type": "Recipe",
          "name": "Line-wrapped\nSoup",
          "recipeIngredient": [
            "1 yellow\nonion",
            "2 cups broth"
          ]
        }
      </script>`;

    expect(extractStructuredRecipe(html).recipe).toEqual({
      title: "Line-wrapped Soup",
      servings: undefined,
      ingredientLines: ["1 yellow onion", "2 cups broth"],
    });
  });

  it("falls back to Schema.org Microdata when JSON-LD is absent without mixing nested scopes", () => {
    const html = `
      <article itemscope itemtype="https://schema.org/Recipe">
        <span itemprop="author" itemscope itemtype="https://schema.org/Person">
          <span itemprop="name">Chef Author</span>
        </span>
        <h1 itemprop="name">Tomato &amp; Basil Pasta</h1>
        <meta itemprop="recipeYield" content="4 servings" />
        <ul>
          <li itemprop="recipeIngredient">400 g spaghetti</li>
          <li itemprop="recipeIngredient">2 cloves of garlic</li>
        </ul>
      </article>`;

    expect(extractStructuredRecipe(html)).toEqual({
      recipe: {
        title: "Tomato & Basil Pasta",
        servings: "4 servings",
        ingredientLines: ["400 g spaghetti", "2 cloves of garlic"],
      },
      warnings: [],
    });
  });

  it("prefers JSON-LD over Microdata when both are present", () => {
    const html = `
      <script type="application/ld+json">
        {"@type":"Recipe","name":"JSON-LD Recipe","recipeIngredient":["1 cup flour","1 cup milk"]}
      </script>
      <div itemscope itemtype="http://schema.org/Recipe">
        <span itemprop="name">Microdata Recipe</span>
        <span itemprop="recipeIngredient">1 onion</span>
        <span itemprop="recipeIngredient">2 carrots</span>
        <span itemprop="recipeIngredient">3 stalks celery</span>
      </div>`;

    expect(extractStructuredRecipe(html).recipe.title).toBe("JSON-LD Recipe");
  });

  it("extracts Schema.org RDFa recipes when JSON-LD and Microdata are absent", () => {
    const html = `
      <div vocab="https://schema.org/" typeof="Recipe">
        <span property="author" typeof="Person">
          <span property="name">Not The Title</span>
        </span>
        <h1 property="name">Ratatouille</h1>
        <span property="recipeYield">6 servings</span>
        <ul>
          <li property="recipeIngredient">2 courgettes</li>
          <li property="recipeIngredient">1 aubergine</li>
          <li property="recipeIngredient">3 tbsp olive oil</li>
        </ul>
      </div>`;

    expect(extractStructuredRecipe(html)).toEqual({
      recipe: {
        title: "Ratatouille",
        servings: "6 servings",
        ingredientLines: ["2 courgettes", "1 aubergine", "3 tbsp olive oil"],
      },
      warnings: [],
    });
  });

  it("extracts h-recipe microformats when Schema.org metadata is absent", () => {
    const html = `
      <section class="h-recipe">
        <h2 class="p-name">Simple Vinaigrette</h2>
        <span class="p-yield">1 cup</span>
        <ul>
          <li class="p-ingredient">3/4 cup olive oil</li>
          <li class="p-ingredient">1/4 cup red wine vinegar</li>
          <li class="p-ingredient">1 tsp Dijon mustard</li>
        </ul>
      </section>`;

    expect(extractStructuredRecipe(html)).toEqual({
      recipe: {
        title: "Simple Vinaigrette",
        servings: "1 cup",
        ingredientLines: [
          "3/4 cup olive oil",
          "1/4 cup red wine vinegar",
          "1 tsp Dijon mustard",
        ],
      },
      warnings: [],
    });
  });

  it("falls back conservatively to semantic Ingredients headings + lists (including subsections) with a review warning", () => {
    const html = `
      <html>
        <head><title>Weeknight Ramen | Home Blog</title></head>
        <body>
          <nav><ul><li><a href="/">Home</a></li><li><a href="/about">About</a></li></ul></nav>
          <main>
            <h1>Weeknight Ramen</h1>
            <h2>Ingredients</h2>
            <h3>For the broth</h3>
            <ul>
              <li>4 cups chicken stock</li>
              <li>2 tbsp soy sauce</li>
              <li>1 tbsp mirin</li>
            </ul>
            <h3>For the toppings</h3>
            <ul>
              <li>2 large eggs</li>
              <li>2 scallions, sliced</li>
            </ul>
            <h2>Instructions</h2>
            <ol>
              <li>Simmer broth for 10 minutes.</li>
            </ol>
          </main>
        </body>
      </html>`;

    expect(extractStructuredRecipe(html)).toEqual({
      recipe: {
        title: "Weeknight Ramen",
        ingredientLines: [
          "4 cups chicken stock",
          "2 tbsp soy sauce",
          "1 tbsp mirin",
          "2 large eggs",
          "2 scallions, sliced",
        ],
      },
      warnings: [
        "Extracted from page HTML headings (no Schema.org metadata found) — review ingredients carefully.",
      ],
    });
  });

  it("rejects non-recipe pages with navigation or prose lists even if an Ingredients word appears", () => {
    const html = `
      <html><body>
        <nav><h2>Ingredients</h2><ul><li><a href="/a">Browse A</a></li><li><a href="/b">Browse B</a></li><li><a href="/c">Browse C</a></li></ul></nav>
        <article>
          <h2>Ingredients</h2>
          <ul>
            <li><a href="/post-1">Why seasonal cooking matters for local farmers everywhere</a></li>
            <li><a href="/post-2">Read our complete editorial manifesto about grocery stores today?</a></li>
            <li><a href="/post-3">Subscribe to our weekly newsletter for more cooking stories!</a></li>
          </ul>
        </article>
      </body></html>`;

    expect(() => extractStructuredRecipe(html)).toThrow(
      expect.objectContaining({ code: "RECIPE_NOT_FOUND" }),
    );
  });

  it("extracts non-English semantic HTML headings with multilingual & nested subsection headings", () => {
    const html = `
      <html><body>
        <h1>Miso Ramen</h1>
        <h2>Zutaten</h2>
        <h3>Für die Brühe</h3>
        <ul>
          <li>1 l Hühnerbrühe</li>
          <li>2 EL Sojasauce</li>
        </ul>
        <h3>Für das Topping</h3>
        <ul>
          <li>2 Eier</li>
          <li>100 g Shiitake</li>
        </ul>
        <h2>Zubereitung</h2>
        <ol><li>Brühe aufkochen.</li></ol>
      </body></html>`;

    const extracted = extractStructuredRecipe(html);
    expect(extracted.recipe.title).toBe("Miso Ramen");
    expect(extracted.recipe.ingredientLines).toEqual([
      "1 l Hühnerbrühe",
      "2 EL Sojasauce",
      "2 Eier",
      "100 g Shiitake",
    ]);
    expect(extracted.warnings[0]).toContain("Extracted from page HTML headings");
  });
});

