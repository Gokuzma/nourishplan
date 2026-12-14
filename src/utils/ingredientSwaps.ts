// A change to a recipe's ingredients for one week's plan: something else used
// in place of one, one left out, or one added. The recipe is not changed.
// The grocery list, the "taken off the list" alerts and the recipe card on the
// Plan page all read a recipe's ingredients through here.

import type { ScratchLine } from './scratchRecipes'

export type SwapUnit = 'g' | 'ml' | 'each' | 'serving' | 'package'

export interface IngredientSwap {
  id: string
  plan_id: string
  recipe_id: string
  /** The ingredient as the recipe names it; for an addition, the food added. */
  ingredient_name: string
  action: 'swap' | 'omit' | 'add'
  /** What is used in its place; null for a leave-out. */
  with_name: string | null
  /** How much of the replacement, when it is not the original's weight: 1 each, 150 g. */
  with_amount?: number | null
  /** each: one piece of it (a slice, an egg); serving and package: as the food's own label gives them. */
  with_unit?: SwapUnit | null
  /** That amount in grams, when known (a count needs the weight of one). */
  with_grams?: number | null
  /** The very package in the house it is (the Antonio Amato spaghetti, not the No Name); null matches by name. */
  with_item_id?: string | null
  /** How many times the recipe was being made when the amount was typed (it was typed for that whole cook). */
  at_scale?: number | null
  /** Made from scratch: the house's own recipe for the ingredient, used in its place. */
  with_recipe_id?: string | null
  /** How many batches of it, for one making of the planned recipe. */
  scratch_batches?: number | null
  /** That recipe's food lines for those batches, copied when the swap was made. */
  scratch_lines?: ScratchLine[] | null
  /** Made by the planner from what is in the house (a close stand-in); the next plan replaces it. */
  auto?: boolean
  /** Made by one of the household's always-swaps (swap_rules). */
  rule_id?: string | null
}

function sameName(a: string | null | undefined, b: string | null | undefined): boolean {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()
}

/** The change made to an ingredient of a recipe this week, if any. */
export function swapFor(
  swaps: Pick<IngredientSwap, 'recipe_id' | 'ingredient_name'>[] | IngredientSwap[],
  recipeId: string,
  ingredientName: string | null | undefined,
): IngredientSwap | undefined {
  return (swaps as IngredientSwap[]).find(swap => swap.action !== 'add' && swap.recipe_id === recipeId && sameName(swap.ingredient_name, ingredientName))
}

interface SwappableIngredient {
  quantity_grams?: number | null
  ingredient_type: 'food' | 'recipe'
  ingredient_id: string
  ingredient_name?: string | null
  display_amount?: number | null
  display_unit?: string | null
}

/**
 * A recipe's ingredients with this week's changes made: a left-out ingredient
 * is dropped, a swapped one goes in under the replacement's name with the
 * swap's own amount, or the original's weight when the swap gives none. The
 * replacement carries no food id and none of the original's "1 can" style
 * amount, so it is matched to the house by its name; a swap given by count
 * ("1 each") is shopped for by count.
 * An addition goes in at the end, with its own amount (one, by count, when
 * it gives none). `swaps` are the changes of this one recipe.
 */
/** The unit a recipe line shows for a change given by count: a bare number for pieces, "serving" or "package" otherwise. */
function displayUnitOf(unit: SwapUnit | null | undefined): string {
  return unit === 'serving' || unit === 'package' ? unit : ''
}

export function applyIngredientSwaps<T extends SwappableIngredient>(
  ingredients: T[],
  swaps: Pick<IngredientSwap, 'ingredient_name' | 'action' | 'with_name' | 'with_amount' | 'with_unit' | 'with_grams' | 'scratch_lines' | 'with_item_id'>[],
): T[] {
  if (swaps.length === 0) return ingredients
  const added = swaps
    .filter(swap => swap.action === 'add')
    .map(swap => {
      const byWeight = (swap.with_unit === 'g' || swap.with_unit === 'ml') && swap.with_amount != null
      return {
        ingredient_type: 'food',
        ingredient_id: null as unknown as string,
        ingredient_name: swap.ingredient_name,
        quantity_grams: swap.with_grams ?? 0,
        display_amount: byWeight ? null : swap.with_amount ?? 1,
        display_unit: byWeight ? null : displayUnitOf(swap.with_unit),
      } as unknown as T
    })
  const changed = ingredients.flatMap(ingredient => {
    if (ingredient.ingredient_type !== 'food') return [ingredient]
    const swap = swaps.find(candidate => candidate.action !== 'add' && sameName(candidate.ingredient_name, ingredient.ingredient_name))
    if (!swap) return [ingredient]
    if (swap.action === 'omit' || !swap.with_name) return []
    // Made from scratch: the homemade recipe's own ingredients go in its place
    if (swap.scratch_lines && swap.scratch_lines.length > 0) {
      const ownId = (ingredient as { id?: string }).id
      return swap.scratch_lines.map((line, index) => ({
        ...ingredient,
        ...(ownId ? { id: `${ownId}:scratch:${index}` } : {}),
        ingredient_type: 'food' as const,
        ingredient_id: line.ingredient_id as string,
        ingredient_name: line.ingredient_name,
        quantity_grams: line.quantity_grams,
        display_amount: line.display_amount,
        display_unit: line.display_unit,
        calories_per_100g: line.calories_per_100g,
        protein_per_100g: line.protein_per_100g,
        fat_per_100g: line.fat_per_100g,
        carbs_per_100g: line.carbs_per_100g,
      }))
    }
    const byCount = (swap.with_unit === 'each' || swap.with_unit === 'serving' || swap.with_unit === 'package') && swap.with_amount != null && swap.with_amount > 0
    return [{
      ...ingredient,
      ingredient_id: null as unknown as string,
      ingredient_name: swap.with_name,
      // The package chosen, for Close the day to take out
      inventory_item_id: swap.with_item_id ?? null,
      ...(swap.with_grams != null && swap.with_grams > 0 ? { quantity_grams: swap.with_grams } : {}),
      display_amount: byCount ? swap.with_amount! : null,
      display_unit: byCount ? displayUnitOf(swap.with_unit) : null,
    }]
  })
  return [...changed, ...added]
}

