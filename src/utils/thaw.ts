// What to take out of the freezer for the meals coming up: a meat or fish a
// planned recipe needs that the house holds only frozen. Shown on the Today
// page from two days before the meal, so there is time to thaw it.

import { makeDayOf } from './prepAhead'
import { categorizeFoodName, stockName } from './groceryGeneration'
import { isCookedSlot, slotLabel, slotRecipeId } from './slotStates'

export interface ThawSlot {
  id?: string
  /** The plan it is in; with ingredients that name a plan, only that plan's apply to it. */
  plan_id?: string
  day_index: number
  slot_name: string
  meal_id: string | null
  fill_source: string | null
  leftover_of_day: number | null
  /** Made the day before it is eaten: its meat is needed a day sooner. */
  make_day_before?: boolean
  /** The plan's day it is made on, when one was chosen. */
  make_on_day?: number | null
  meals: { name: string; meal_items: { item_type: string; item_id: string }[] } | null
}

export interface ThawIngredient {
  recipe_id: string
  /** The plan whose changes were made to it; none: it is the recipe as written, for any plan. */
  plan_id?: string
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
  /** g or kg give its weight, and so do units of a known size in g; any other unit leaves the weight unknown. */
  unit?: string | null
  unit_size?: number | null
  unit_size_unit?: string | null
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
  if (plain === '') return false
  if (plain === stockName(item.food_name)) return true
  // The store's longer name for it: "Chicken Breast, Club Pack Boneless Skinless" for "boneless, skinless chicken breasts"
  const stockWords = new Set(stockName(item.food_name).split(' '))
  if (plain.split(' ').every(word => stockWords.has(word))) return true
  // ...or the recipe's longer name for it: "uncooked lean trimmed pork tenderloin" for "Pork Tenderloin".
  // Two words at least, so plain "Pork" is not taken for any pork
  const ingredientWords = new Set(plain.split(' '))
  return stockWords.size >= 2 && [...stockWords].every(word => ingredientWords.has(word))
}

/** How many words of the item's own name the ingredient does not have: "Shredded Pork Tenderloin" is further from "pork tenderloin" than "Pork Tenderloin". */
function extraWords(ingredient: ThawIngredient, item: ThawStock): number {
  const ingredientWords = new Set((ingredient.ingredient_name ?? '').toLowerCase().split(/[^a-z]+/))
  return item.food_name.toLowerCase().split(/[^a-z]+/).filter(word => word && !ingredientWords.has(word)).length
}

/** The weight of one pack of an item kept in packs of a known size, or null. */
export function packGrams(item: { unit?: string | null; unit_size?: number | null; unit_size_unit?: string | null }): number | null {
  if (item.unit !== 'units') return null
  const size = Number(item.unit_size)
  if (!(size > 0)) return null
  if (item.unit_size_unit === 'g') return size
  if (item.unit_size_unit === 'kg') return size * 1000
  return null
}

/** How many whole packs hold `grams`: a pack can't be cut, so it rounds up, and at least one comes out. */
export function packsFor(grams: number, perPack: number): number {
  return Math.max(1, Math.ceil(grams / perPack - 1e-6))
}

/** The weight of what is left of an item, or null when it is kept by count of no known size. */
function stockGrams(item: ThawStock): number | null {
  if (item.unit === 'g') return Number(item.quantity_remaining)
  if (item.unit === 'kg') return Number(item.quantity_remaining) * 1000
  const perPack = packGrams(item)
  return perPack === null ? null : Number(item.quantity_remaining) * perPack
}

