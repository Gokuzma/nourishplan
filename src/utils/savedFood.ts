// Whether a grocery item the household typed in has everything needed to be
// remembered as a saved food, with its price and store, for next time.

import { NON_FOOD_CATEGORY } from './groceryGeneration'
import { normaliseToCostPer100g } from './cost'

export interface SavedFoodInput {
  name: string
  category: string
  quantity: number | null
  unit: string | null
  cost: number | null
  store: string
}

const WEIGHT_UNITS = ['g', 'kg', 'ml', 'l']

/**
 * True for the note on a price the household entered from its own list. Such a
 * note names no product, so it is not shown as one, and rows carrying it are
 * separate foods (prices read from a store carry the product they came from,
 * and several ingredient names can share one product).
 */
export function isOwnEntryNote(note: string | null | undefined): boolean {
  return !!note && (note.startsWith('Household item') || note.startsWith('Price from your grocery list'))
}

/**
 * What is still missing before the item's price can be saved. A household
 * (non-food) item needs a cost and a store. A food also needs its amount by
 * weight or volume, because food prices are kept per 100 g so recipes can use
 * them. An empty list means it will be saved.
 */
export function missingForSavedFood(item: SavedFoodInput): string[] {
  const missing: string[] = []
  if (!item.name.trim()) missing.push('a name')
  if (item.category !== NON_FOOD_CATEGORY) {
    const unit = (item.unit ?? '').trim().toLowerCase()
    if (!(item.quantity != null && item.quantity > 0) || !WEIGHT_UNITS.includes(unit)) {
      missing.push('the amount in g, kg, ml or L')
    }
  }
  if (!(item.cost != null && item.cost > 0)) missing.push('the cost')
  if (!item.store.trim()) missing.push('the store')
  return missing
}

/** The price of a complete food item per 100 g, and its pack in words ("454 g"). */
export function savedFoodPrice(item: SavedFoodInput): { costPer100g: number; packSize: string } | null {
  if (item.category === NON_FOOD_CATEGORY || missingForSavedFood(item).length > 0) return null
  const unit = item.unit!.trim()
  const costPer100g = normaliseToCostPer100g(item.cost!, item.quantity!, unit.toLowerCase() as 'g' | 'kg' | 'ml' | 'l')
  return { costPer100g: Math.round(costPer100g * 10000) / 10000, packSize: `${item.quantity} ${unit}` }
}
