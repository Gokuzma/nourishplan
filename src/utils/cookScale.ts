// An ingredient's amount for the number of times the plan makes its recipe.
// Weights and volumes simply multiply. Things counted whole (eggs, a can)
// cannot be split: 2 eggs made 2.67 times is 5, not 5⅓.

interface ScalableIngredient {
  quantity_grams: number
  display_amount?: number | null
  display_unit?: string | null
}

/** True for an ingredient the recipe gives as a plain count: "2" eggs, with no unit. */
export function isWholeCount(ingredient: Pick<ScalableIngredient, 'display_amount' | 'display_unit'>): boolean {
  return ingredient.display_unit === '' && ingredient.display_amount != null && ingredient.display_amount > 0
}

/**
 * The ingredient as cooked `scale` times. A plain count is rounded to the
 * nearest whole one (never below one), and its weight follows the count.
 */
export function scaledIngredient<T extends ScalableIngredient>(ingredient: T, scale: number): T {
  if (scale === 1) return ingredient
  if (isWholeCount(ingredient)) {
    const count = Math.max(1, Math.round(ingredient.display_amount! * scale))
    const gramsOfOne = ingredient.quantity_grams / ingredient.display_amount!
    return { ...ingredient, display_amount: count, quantity_grams: gramsOfOne * count }
  }
  return {
    ...ingredient,
    quantity_grams: ingredient.quantity_grams * scale,
    display_amount: ingredient.display_amount != null ? ingredient.display_amount * scale : ingredient.display_amount,
  }
}
