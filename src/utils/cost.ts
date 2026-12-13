import { isFreeIngredient } from '../../supabase/functions/_shared/planBudget'
/**
 * Normalises a user-entered price to cost per 100g.
 * Per D-09: supports per-weight ("$4.50 per kg") or per-package ("$7.99 for 900g").
 */
export function normaliseToCostPer100g(
  amount: number,
  quantityValue: number,
  unit: 'g' | 'kg' | 'ml' | 'l'
): number {
  let totalGrams: number
  switch (unit) {
    case 'kg': totalGrams = quantityValue * 1000; break
    case 'l': totalGrams = quantityValue * 1000; break
    case 'g': case 'ml': totalGrams = quantityValue; break
  }
  if (totalGrams <= 0) return 0
  return (amount / totalGrams) * 100
}

/**
 * Computes recipe cost per serving from ingredient prices.
 * Per D-06: looks up each ingredient's cost_per_100g from food_prices table.
 */
export function computeRecipeCostPerServing(
  ingredients: { quantity_grams: number; cost_per_100g: number | null }[],
  servings: number
): { costPerServing: number; pricedCount: number; totalCount: number } {
  let total = 0
  let pricedCount = 0
  for (const ing of ingredients) {
    if (ing.cost_per_100g != null) {
      total += (ing.quantity_grams / 100) * ing.cost_per_100g
      pricedCount++
    }
  }
  return {
    costPerServing: servings > 0 ? total / servings : 0,
    pricedCount,
    totalCount: ingredients.length,
  }
}

/**
 * Recipe cost per serving where nothing is free: an ingredient with no known
 * price is costed at the typical grocery price (water and ice at nothing), the
 * same estimate the planner and the grocery list use. `estimatedPerServing` is
 * the part of the cost that is such a guess, so it can be shown as one.
 */
export function computeRecipeCostWithEstimates(
  ingredients: { quantity_grams: number; cost_per_100g: number | null; name?: string | null }[],
  servings: number,
  typicalPer100g: number,
): { costPerServing: number; estimatedPerServing: number; unpricedCount: number; totalCount: number } {
  let known = 0
  let estimated = 0
  let unpricedCount = 0
  for (const ing of ingredients) {
    if (ing.cost_per_100g != null) {
      known += (ing.quantity_grams / 100) * ing.cost_per_100g
      continue
    }
    if (isFreeIngredient(ing.name)) continue
    unpricedCount++
    estimated += (ing.quantity_grams / 100) * typicalPer100g
  }
  const per = (amount: number) => (servings > 0 ? amount / servings : 0)
  return {
    costPerServing: per(known + estimated),
    estimatedPerServing: per(estimated),
    unpricedCount,
    totalCount: ingredients.length,
  }
}

/**
 * Formats a cost value as CAD string. Per D-05: hardcoded to CAD ($).
 */
export function formatCost(amount: number): string {
  return `$${amount.toFixed(2)}`
}

/**
 * Summarises a week of spend rows into what the purse displays.
 *
 * Receipts are the truth: once any grocery spend is recorded for the week,
 * the budget tracks money out the door (grocery + takeout) and cooking is
 * informational — counting both grocery and cook would double-count, since
 * cooked meals consume ingredients that were already paid for at the store.
 * Weeks with no recorded grocery spend fall back to cook + takeout so
 * households that never log purchases keep a meaningful purse.
 */
export function summariseWeeklySpend(
  spendRows: { amount: number | null; source: string }[],
  foodLogCosts: (number | null)[]
): {
  totalSpend: number
  cookSpend: number
  grocerySpend: number
  foodLogSpend: number
} {
  let cookSpend = 0
  let grocerySpend = 0
  for (const row of spendRows) {
    if (row.source === 'grocery') grocerySpend += row.amount ?? 0
    else cookSpend += row.amount ?? 0
  }
  const foodLogSpend = foodLogCosts.reduce((sum: number, c) => sum + (c ?? 0), 0)
  const totalSpend = grocerySpend > 0
    ? grocerySpend + foodLogSpend
    : cookSpend + foodLogSpend
  return { totalSpend, cookSpend, grocerySpend, foodLogSpend }
}

