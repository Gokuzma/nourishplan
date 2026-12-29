// The household's own shopping list as food it will have. Things typed onto
// the grocery list and not bought yet (eggs someone is about to buy) are
// planned with as if they were in the pantry: recipes that use them are always
// among the planner's candidates. They are still bought, so they stay in the
// budget like any other ingredient.

import { containsBannedIngredient } from "./planFocus.ts";

const MAX_ITEM_CHARS = 40;
const MAX_ITEM_WORDS = 5;
const STORE_BRAND = /^(kirkland signature|president'?s choice|pc|no name|compliments|great value|farmer'?s market)\s+/i;

function isTooLong(name: string): boolean {
  return name.length > MAX_ITEM_CHARS || name.split(" ").length > MAX_ITEM_WORDS;
}

// A hand-typed list entry as a food name for the planner, or null when it does
// not look like one. The entry is text someone typed: it is only ever passed
// on as the name of a food, never as directions, so anything longer than a
// short name (a sentence, a note to the family) is left out, and only letters,
// digits and plain punctuation are kept.
export function plannableListName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let name = raw.replace(/[^\p{L}\p{N} ,.&'()%/-]/gu, " ").replace(/\s+/g, " ").trim();
  // A shop's full product name ("Kirkland Signature Boneless Skinless Chicken
  // Breasts, 2.2 kg") is the food without its brand and pack
  if (isTooLong(name) && STORE_BRAND.test(name)) name = name.replace(STORE_BRAND, "").split(/, | - /)[0].trim();
  if (name.length < 2 || isTooLong(name)) return null;
  return name;
}

export interface ListItem {
  food_name: string;
  category?: string | null;
  quantity?: number | string | null;
  unit?: string | null;
  estimated_cost?: number | string | null;
}

// Dog bags and toothbrush heads are on the list and paid for, but they are not
// groceries: they take nothing from what the meals may cost.
export function isNotFood(item: { category?: string | null }): boolean {
  return item.category === "Household" || item.category === "Pharmacy";
}

// What the household's own food on the list costs, as far as it is known.
export function listedFoodCost(items: ListItem[]): number {
  return items.reduce((sum, item) => {
    const cost = Number(item.estimated_cost);
    return !isNotFood(item) && Number.isFinite(cost) && cost > 0 ? sum + cost : sum;
  }, 0);
}

// The listed food already paid for in the budget, so a meal that uses it does
// not pay again. By weight where the list says one (2.2 kg of chicken); without
// one it covers what the meals need. Snacks are eaten as they are.
export function paidListedFood(items: ListItem[]): { weighed: { food_name: string; quantity: number; unit: string }[]; unweighed: string[] } {
  const weighed: { food_name: string; quantity: number; unit: string }[] = [];
  const unweighed: string[] = [];
  for (const item of items) {
    if (isNotFood(item) || item.category === "Snacks" || !(Number(item.estimated_cost) > 0)) continue;
    const name = plannableListName(item.food_name);
    if (!name) continue;
    const quantity = Number(item.quantity);
    if (quantity > 0 && ["g", "kg", "ml", "L"].includes(item.unit ?? "")) weighed.push({ food_name: name, quantity, unit: item.unit! });
    else unweighed.push(name);
  }
  return { weighed, unweighed };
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
