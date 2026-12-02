// A change to one ingredient of a recipe for one week's plan: something else
// used in its place, or the ingredient left out. The recipe is not changed.
// The grocery list, the "taken off the list" alerts and the recipe card on the
// Plan page all read a recipe's ingredients through here.

export interface IngredientSwap {
  id: string
  plan_id: string
  recipe_id: string
  /** The ingredient as the recipe names it. */
  ingredient_name: string
  action: 'swap' | 'omit'
  /** What is used in its place; null for a leave-out. */
  with_name: string | null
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
  return (swaps as IngredientSwap[]).find(swap => swap.recipe_id === recipeId && sameName(swap.ingredient_name, ingredientName))
}

interface SwappableIngredient {
  ingredient_type: 'food' | 'recipe'
  ingredient_id: string
  ingredient_name?: string | null
  display_amount?: number | null
  display_unit?: string | null
}

/**
 * A recipe's ingredients with this week's changes made: a left-out ingredient
 * is dropped, a swapped one keeps its weight under the replacement's name. The
 * replacement carries no food id and no "1 can" style amount (those belonged
 * to the food it replaces), so it is matched to the house by its name.
 * `swaps` are the changes of this one recipe.
 */
export function applyIngredientSwaps<T extends SwappableIngredient>(
  ingredients: T[],
  swaps: Pick<IngredientSwap, 'ingredient_name' | 'action' | 'with_name'>[],
): T[] {
  if (swaps.length === 0) return ingredients
  return ingredients.flatMap(ingredient => {
    if (ingredient.ingredient_type !== 'food') return [ingredient]
    const swap = swaps.find(candidate => sameName(candidate.ingredient_name, ingredient.ingredient_name))
    if (!swap) return [ingredient]
    if (swap.action === 'omit' || !swap.with_name) return []
    return [{
      ...ingredient,
      ingredient_id: null as unknown as string,
      ingredient_name: swap.with_name,
      display_amount: null,
      display_unit: null,
    }]
  })
}
