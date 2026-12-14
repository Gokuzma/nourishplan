import type { Recipe } from '../types/database'
import { matchesSearch } from './search'

export type PickerRecipe = Pick<Recipe, 'id' | 'name' | 'servings' | 'meal_types'>

export interface PickerGroups<T extends PickerRecipe> {
  slotMatch: T[]
  untagged: T[]
  rest: T[]
}

/**
 * Group recipes for the plan-slot picker: recipes tagged for the slot first,
 * then untagged (slot-agnostic) recipes, then everything else. Within each
 * group the incoming order (alphabetical from useRecipes) is preserved.
 * The query filters by case-insensitive substring on name.
 * Snack slots may arrive as 'Snack' while recipes are tagged 'Snacks'.
 */
export function groupRecipesForSlot<T extends PickerRecipe>(
  recipes: T[],
  slotName: string,
  query: string,
): PickerGroups<T> {
  const slot = slotName === 'Snack' ? 'Snacks' : slotName
  const q = query.trim().toLowerCase()
  const groups: PickerGroups<T> = { slotMatch: [], untagged: [], rest: [] }

  for (const recipe of recipes) {
    if (q && !matchesSearch(recipe.name, q)) continue
    const mealTypes = recipe.meal_types ?? []
    if (mealTypes.includes(slot)) groups.slotMatch.push(recipe)
    else if (mealTypes.length === 0) groups.untagged.push(recipe)
    else groups.rest.push(recipe)
  }

  return groups
}

/**
 * The recipe name for a meal typed into the picker ("ham sandwich" becomes
 * "Ham Sandwich"): spaces collapsed, each word capitalised, 80 characters at most.
 */
export function typedMealName(text: string): string {
  return text.trim().replace(/\s+/g, ' ').slice(0, 80).replace(/(^|\s)\S/g, first => first.toUpperCase())
}

export interface PickerHouseFood {
  id: string
  name: string
  kind: 'snack' | 'ready meal' | 'leftover'
  /** The meals it suits: Snacks for a snack, a ready meal's own list. */
  slots: string[]
}

/**
 * Order food from the house for the plan-slot picker: what suits the slot
 * first (for a Snacks slot the snacks, then ready meals listed for Snacks;
 * for another slot the ready meals listed for it),
 * and then the rest, so anything can still be chosen. The incoming order is kept
 * within each part. The query filters by case-insensitive substring on name.
 */
export function orderHouseFoodsForSlot<T extends PickerHouseFood>(
  foods: T[],
  slotName: string,
  query: string,
): T[] {
  const slot = slotName === 'Snack' ? 'Snacks' : slotName
  const q = query.trim().toLowerCase()
  const matching = foods.filter(food => !q || matchesSearch(food.name, q))
  const rank = (food: T) => !food.slots.includes(slot) ? 2 : slot === 'Snacks' && food.kind !== 'snack' ? 1 : 0
  return [0, 1, 2].flatMap(tier => matching.filter(food => rank(food) === tier))
}
