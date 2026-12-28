import type { InventoryItem, InventoryUnit, StorageLocation } from '../types/database'
import { bouillonKind, brothKind, brothPerBouillonGram, takesBroth } from '../../supabase/functions/_shared/foodNames'

export type ExpiryUrgency = 'expired' | 'urgent' | 'warning' | 'ok' | 'none'

/**
 * Sensible storage defaults per store category, used when purchased grocery
 * items flow into inventory. shelfDays null = shelf-stable, no default expiry.
 */
export function defaultStorageForCategory(category: string): { location: StorageLocation; shelfDays: number | null } {
  switch (category) {
    case 'Produce': return { location: 'fridge', shelfDays: 7 }
    case 'Dairy': return { location: 'fridge', shelfDays: 14 }
    case 'Meat & Seafood': return { location: 'fridge', shelfDays: 3 }
    case 'Bakery': return { location: 'pantry', shelfDays: 5 }
    case 'Frozen': return { location: 'freezer', shelfDays: 90 }
    default: return { location: 'pantry', shelfDays: null }
  }
}

/**
 * Classifies an item's expiry date into urgency levels.
 * Uses Date.UTC arithmetic to avoid timezone drift (same pattern as getWeekStart in mealPlan.ts).
 */
export function getExpiryUrgency(expiresAt: string | null): ExpiryUrgency {
  if (expiresAt === null) return 'none'

  const now = new Date()
  // Today by the household's own clock (UTC is already on tomorrow in the evening)
  const todayMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())

  const [y, m, d] = expiresAt.split('-').map(Number)
  const expiryMs = Date.UTC(y, m - 1, d)

  const daysUntil = Math.ceil((expiryMs - todayMs) / 86400000)

  if (daysUntil < 0) return 'expired'
  if (daysUntil <= 3) return 'urgent'
  if (daysUntil <= 7) return 'warning'
  return 'ok'
}

/**
 * Converts an inventory quantity to grams/ml for comparison.
 * Returns null for discrete 'units' which have no weight conversion.
 */
export function convertToGrams(quantity: number, unit: InventoryUnit): number | null {
  switch (unit) {
    case 'g': return quantity
    case 'kg': return quantity * 1000
    case 'ml': return quantity
    case 'L': return quantity * 1000
    case 'units': return null
  }
}

/** What one of a counted food weighs, in grams, when that is known. */
export type GramsEach = (foodName: string) => number | null

const singular = (name: string) => name.trim().toLowerCase().replace(/s$/, '')

/**
 * The weight of one item for foods kept by count (an egg is 50 g), from the
 * household's saved prices. "Eggs" and "egg" are the same food.
 */
export function gramsEachFromPrices(prices: { food_name: string; grams_per_unit?: number | null }[]): GramsEach {
  const byName = new Map<string, number>()
  for (const price of prices) {
    const grams = Number(price.grams_per_unit)
    if (grams > 0 && !byName.has(singular(price.food_name))) byName.set(singular(price.food_name), grams)
  }
  return name => byName.get(singular(name)) ?? null
}

/**
 * An inventory item's amount in grams/ml. An item kept by count converts only
 * when the weight of one is known; otherwise null (it cannot be compared with
 * a recipe's grams).
 */
export function itemGrams(item: Pick<InventoryItem, 'quantity_remaining' | 'unit' | 'food_name' | 'unit_size'>, gramsEach?: GramsEach): number | null {
  const grams = convertToGrams(item.quantity_remaining, item.unit)
  if (grams !== null) return grams
  // The size entered on the item itself comes first; else what a saved price says one weighs
  const each = (item.unit_size != null && item.unit_size > 0 ? Number(item.unit_size) : null) ?? gramsEach?.(item.food_name) ?? null
  return each !== null ? item.quantity_remaining * each : null
}

/** The weight of one of an item kept by count, when known; null for an item kept by weight. */
export function gramsOfOne(item: Pick<InventoryItem, 'unit' | 'food_name' | 'unit_size'>, gramsEach?: GramsEach): number | null {
  if (convertToGrams(1, item.unit) !== null) return null
  return itemGrams({ ...item, quantity_remaining: 1 }, gramsEach)
}

export interface FifoNeed {
  food_id: string | null
  food_name: string
  quantity_grams: number
  /** The package a swap chose (the Antonio Amato spaghetti): taken from first, before the oldest by the name. */
  item_id?: string | null
}

export interface FifoDeduction {
  item: InventoryItem
  deductAmount: number
}

export interface FifoResult {
  deductions: FifoDeduction[]
  missing: string[]
}

/**
 * Computes FIFO deductions for a list of ingredient needs against available inventory.
 * Matches by food_id first (exact), falls back to case-insensitive food_name.
 * Deducts from oldest purchased_at items first.
 * An item kept by count is deducted when the weight of one is known (gramsEach);
 * otherwise it is skipped.
 */