/**
 * Turns a purchase (price paid for a quantity) into a Food Prices entry.
 * Weighed/volume foods get a price per 100 g; counted foods (eggs, cans) get a
 * price each, plus the weight of one unit so gram-based recipe costing works.
 * Without a food id the entry is keyed by name. Returns null when it can't be
 * priced (no price, nothing bought, or a counted food with no unit weight).
 */
export function purchasePriceEntry(purchase: {
  food_id?: string | null
  food_name: string
  purchase_price?: number | null
  quantity: number
  unit: 'g' | 'kg' | 'ml' | 'L' | 'units'
  unit_grams?: number | null
}): { food_id: string; food_name: string; cost_per_100g: number; cost_per_unit: number | null; grams_per_unit: number | null } | null {
  const name = purchase.food_name.trim()
  if (purchase.purchase_price == null || purchase.purchase_price < 0 || purchase.quantity <= 0 || !name) return null
  const food_id = purchase.food_id || `name:${name.toLowerCase()}`
  if (purchase.unit === 'units') {
    if (!purchase.unit_grams || purchase.unit_grams <= 0) return null
    const costPerUnit = purchase.purchase_price / purchase.quantity
    return {
      food_id,
      food_name: name,
      cost_per_100g: (costPerUnit / purchase.unit_grams) * 100,
      cost_per_unit: Math.round(costPerUnit * 10000) / 10000,
      grams_per_unit: purchase.unit_grams,
    }
  }
  const unit = purchase.unit.toLowerCase() as 'g' | 'kg' | 'ml' | 'l'
  return {
    food_id,
    food_name: name,
    cost_per_100g: normaliseToCostPer100g(purchase.purchase_price, purchase.quantity, unit),
    cost_per_unit: null,
    grams_per_unit: null,
  }
}


// The household's own name for the store printed on a receipt: "Costco" stays
// "Costco" (the warehouse), never "Costco Instacart", which is the delivery price.
export function matchSavedStore(printed: string, saved: string[]): string {
  const name = printed.trim()
  const lower = name.toLowerCase()
  const exact = saved.find(s => s.toLowerCase() === lower)
  if (exact) return exact
  const close = saved.find(s => s.toLowerCase().startsWith(lower) && !s.toLowerCase().includes('instacart'))
  return close ?? name
}

/** "$0.42 each" for counted foods, "$1.12/100g" otherwise. */
/**
 * A saved price in full: the pack it came from, the price of one item for
 * counted foods (with the weight of one), and the price by weight.
 * "30 ct for $9.19 · $0.31 each (50 g) · $0.61/100g"
 */
export function formatFoodPriceDetail(price: {
  cost_per_100g: number
  cost_per_unit?: number | null
  grams_per_unit?: number | null; unit_size_unit?: string | null
  pack_size?: string | null
  pack_price?: number | null
}): string {
  const parts: string[] = []
  if (price.pack_size && price.pack_price != null) {
    parts.push(price.pack_size === 'per kg' ? `${formatCost(Number(price.pack_price))}/kg`
      : price.pack_size === 'each' ? `${formatCost(Number(price.pack_price))} each`
      : `${price.pack_size} for ${formatCost(Number(price.pack_price))}`)
  }
  if (price.cost_per_unit != null && price.pack_size !== 'each') {
    parts.push(`${formatCost(Number(price.cost_per_unit))} each`)
  }
  if (price.grams_per_unit != null) parts.push(`${Math.round(Number(price.grams_per_unit))} ${price.unit_size_unit ?? 'g'} each`)
  // A non-food item has no price by weight
  if (price.pack_size !== 'per kg' && Number(price.cost_per_100g) > 0) parts.push(`${formatCost(Number(price.cost_per_100g))}/100g`)
  return parts.join(' · ')
}

export function formatFoodPrice(price: { cost_per_100g: number; cost_per_unit?: number | null }): string {
  return price.cost_per_unit != null ? `${formatCost(price.cost_per_unit)} each` : `${formatCost(price.cost_per_100g)}/100g`
}
