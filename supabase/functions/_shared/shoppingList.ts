// The household's own shopping list as food it will have. Things typed onto
// the grocery list and not bought yet (eggs someone is about to buy) are
// planned with as if they were in the pantry: recipes that use them are always
// among the planner's candidates. They are still bought, so they stay in the
// budget like any other ingredient.

import { containsBannedIngredient } from "./planFocus.ts";

const MAX_ITEM_CHARS = 40;
const MAX_ITEM_WORDS = 5;

// A hand-typed list entry as a food name for the planner, or null when it does
// not look like one. The entry is text someone typed: it is only ever passed
// on as the name of a food, never as directions, so anything longer than a
// short name (a sentence, a note to the family) is left out, and only letters,
// digits and plain punctuation are kept.
export function plannableListName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/[^\p{L}\p{N} ,.&'()%/-]/gu, " ").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > MAX_ITEM_CHARS) return null;
  if (name.split(" ").length > MAX_ITEM_WORDS) return null;
  return name;
}

export interface ListRecipe {
  id: string;
  ingredient_names: string[];
}

// True when the recipe names the item as a whole word, singular or plural:
// "eggs" matches "Egg, whole" and "large eggs", not "eggplant".
function usesItem(recipe: ListRecipe, item: string): boolean {
  return containsBannedIngredient(recipe.ingredient_names, [item]);
}

// Recipes that use something on the list, at most `limit` in all so a long
// list cannot flood the planner's candidates. Items take turns (one recipe
// each, then a second each, up to `perItem`), and each takes recipes in the
// order given (pass them best first).
export function recipesUsingListed(
  listed: string[],
  recipes: ListRecipe[],
  limit = 8,
  perItem = 3,
  uses: (recipe: ListRecipe, item: string) => boolean = usesItem,
): string[] {
  const matches = listed.map((item) => recipes.filter((recipe) => uses(recipe, item)));
  const ids = new Set<string>();
  for (let turn = 0; turn < perItem; turn++) {
    for (const forItem of matches) {
      if (ids.size >= limit) return [...ids];
      const next = forItem[turn];
      if (next) ids.add(next.id);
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