/**
 * The frozen meat and fish to take out for the cooked meals from `fromDayIndex`
 * to THAW_DAYS_AHEAD days after it. What is in the fridge is used first: a
 * notice asks only for what the fridge is short of (none when the fridge's
 * amount is not known by weight). One notice per inventory item, for the
 * earliest meal that needs it. `ingredients` are the recipes' ingredients with this week's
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
  // The day a meal is cooked: its own, the one before, or a day chosen for it
  const cookDay = (slot: ThawSlot) => makeDayOf(slot)
  const upcoming = slots
    .filter(slot => cookDay(slot) >= fromDayIndex && cookDay(slot) <= fromDayIndex + THAW_DAYS_AHEAD && isCookedSlot(slot) && !!slotRecipeId(slot))
    .sort((a, b) => cookDay(a) - cookDay(b))
  const notices = new Map<string, ThawNotice>()
  // Grams still unclaimed in each fridge or pantry item, as the meals use them
  const unfrozenLeft = new Map<string, number>()
  for (const slot of upcoming) {
    const recipeId = slotRecipeId(slot)!
    for (const ingredient of ingredients) {
      if (ingredient.recipe_id !== recipeId || ingredient.ingredient_type !== 'food') continue
      if (ingredient.plan_id && slot.plan_id && ingredient.plan_id !== slot.plan_id) continue
      const name = ingredient.ingredient_name ?? ''
      if (categorizeFoodName(name) !== 'Meat & Seafood' || /broth|stock|bouillon|soup|gravy|sauce/i.test(name)) continue
      const held = inStock.filter(item => isSameFood(ingredient, item))
      const frozen = held.filter(item => item.storage_location === 'freezer').sort((a, b) => extraWords(ingredient, a) - extraWords(ingredient, b))
      if (frozen.length === 0) continue
      const item = frozen[0]
      const scale = (slot.id ? scaleBySlotId?.get(slot.id) : undefined) ?? 1
      let grams = (ingredient.quantity_grams ?? 0) * scale
      const unfrozen = held.filter(other => other.storage_location !== 'freezer')
      if (unfrozen.length > 0) {
        if (!(grams > 0) || unfrozen.some(other => stockGrams(other) === null)) continue
        for (const other of unfrozen) {
          const left = unfrozenLeft.get(other.id) ?? stockGrams(other)!
          const take = Math.min(left, grams)
          unfrozenLeft.set(other.id, left - take)
          grams -= take
        }
        if (grams <= 0) continue
      }
      const earlier = notices.get(item.id)
      if (earlier) {
        earlier.grams += grams
        earlier.moreMeals += 1
      } else {
        notices.set(item.id, { item, meal: slot.meals!.name, when: slotLabel(weekStart, slot.day_index, slot.slot_name), dayIndex: slot.day_index, grams, moreMeals: 0, scale })
      }
    }
  }
  // A meal that is a frozen pack of leftovers: the pack itself comes out (not store-bought frozen food, eaten from frozen)
  const packSlots = slots
    .filter(slot => slot.day_index >= fromDayIndex && slot.day_index <= fromDayIndex + THAW_DAYS_AHEAD && !slotRecipeId(slot))
    .sort((a, b) => a.day_index - b.day_index)
  for (const slot of packSlots) {
    const ready = slot.meals?.meal_items.find(mealItem => mealItem.item_id?.startsWith('ready:'))
    if (!ready) continue
    const item = inventory.find(candidate => candidate.id === ready.item_id.replace('ready:', '')
      && !!candidate.is_leftover && candidate.removed_at === null && candidate.quantity_remaining > 0 && candidate.storage_location === 'freezer')
    if (!item) continue
    const earlier = notices.get(item.id)
    if (earlier) earlier.moreMeals += 1
    else notices.set(item.id, { item, meal: slot.meals!.name, when: slotLabel(weekStart, slot.day_index, slot.slot_name), dayIndex: slot.day_index, grams: 0, moreMeals: 0, scale: 1 })
  }
  return [...notices.values()]
}

/** "600 g" or "1.2 kg"; empty when the recipe gave no weight. */
/**
 * How much of a frozen item to move to the fridge for meals that need `grams`
 * of it: `null` moves the whole item (its weight is not known, or the meals
 * need nearly all of it, 90% or more); otherwise the amount to move and the
 * amount left in the freezer, both in the item's own unit. Packs of a known
 * size move whole: 400 g of bacon in 500 g packs is one pack.
 */
export function thawSplit(
  item: { quantity_remaining: number; unit?: string | null; unit_size?: number | null; unit_size_unit?: string | null },
  grams: number,
): { move: number; keep: number } | null {
  const quantity = Number(item.quantity_remaining)
  const perPack = packGrams(item)
  if (perPack !== null) {
    if (!(grams > 0) || !(quantity > 0)) return null
    const packs = packsFor(grams, perPack)
    return packs >= quantity ? null : { move: packs, keep: Math.round((quantity - packs) * 100) / 100 }
  }
  const perUnit = item.unit === 'g' ? 1
    : item.unit === 'kg' ? 1000
    : item.unit === 'units' && item.unit_size_unit === 'g' && Number(item.unit_size) > 0 ? Number(item.unit_size)
    : null
  if (perUnit === null || !(grams > 0) || !(quantity > 0)) return null
  if (grams >= quantity * perUnit * 0.9) return null
  const decimals = item.unit === 'g' ? 0 : item.unit === 'kg' ? 3 : 2
  const factor = 10 ** decimals
  const move = Math.round((grams / perUnit) * factor) / factor
  if (!(move > 0)) return null
  return { move, keep: Math.round((quantity - move) * factor) / factor }
}

export function thawAmount(grams: number): string {
  if (!(grams > 0)) return ''
  return grams >= 1000 ? `${Math.round(grams / 100) / 10} kg` : `${Math.round(grams / 10) * 10} g`
}
