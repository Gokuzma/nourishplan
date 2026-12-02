// What to take out of the freezer for the meals coming up: a meat or fish a
// planned recipe needs that the house holds only frozen. Shown on the Today
// page from two days before the meal, so there is time to thaw it.

import { categorizeFoodName, stockName } from './groceryGeneration'
import { isCookedSlot, slotLabel, slotRecipeId } from './slotStates'

export interface ThawSlot {
  day_index: number
  slot_name: string
  meal_id: string | null
  fill_source: string | null
  leftover_of_day: number | null
  meals: { name: string; meal_items: { item_type: string; item_id: string }[] } | null
}

export interface ThawIngredient {
  recipe_id: string
  ingredient_type: string
  ingredient_id: string | null
  ingredient_name: string | null
}

export interface ThawStock {
  id: string
  food_id: string | null
  food_name: string
  quantity_remaining: number
  storage_location: string
  removed_at: string | null
  is_leftover?: boolean | null
}

export interface ThawNotice {
  item: ThawStock
  meal: string
  /** "Thu dinner" */
  when: string
  dayIndex: number
}

/** Days ahead of the meal that a notice starts showing. */
export const THAW_DAYS_AHEAD = 2

function isSameFood(ingredient: ThawIngredient, item: ThawStock): boolean {
  if (ingredient.ingredient_id && item.food_id && ingredient.ingredient_id === item.food_id) return true
  const name = (ingredient.ingredient_name ?? '').trim().toLowerCase()
  if (!name) return false
  if (item.food_name.trim().toLowerCase() === name) return true
  const plain = stockName(name)
  return plain !== '' && plain === stockName(item.food_name)
}

/**
 * The frozen meat and fish to take out for the cooked meals from `fromDayIndex`
 * to THAW_DAYS_AHEAD days after it. A food also held in the fridge or pantry
 * gives no notice. One notice per inventory item, for the earliest meal that
 * needs it. `ingredients` are the recipes' ingredients with this week's
 * changes already made.
 */
export function thawNotices(
  slots: ThawSlot[],
  ingredients: ThawIngredient[],
  inventory: ThawStock[],
  fromDayIndex: number,
  weekStart: string,
): ThawNotice[] {
  const inStock = inventory.filter(item => item.removed_at === null && item.quantity_remaining > 0 && !item.is_leftover)
  const upcoming = slots
    .filter(slot => slot.day_index >= fromDayIndex && slot.day_index <= fromDayIndex + THAW_DAYS_AHEAD && isCookedSlot(slot) && !!slotRecipeId(slot))
    .sort((a, b) => a.day_index - b.day_index)
  const notices = new Map<string, ThawNotice>()
  for (const slot of upcoming) {
    const recipeId = slotRecipeId(slot)!
    for (const ingredient of ingredients) {
      if (ingredient.recipe_id !== recipeId || ingredient.ingredient_type !== 'food') continue
      const name = ingredient.ingredient_name ?? ''
      if (categorizeFoodName(name) !== 'Meat & Seafood' || /broth|stock|bouillon|soup|gravy|sauce/i.test(name)) continue
      const held = inStock.filter(item => isSameFood(ingredient, item))
      if (held.length === 0 || held.some(item => item.storage_location !== 'freezer')) continue
      const item = held[0]
      if (!notices.has(item.id)) {
        notices.set(item.id, { item, meal: slot.meals!.name, when: slotLabel(weekStart, slot.day_index, slot.slot_name), dayIndex: slot.day_index })
      }
    }
  }
  return [...notices.values()]
}
