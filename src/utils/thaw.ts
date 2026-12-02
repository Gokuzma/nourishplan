// What to take out of the freezer for the meals coming up: a meat or fish a
// planned recipe needs that the house holds only frozen. Shown on the Today
// page from two days before the meal, so there is time to thaw it.

import { categorizeFoodName, stockName } from './groceryGeneration'
import { isCookedSlot, slotLabel, slotRecipeId } from './slotStates'

export interface ThawSlot {
  id?: string
  day_index: number
  slot_name: string
  meal_id: string | null
  fill_source: string | null
  leftover_of_day: number | null
  /** Made the day before it is eaten: its meat is needed a day sooner. */
  make_day_before?: boolean
  meals: { name: string; meal_items: { item_type: string; item_id: string }[] } | null
}

export interface ThawIngredient {
  recipe_id: string
  ingredient_type: string
  ingredient_id: string | null
  ingredient_name: string | null
  quantity_grams?: number | null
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
  /** What the meals in the window need of it, in grams: the recipe's amount times how much of the recipe is cooked. */
  grams: number
  /** Later meals in the window that need it too. */
  moreMeals: number
  /** How many times the plan makes the first meal's recipe (2.1 when it also feeds tomorrow's leftovers). */
  scale: number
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
 * changes already made. `scaleBySlotId` is how many times each slot's recipe
 * is cooked (1 when not given).
 */
export function thawNotices(
  slots: ThawSlot[],
  ingredients: ThawIngredient[],
  inventory: ThawStock[],
  fromDayIndex: number,
  weekStart: string,
  scaleBySlotId?: Map<string, number>,
): ThawNotice[] {
  const inStock = inventory.filter(item => item.removed_at === null && item.quantity_remaining > 0 && !item.is_leftover)
  // The day a meal is cooked: its own, or the one before when the plan says so
  const cookDay = (slot: ThawSlot) => slot.day_index - (slot.make_day_before ? 1 : 0)
  const upcoming = slots
    .filter(slot => cookDay(slot) >= fromDayIndex && cookDay(slot) <= fromDayIndex + THAW_DAYS_AHEAD && isCookedSlot(slot) && !!slotRecipeId(slot))
    .sort((a, b) => cookDay(a) - cookDay(b))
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
      const scale = (slot.id ? scaleBySlotId?.get(slot.id) : undefined) ?? 1
      const grams = (ingredient.quantity_grams ?? 0) * scale
      const earlier = notices.get(item.id)
      if (earlier) {
        earlier.grams += grams
        earlier.moreMeals += 1
      } else {
        notices.set(item.id, { item, meal: slot.meals!.name, when: slotLabel(weekStart, slot.day_index, slot.slot_name), dayIndex: slot.day_index, grams, moreMeals: 0, scale })
      }
    }
  }
  return [...notices.values()]
}

/** "600 g" or "1.2 kg"; empty when the recipe gave no weight. */
export function thawAmount(grams: number): string {
  if (!(grams > 0)) return ''
  return grams >= 1000 ? `${Math.round(grams / 100) / 10} kg` : `${Math.round(grams / 10) * 10} g`
}
