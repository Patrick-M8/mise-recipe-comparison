export type ExtractedRecipe = {
  title: string;
  sourceLabel: string;
  sourceUrl: string;
  servings?: string;
  ingredientLines: string[];
  warnings: string[];
};

export type ExtractRecipeResponse = {
  recipe: ExtractedRecipe;
};

export type ExtractRecipeErrorResponse = {
  error: {
    code: string;
    message: string;
  };
};

