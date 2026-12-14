// Replacements for a meal that repeats too often in the week: which planned
// slot to change, and which recipes could take its place.

import { slotRecipeId } from './slotStates'
import type { MacroSummary } from '../types/database'
import { matchesSearch } from './search'

export interface SwapSlot {
  id: string
  day_index: number
  slot_name: string
  meal_id: string | null
  is_locked: boolean
  fill_source: string | null
  leftover_of_day: number | null
  meals: { meal_items: { item_type: string; item_id: string }[] } | null
}

export interface SwapRecipe {
  id: string
  name: string
  meal_types: string[]
  servings?: number
}

const SLOT_ORDER = ['Breakfast', 'Lunch', 'Dinner', 'Snacks']

/**
 * The slot to change for a repeated meal: its last appearance this week that
 * the household has not pinned (locked meals and leftovers stay as they are).
 */
export function swapTargetFor<T extends SwapSlot>(slots: T[], mealId: string): T | null {
  const free = slots.filter(slot =>
    slot.meal_id === mealId && !slot.is_locked && slot.fill_source !== 'leftover' && slot.leftover_of_day == null,
  )
  free.sort((a, b) =>
    (b.day_index - a.day_index) || (SLOT_ORDER.indexOf(b.slot_name) - SLOT_ORDER.indexOf(a.slot_name)),
  )
  return free[0] ?? null
}

/**
 * Up to `limit` recipes that could replace the target's meal: they fit the
 * slot, are not already planned this week, contain every word of `query` in
 * their name, and come closest to the current meal in calories and protein
 * per serving (so the week's nutrition moves as little as possible). Recipes
 * with no nutrition data come last.
 */
export function swapCandidates(
  recipes: SwapRecipe[],
  macrosById: Map<string, MacroSummary> | undefined,
  slots: SwapSlot[],
  target: SwapSlot,
  query = '',
  limit = 3,
  /** What the current meal has a serving when it is not a recipe (a snack from the house). */
  currentMacros?: MacroSummary,
): SwapRecipe[] {
  const planned = new Set(slots.map(slot => slotRecipeId(slot)).filter((id): id is string => !!id))
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const current = macrosById?.get(slotRecipeId(target) ?? '') ?? currentMacros
  const distance = (recipe: SwapRecipe): number => {
    const macros = macrosById?.get(recipe.id)
    if (!macros || !(macros.calories > 0)) return Number.POSITIVE_INFINITY
    if (!current || !(current.calories > 0)) return 0
    return Math.abs(macros.calories - current.calories) / current.calories
      + Math.abs(macros.protein - current.protein) / Math.max(current.protein, 1)
  }
  return recipes
    .filter(recipe =>
      !planned.has(recipe.id) &&
      (recipe.meal_types.length === 0 || recipe.meal_types.includes(target.slot_name)) &&
      (words.length === 0 || matchesSearch(recipe.name, query)),
    )
    .map(recipe => ({ recipe, d: distance(recipe) }))
    .sort((a, b) => (a.d - b.d) || a.recipe.name.localeCompare(b.recipe.name))
    .slice(0, limit)
    .map(entry => entry.recipe)
}