/**
 * The swaps as they stand for a cook of `scale` times the recipe. An amount is
 * kept per making of the recipe, so it follows the cook: when fewer people eat
 * the meal, the swapped ingredient shrinks with the rest of the recipe, and a
 * counted one (eggs, slices) is rounded to whole ones where it is used. Asked
 * for on 2026-12-06, in place of holding the typed whole-cook amount (L-091).
 */
export function swapsForCook<T extends Pick<IngredientSwap, 'with_amount' | 'with_grams' | 'at_scale'>>(swaps: T[], _scale: number | undefined): T[] {
  return swaps
}

/** "1", "150 g": the amount a swap gives, for showing beside the replacement; empty when it gives none. */
export function swapAmountText(swap: Pick<IngredientSwap, 'with_amount' | 'with_unit'>): string {
  if (swap.with_amount == null || !swap.with_unit) return ''
  const amount = Math.round(swap.with_amount * 100) / 100
  if (swap.with_unit === 'each') return `${amount}`
  if (swap.with_unit === 'serving' || swap.with_unit === 'package') return `${amount} ${swap.with_unit}${amount === 1 ? '' : 's'}`
  return `${amount} ${swap.with_unit}`
}

export interface Per100 {
  calories: number
  protein: number
  fat: number
  carbs: number
}

interface NutritionIngredient extends SwappableIngredient {
  quantity_grams: number
  calories_per_100g?: number | null
  protein_per_100g?: number | null
  fat_per_100g?: number | null
  carbs_per_100g?: number | null
}

/**
 * One serving of a recipe with this week's changes made: a left-out
 * ingredient gives nothing, a replacement or an addition gives what the house
 * knows of that food (`nutritionOf`, per 100 g) for the swap's amount. A
 * replacement the house has no nutrition for keeps the original's figures per
 * gram; an addition it has none for adds nothing. Null when the recipe has no
 * changes, so the caller keeps what it had.
 */
export function swappedServing(
  ingredients: NutritionIngredient[],
  swaps: Pick<IngredientSwap, 'ingredient_name' | 'action' | 'with_name' | 'with_amount' | 'with_unit' | 'with_grams' | 'scratch_lines' | 'with_item_id'>[],
  servings: number,
  nutritionOf: (foodName: string, itemId?: string | null) => Per100 | null,
): Per100 | null {
  if (swaps.length === 0) return null
  const total: Per100 = { calories: 0, protein: 0, fat: 0, carbs: 0 }
  const add = (grams: number, per100: Per100) => {
    total.calories += (per100.calories * grams) / 100
    total.protein += (per100.protein * grams) / 100
    total.fat += (per100.fat * grams) / 100
    total.carbs += (per100.carbs * grams) / 100
  }
  const own = (ingredient: NutritionIngredient): Per100 => ({
    calories: ingredient.calories_per_100g ?? 0,
    protein: ingredient.protein_per_100g ?? 0,
    fat: ingredient.fat_per_100g ?? 0,
    carbs: ingredient.carbs_per_100g ?? 0,
  })
  for (const ingredient of ingredients) {
    const swap = ingredient.ingredient_type === 'food'
      ? swaps.find(candidate => candidate.action !== 'add' && sameName(candidate.ingredient_name, ingredient.ingredient_name))
      : undefined
    if (!swap) {
      add(ingredient.quantity_grams, own(ingredient))
      continue
    }
    if (swap.action === 'omit' || !swap.with_name) continue
    if (swap.scratch_lines && swap.scratch_lines.length > 0) {
      for (const line of swap.scratch_lines) {
        add(line.quantity_grams, { calories: line.calories_per_100g ?? 0, protein: line.protein_per_100g ?? 0, fat: line.fat_per_100g ?? 0, carbs: line.carbs_per_100g ?? 0 })
      }
      continue
    }
    const grams = swap.with_grams != null && swap.with_grams > 0 ? swap.with_grams : ingredient.quantity_grams
    add(grams, nutritionOf(swap.with_name, swap.with_item_id) ?? own(ingredient))
  }
  for (const swap of swaps) {
    if (swap.action !== 'add' || !swap.with_grams) continue
    const known = nutritionOf(swap.ingredient_name)
    if (known) add(swap.with_grams, known)
  }
  const per = servings > 0 ? servings : 1
  return { calories: total.calories / per, protein: total.protein / per, fat: total.fat / per, carbs: total.carbs / per }
}
