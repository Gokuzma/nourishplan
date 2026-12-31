import type { MealGuests } from './guests'
import { SANDWICH } from '../../supabase/functions/_shared/recipeServings'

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

// Units that come one at a time: nobody cuts 2⅔ slices of bread
const WHOLE_UNITS = new Set(['slice', 'piece', 'tortilla', 'wrap', 'bun', 'roll', 'bagel', 'muffin', 'pita', 'naan', 'egg', 'patty', 'sausage', 'fillet', 'can', 'tin', 'jar', 'packet', 'package', 'sheet', 'stick', 'cob', 'ear', 'head', 'bunch', 'clove'])

// A size in the unit's place is a count too: 6 "large" eggs are 6 eggs. Not in isWholeCount,
// which takes that many units out of the stock: 3 "medium" carrots are not 3 bags
const SIZE_UNITS = new Set(['large', 'medium', 'small', 'extra large', 'extra-large', 'whole'])

/** True when the unit only says how big each one is. */
export function isSizeUnit(unit: string | null | undefined): boolean {
  return SIZE_UNITS.has((unit ?? '').trim().toLowerCase())
}

/** True for an ingredient that is rounded to whole ones when a recipe is scaled: a plain count, or a unit that comes one at a time. */
export function roundsWhole(ingredient: Pick<ScalableIngredient, 'display_amount' | 'display_unit'>): boolean {
  if (isWholeCount(ingredient)) return true
  if (ingredient.display_amount == null || !(ingredient.display_amount > 0) || !ingredient.display_unit) return false
  const unit = ingredient.display_unit.trim().toLowerCase()
  return SIZE_UNITS.has(unit) || WHOLE_UNITS.has(unit) || WHOLE_UNITS.has(unit.replace(/e?s$/, '')) || WHOLE_UNITS.has(unit.replace(/s$/, ''))
}

/**
 * A sandwich takes two slices of bread, and a child's one slice cut in half:
 * the slices for everyone a sandwich recipe feeds. Null for any other recipe.
 * When the servings to make are set by hand (6 for guests, where the plan has
 * 2½), the bread goes up or down with them, as every other ingredient does.
 */
export function sandwichSlices(recipeName: string | null | undefined, eaters: { isChild?: boolean; guests?: MealGuests }[], cook?: { scale?: number | null; plannedScale?: number | null }): number | null {
  if (!recipeName || !SANDWICH.test(recipeName) || eaters.length === 0) return null
  const slices = eaters.reduce((sum, eater) => sum + (eater.guests ? eater.guests.adults * 2 + eater.guests.children : eater.isChild ? 1 : 2), 0)
  const times = Number(cook?.scale) > 0 && Number(cook?.plannedScale) > 0 ? Number(cook!.scale) / Number(cook!.plannedScale) : 1
  return Math.max(1, Math.round(slices * times))
}

/** The bread of a sandwich: counted in slices (or plainly counted, once swapped for the house's loaf). */
function isSlicedBread(ingredient: Pick<ScalableIngredient, 'display_amount' | 'display_unit'> & { ingredient_name?: string | null }): boolean {
  return roundsWhole(ingredient) && /bread|sourdough|loaf/i.test(ingredient.ingredient_name ?? '')
}

/**
 * The ingredient as cooked `scale` times. A plain count is rounded to the
 * nearest whole one (never below one), and its weight follows the count. With
 * `breadSlices` (a sandwich recipe), its bread is that many slices instead.
 */
export function scaledIngredient<T extends ScalableIngredient & { ingredient_name?: string | null }>(ingredient: T, scale: number, breadSlices?: number | null): T {
  if (breadSlices != null && breadSlices > 0 && isSlicedBread(ingredient)) {
    const gramsOfOne = ingredient.quantity_grams / ingredient.display_amount!
    return { ...ingredient, display_amount: breadSlices, quantity_grams: gramsOfOne * breadSlices }
  }
  if (scale === 1) return ingredient
  if (roundsWhole(ingredient)) {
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
