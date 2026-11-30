// The household's own shopping list as food it will have. Things typed onto
// the grocery list and not bought yet (eggs someone is about to buy) are
// planned with as if they were in the pantry: recipes that use them are always
// among the planner's candidates. They are still bought, so they stay in the
// budget like any other ingredient.

import { containsBannedIngredient } from "./planFocus.ts";

export interface ListRecipe {
  id: string;
  ingredient_names: string[];
}

// True when the recipe names the item as a whole word, singular or plural:
// "eggs" matches "Egg, whole" and "large eggs", not "eggplant".
function usesItem(recipe: ListRecipe, item: string): boolean {
  return containsBannedIngredient(recipe.ingredient_names, [item]);
}

// Recipes that use something on the list: up to `perItem` for each item, in
// the order the recipes are given (pass them best first).
export function recipesUsingListed(listed: string[], recipes: ListRecipe[], perItem = 3): string[] {
  const ids = new Set<string>();
  for (const item of listed) {
    let taken = 0;
    for (const recipe of recipes) {
      if (taken >= perItem) break;
      if (!usesItem(recipe, item)) continue;
      ids.add(recipe.id);
      taken++;
    }
  }
  return [...ids];
}

// For each listed item that the planned meals use, how many of them use it.
// `planned` holds one entry per planned meal, so a recipe planned twice counts twice.
export function listedItemsUsed(listed: string[], planned: ListRecipe[]): { name: string; meals: number }[] {
  return listed
    .map((name) => ({ name, meals: planned.filter((recipe) => usesItem(recipe, name)).length }))
    .filter((item) => item.meals > 0);
}
