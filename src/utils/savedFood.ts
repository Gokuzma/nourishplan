// Whether a grocery item the household typed in has everything needed to be
// remembered as a saved food, with its price and store, for next time.

import { isNonFoodCategory } from './groceryGeneration'
import { normaliseToCostPer100g } from './cost'

export interface SavedFoodInput {
  name: string
  category: string
  quantity: number | null
  unit: string | null
  cost: number | null
  store: string
  /** For a food bought by count (30 eggs): what one of them weighs, in grams. */
  gramsEach?: number | null
  /** Whether that size is a weight or a volume. */
  eachUnit?: 'g' | 'ml'
}

/** The units the size of one piece can be given in. */
export const SIZE_UNITS = ['g', 'kg', 'ml', 'L'] as const
export type SizeUnit = (typeof SIZE_UNITS)[number]

/** A size of one piece as typed (1.5 L) in the form it is saved: 1500, 'ml'. */
export function sizeOfOne(amount: number | null, unit: SizeUnit): { gramsEach: number | null; eachUnit: 'g' | 'ml' } {
  const eachUnit = unit === 'ml' || unit === 'L' ? 'ml' : 'g'
  if (amount == null) return { gramsEach: null, eachUnit }
  return { gramsEach: unit === 'kg' || unit === 'L' ? amount * 1000 : amount, eachUnit }
}

const WEIGHT_UNITS = ['g', 'kg', 'ml', 'l']
const COUNT_UNITS = ['units', 'unit', 'ea', 'each', 'ct', 'count', 'pack']

/**
 * The store's own title for the product a price belongs to: how its note
 * begins, up to the bracketed working. Null for a price with no product.
 */
export function productTitle(note: string | null | undefined): string | null {
  if (!note || isOwnEntryNote(note)) return null
  return note.split(' (')[0].trim() || null
}

/** True when the amount is a count of things (30 units, 12 ct) and not a weight. */
export function isCountUnit(unit: string | null | undefined): boolean {
  return COUNT_UNITS.includes((unit ?? '').trim().toLowerCase())
}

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
  if (!isNonFoodCategory(item.category)) {
    const unit = (item.unit ?? '').trim().toLowerCase()
    const hasAmount = item.quantity != null && item.quantity > 0
    if (hasAmount && isCountUnit(unit)) {
      // Bought by count: the price per 100 g needs the weight of one
      if (!(item.gramsEach != null && item.gramsEach > 0)) missing.push('the size of one')
    } else if (!hasAmount || !WEIGHT_UNITS.includes(unit)) {
      missing.push('the amount (g, kg, ml, L, or a count such as 30 units)')
    }
  }
  if (!(item.cost != null && item.cost > 0)) missing.push('the cost')
  if (!item.store.trim()) missing.push('the store')
  return missing
}

/**
 * The price of a complete food item per 100 g and its pack in words ("454 g",
 * "30 ct"); for a food bought by count, also the count, the price of one and
 * the weight of one.
 */
export function savedFoodPrice(item: SavedFoodInput): {
  costPer100g: number
  packSize: string
  packCount?: number
  costEach?: number
  gramsEach?: number
  eachUnit?: 'g' | 'ml'
} | null {
  if (isNonFoodCategory(item.category) || missingForSavedFood(item).length > 0) return null
  const unit = item.unit!.trim()
  if (isCountUnit(unit)) {
    const costEach = item.cost! / item.quantity!
    return {
      costPer100g: Math.round((costEach / item.gramsEach!) * 100 * 10000) / 10000,
      packSize: `${item.quantity} ct`,
      packCount: item.quantity!,
      costEach: Math.round(costEach * 10000) / 10000,
      gramsEach: item.gramsEach!,
      eachUnit: item.eachUnit ?? 'g',
    }
  }
  const costPer100g = normaliseToCostPer100g(item.cost!, item.quantity!, unit.toLowerCase() as 'g' | 'kg' | 'ml' | 'l')
  return { costPer100g: Math.round(costPer100g * 10000) / 10000, packSize: `${item.quantity} ${unit}` }
}
