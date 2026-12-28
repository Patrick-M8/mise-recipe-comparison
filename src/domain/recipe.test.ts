import { describe, expect, it } from "vitest";
import { extractRecipeSiteName } from "./recipe";

describe("extractRecipeSiteName", () => {
  it("parses clean website names from standard, www, subdomain, and country-TLD URLs", () => {
    expect(
      extractRecipeSiteName({
        sourceUrl: "https://www.recipetineats.com/tres-leches-cake/",
        sourceLabel: "recipetineats.com",
      }),
    ).toBe("recipetineats");
    expect(
      extractRecipeSiteName({
        sourceUrl: "https://tastesbetterfromscratch.com/tres-leches-cake/",
        sourceLabel: "tastesbetterfromscratch.com",
      }),
    ).toBe("tastesbetterfromscratch");
    expect(
      extractRecipeSiteName({
        sourceUrl: "https://cooking.nytimes.com/recipes/1234",
        sourceLabel: "cooking.nytimes.com",
      }),
    ).toBe("nytimes");
    expect(
      extractRecipeSiteName({
        sourceUrl: "https://www.taste.com.au/recipes/cake",
        sourceLabel: "taste.com.au",
      }),
    ).toBe("taste");
    expect(
      extractRecipeSiteName({
        sourceUrl: "https://www.bbc.co.uk/food/recipes/tres_leches",
        sourceLabel: "bbc.co.uk",
      }),
    ).toBe("bbc");
  });

  it("falls back to domain-shaped source labels and returns null for plain manual notes", () => {
    expect(
      extractRecipeSiteName({
        sourceLabel: "sallysbakingaddiction.com",
      }),
    ).toBe("sallysbakingaddiction");
    expect(
      extractRecipeSiteName({
        sourceLabel: "Family notebook",
      }),
    ).toBeNull();
    expect(
      extractRecipeSiteName({
        sourceLabel: "Manual entry",
      }),
    ).toBeNull();
  });
});
