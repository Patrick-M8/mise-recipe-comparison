import { createIngredient } from "@/domain/ingredient-normalization";
import type { Recipe } from "@/domain/recipe";

function sampleRecipe(
  id: string,
  title: string,
  sourceLabel: string,
  servings: string,
  accent: string,
  ingredientLines: readonly string[],
): Recipe {
  return {
    id,
    title,
    sourceLabel,
    servings,
    accent,
    ingredients: ingredientLines.map((line, index) =>
      createIngredient(`${id}-ingredient-${index + 1}`, line),
    ),
  };
}

export const SAMPLE_RECIPES: readonly Recipe[] = [
  sampleRecipe("classic", "The classic", "Family notebook", "24 cookies", "#d76b43", [
    "280 g all-purpose flour",
    "1 tsp baking soda",
    "1 tsp salt",
    "225 g unsalted butter, softened",
    "150 g granulated sugar",
    "165 g brown sugar",
    "2 large eggs",
    "2 tsp vanilla extract",
    "340 g semisweet chocolate chips",
  ]),
  sampleRecipe("brown-butter", "Brown butter", "Oven Notes", "18 cookies", "#4f7463", [
    "260 g plain flour",
    "1 tsp bicarbonate of soda",
    "1 tsp sea salt",
    "225 g browned butter",
    "100 g white sugar",
    "200 g dark brown sugar",
    "1 egg",
    "1 egg yolk",
    "2 tsp vanilla",
    "225 g chopped dark chocolate",
  ]),
  sampleRecipe("thin-crisp", "Thin & crisp", "The Bake Lab", "24 cookies", "#6576a5", [
    "225 g all-purpose flour",
    "1/2 tsp baking soda",
    "3/4 tsp fine salt",
    "170 g salted butter, melted",
    "200 g caster sugar",
    "110 g light brown sugar",
    "1 whole egg",
    "1 tsp vanilla extract",
    "200 g mini chocolate chips",
    "2 tbsp milk",
  ]),
  sampleRecipe("tahini", "Tahini chocolate", "Sunday Baking", "16 cookies", "#b88b35", [
    "240 g all-purpose flour",
    "3/4 tsp baking soda",
    "1 tsp salt",
    "115 g butter, softened",
    "150 g granulated sugar",
    "110 g brown sugar",
    "1 egg",
    "1 tsp vanilla extract",
    "200 g bittersweet chocolate",
    "120 g tahini",
    "2 tbsp sesame seeds",
  ]),
] as const;
