import { swapsOf, type Stock } from '../../supabase/functions/_shared/planBudget'
import { stockName } from '../../supabase/functions/_shared/foodNames'
import type { RecipeIngredientNode } from './groceryGeneration'

/** A recipe on the plan, with how much of it is cooked (1 is the recipe as written). */
export interface StandInMeal {
  recipe_id: string
  scale: number
  ingredients: RecipeIngredientNode[]
}

/** A close stand-in from the house to save on a recipe for the week. */
export interface StandIn {
  recipe_id: string
  ingredient_name: string
  with_name: string
}

/**
 * The close stand-ins the house has for the plan's meals (yellow onions for
 * white onion, frozen spinach for baby spinach): the ones the planner saves
 * on the meals it picks, worked out for every meal, so a meal put on the plan
 * by hand gets them too. Each is named as its own recipe words the
 * ingredient. One the recipe already has a change for this week (`taken`:
 * "recipe id|ingredient name", lower case) is left as it is.
 */
export function missingStandIns(meals: StandInMeal[], stock: Stock, taken: Set<string>): StandIn[] {
  const costed = meals
    .filter(meal => meal.scale > 0)
    .map(meal => ({
      recipe_id: meal.recipe_id,
      scale: meal.scale,
      ingredients: meal.ingredients
        .filter(ingredient => ingredient.ingredient_type === 'food')
        .map(ingredient => ({
          ingredient_id: ingredient.ingredient_id ?? null,
          ingredient_name: ingredient.ingredient_name ?? null,
          quantity_grams: ingredient.quantity_grams,
          cost_per_100g: null,
        })),
    }))
  const found: StandIn[] = []
  const seen = new Set(taken)
  for (const swap of swapsOf(costed, stock).swaps) {
    const food = stockName(swap.from)
    for (const recipeId of swap.recipeIds) {
      const meal = meals.find(candidate => candidate.recipe_id === recipeId)
      const ingredient = meal?.ingredients.find(candidate => candidate.ingredient_type === 'food' && stockName(candidate.ingredient_name ?? '') === food)
      const name = ingredient?.ingredient_name?.trim()
      if (!name) continue
      const key = `${recipeId}|${name.toLowerCase()}`
      if (seen.has(key)) continue
      seen.add(key)
      found.push({ recipe_id: recipeId, ingredient_name: name, with_name: swap.to })
    }
  }
  return found
}