export function computeFifoDeductions(items: InventoryItem[], needs: FifoNeed[], gramsEach?: GramsEach): FifoResult {
  const deductions: FifoDeduction[] = []
  const missing: string[] = []

  for (const need of needs) {
    const activeItems = items.filter(item => item.removed_at === null)

    // Match by food_id first (if non-null), then fall back to case-insensitive food_name
    let matches: InventoryItem[]
    if (need.food_id !== null) {
      matches = activeItems.filter(item => item.food_id === need.food_id)
    } else {
      matches = []
    }

    if (matches.length === 0) {
      const nameLower = need.food_name.toLowerCase()
      matches = activeItems.filter(item => item.food_name.toLowerCase() === nameLower)
    }
    // "egg" in a recipe is "Eggs" in the inventory
    if (matches.length === 0) {
      matches = activeItems.filter(item => singular(item.food_name) === singular(need.food_name))
    }

    // Broth with none in the house is made from bouillon: the cubes or sachets it takes go out of stock
    let fromBouillon = false
    if (matches.length === 0) {
      if (brothKind(need.food_name)) {
        matches = activeItems.filter(item => {
          const makes = bouillonKind(item.food_name)
          return makes !== null && takesBroth(need.food_name, makes)
        })
      }
      fromBouillon = matches.length > 0
    }

    if (matches.length === 0) {
      missing.push(need.food_name)
      continue
    }

    // Sort FIFO: oldest purchased_at first; the package a swap chose before all of them
    const picked = need.item_id ? activeItems.find(item => item.id === need.item_id) : undefined
    const sorted = [...(picked ? [picked] : []), ...[...matches].filter(item => item.id !== picked?.id).sort((a, b) => {
      if (a.purchased_at < b.purchased_at) return -1
      if (a.purchased_at > b.purchased_at) return 1
      return 0
    })]

    let remaining = need.quantity_grams

    for (const item of sorted) {
      if (remaining <= 0) break

      const availableGrams = itemGrams(item, gramsEach)
      if (availableGrams === null) {
        // Kept by count with no known weight per item: cannot deduct by weight
        continue
      }

      // A gram of bouillon makes many of broth
      const makes = fromBouillon ? brothPerBouillonGram(gramsOfOne(item, gramsEach), item.food_name) : 1
      const deductGrams = Math.min(availableGrams, remaining / makes)
      if (deductGrams > 0) {
        deductions.push({ item, deductAmount: deductGrams })
        remaining -= deductGrams * makes
      }
    }
  }

  return { deductions, missing }
}

/**
 * Returns the total available quantity (in grams/ml) for items matching a food_id.
 * Skips items with unit='units'. Only counts active (non-removed) items.
 */
export function getAvailableQuantity(items: InventoryItem[], foodId: string): number {
  return items
    .filter(item => item.food_id === foodId && item.removed_at === null)
    .reduce((sum, item) => {
      const grams = convertToGrams(item.quantity_remaining, item.unit)
      return grams !== null ? sum + grams : sum
    }, 0)
}

/**
 * Returns staple items (is_staple=true) whose available quantity is below the threshold.
 * Threshold defaults to 100g. Skips 'units' items.
 */
export function getLowStockStaples(items: InventoryItem[], thresholdGrams = 100): InventoryItem[] {
  return items.filter(item => {
    if (!item.is_staple) return false
    const grams = convertToGrams(item.quantity_remaining, item.unit)
    if (grams === null) return false
    return grams < thresholdGrams
  })
}

/**
 * Returns items expiring soon (urgency 'urgent' or 'warning').
 * withinDays is used for documentation purposes — urgency bands are fixed at 3/7 days.
 */
export function getExpiringSoonItems(items: InventoryItem[], _withinDays = 7): InventoryItem[] {
  return items.filter(item => {
    const urgency = getExpiryUrgency(item.expires_at)
    return urgency === 'urgent' || urgency === 'warning'
  })
}

export interface ConsolidationPlan {
  survivors: { id: string; quantity_remaining: number; expires_at: string | null; purchased_at: string }[]
  removeIds: string[]
  duplicateCount: number
}

/**
 * Plans a merge of duplicate inventory rows: active, non-leftover items sharing
 * (name, unit, location) collapse into the oldest row (FIFO-conservative) with
 * summed quantity and the earliest known expiry. Repeated shopping trips used
 * to stack a new row per purchase, leaving hundreds of duplicates.
 */
export function planInventoryConsolidation(items: InventoryItem[]): ConsolidationPlan {
  const groups = new Map<string, InventoryItem[]>()
  for (const item of items) {
    if (item.removed_at !== null || item.is_leftover) continue
    const key = `${item.food_name.toLowerCase()}|${item.unit}|${item.storage_location}`
    const group = groups.get(key) ?? []
    group.push(item)
    groups.set(key, group)
  }

  const survivors: ConsolidationPlan['survivors'] = []
  const removeIds: string[] = []
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const sorted = [...group].sort((a, b) => a.purchased_at.localeCompare(b.purchased_at))
    const [survivor, ...rest] = sorted
    const expiries = group.map(i => i.expires_at).filter((e): e is string => e !== null)
    survivors.push({
      id: survivor.id,
      quantity_remaining: group.reduce((sum, i) => sum + i.quantity_remaining, 0),
      expires_at: expiries.length > 0 ? expiries.sort()[0] : null,
      purchased_at: survivor.purchased_at,
    })
    removeIds.push(...rest.map(i => i.id))
  }

  return { survivors, removeIds, duplicateCount: removeIds.length }
}

/**
 * Returns the purchase history for items matching a food_id (includes removed items).
 */
export function getPurchaseHistory(
  items: InventoryItem[],
  foodId: string
): { purchased_at: string; purchase_price: number | null; unit: InventoryUnit }[] {
  return items
    .filter(item => item.food_id === foodId)
    .map(item => ({
      purchased_at: item.purchased_at,
      purchase_price: item.purchase_price,
      unit: item.unit,
    }))
}
