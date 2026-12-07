// Things taken off the grocery list that the week's meals still need and the
// house does not have: bought by someone else and not yet in the inventory,
// or removed by mistake. Shown on the Plan page so nothing is forgotten.

import { slotLabel, slotRecipeId } from './slotStates'
import { stockName } from './groceryGeneration'
import { swapFor, type IngredientSwap } from './ingredientSwaps'

/** notes value of a generated grocery row someone took off the list. */
export const REMOVED_NOTE = 'removed'
/** ...and once that removal has been dealt with (it stays off the list, with no warning). */
export const REMOVED_SETTLED_NOTE = 'removed-ok'

/** ...or moved onto next week's list, to be bought then. */
export const MOVED_NOTE = 'moved-next-week'

export function isOffTheList(notes: string | null | undefined): boolean {
  return notes === REMOVED_NOTE || notes === REMOVED_SETTLED_NOTE || notes === MOVED_NOTE
}

export interface RemovedItem {
  id: string
  list_id: string
  food_id: string | null
  food_name: string
  quantity: number | null
  unit: string | null
  category: string
  notes: string | null
}

export interface PlannedIngredient {
  recipe_id: string
  ingredient_id: string
  ingredient_name: string | null
}

export interface PlanSlot {
  day_index: number
  slot_name: string
  meals: { name: string; meal_items: { item_type: string; item_id: string }[] } | null
}

export interface StockedItem {
  food_id: string | null
  food_name: string
  quantity_remaining: number
  removed_at: string | null
}

export interface MissingIngredient {
  item: RemovedItem
  /** The meals that need it, e.g. { label: 'Tue breakfast', meal: 'Overnight Oats' }. */
  neededFor: { dayIndex: number; slotName: string; label: string; meal: string; recipeId: string; ingredientName: string }[]
}

function sameFood(a: { id: string | null; name: string }, b: { id: string | null; name: string }): boolean {
  if (a.id && b.id && a.id === b.id) return true
  if (a.name.trim().toLowerCase() === b.name.trim().toLowerCase()) return true
  // The same food under another wording ("whole milk", "3.25% Homogenized Milk")
  const plain = stockName(a.name)
  return plain !== '' && plain === stockName(b.name)
}

/**
 * The removed rows that still matter: a planned meal uses the food and nothing
 * in the inventory covers it. A removal that has been settled, a food no
 * planned meal uses, or one that is now in the house, gives no warning. Nor
 * does a recipe where the food was swapped or left out for this week (`swaps`).
 */
export function missingIngredients(
  removed: RemovedItem[],
  ingredients: PlannedIngredient[],
  slots: PlanSlot[],
  inventory: StockedItem[],
  weekStart: string,
  swaps: Pick<IngredientSwap, 'recipe_id' | 'ingredient_name'>[] = [],
): MissingIngredient[] {
  const result: MissingIngredient[] = []
  for (const item of removed) {
    if (item.notes !== REMOVED_NOTE) continue
    const food = { id: item.food_id, name: item.food_name }
    const inStock = inventory.some(stock =>
      stock.removed_at === null && stock.quantity_remaining > 0 && sameFood(food, { id: stock.food_id, name: stock.food_name }),
    )
    if (inStock) continue
    // The recipes that still use it, with the name each gives it
    const nameByRecipeId = new Map(
      ingredients
        .filter(ing => sameFood(food, { id: ing.ingredient_id, name: ing.ingredient_name ?? '' }))
        .filter(ing => !swapFor(swaps, ing.recipe_id, ing.ingredient_name))
        .map(ing => [ing.recipe_id, ing.ingredient_name ?? item.food_name] as const),
    )
    const neededFor = slots
      .filter(slot => slot.meals && nameByRecipeId.has(slotRecipeId(slot) ?? ''))
      .map(slot => ({
        dayIndex: slot.day_index,
        slotName: slot.slot_name,
        label: slotLabel(weekStart, slot.day_index, slot.slot_name),
        meal: slot.meals!.name,
        recipeId: slotRecipeId(slot)!,
        ingredientName: nameByRecipeId.get(slotRecipeId(slot)!)!,
      }))
    if (neededFor.length > 0) result.push({ item, neededFor })
  }
  return result
}
