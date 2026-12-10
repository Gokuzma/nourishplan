import { useRecipe, useRecipeIngredients } from './useRecipes'
import { useIngredientSwaps } from './useIngredientSwaps'
import { useInventoryItems } from './useInventory'
import { applyIngredientSwaps, swapsForCook } from '../utils/ingredientSwaps'
import { ingredientKey, loggedRecipeTotals, type IngredientGrams } from '../utils/loggedRecipe'

/** The recipe a log entry is of, as it is cooked this week (swaps made). */
export function useLoggedRecipe(recipeId: string | null | undefined, planId: string | undefined, cookScale?: number) {
  const { data: recipe } = useRecipe(recipeId ?? '')
  const { data: ingredients } = useRecipeIngredients(recipeId ?? '')
  const { data: swaps = [] } = useIngredientSwaps(planId)
  const { data: inventory = [] } = useInventoryItems()
  if (!recipeId || !recipe || !ingredients || ingredients.length === 0 || !(recipe.servings > 0)) return null
  const written = new Set(ingredients.map(ingredient => ingredientKey(ingredient.ingredient_name)))
  // An amount typed for the whole cook is that cook's amount: a serving's share of it follows the size the cook is now
  const changes = swapsForCook(swaps.filter(swap => swap.recipe_id === recipeId), cookScale)
  return {
    recipeServings: recipe.servings,
    /** True when this week's plan changes the recipe: its figures are then worked out from the changed ingredients. */
    hasChanges: changes.length > 0,
    // A swapped-in or added food takes its nutrition from what the house knows of it, as the plan does
    ingredients: applyIngredientSwaps(ingredients, changes).map(ingredient => {
      const key = ingredientKey(ingredient.ingredient_name)
      if (written.has(key)) return ingredient
      const item = inventory.find(candidate => candidate.removed_at === null && ingredientKey(candidate.food_name) === key && candidate.serving_calories != null && (candidate.serving_grams ?? 0) > 0)
      if (!item) return ingredient
      const per100 = (value: number | null | undefined) => ((value ?? 0) / Number(item.serving_grams)) * 100
      return { ...ingredient, calories_per_100g: per100(item.serving_calories), protein_per_100g: per100(item.serving_protein_g), carbs_per_100g: per100(item.serving_carbs_g), fat_per_100g: per100(item.serving_fat_g) }
    }),
  }
}

/**
 * The calories and macros of a logged portion worked out from its ingredients: when one was
 * typed over by hand, or when this week's plan changes the recipe (so the log says what the
 * recipe card says). Null otherwise: the meal's own figures stand.
 */
export function changedTotals(logged: ReturnType<typeof useLoggedRecipe>, servings: number, changed: IngredientGrams) {
  if (!logged || (Object.keys(changed).length === 0 && !logged.hasChanges)) return null
  return loggedRecipeTotals(logged.ingredients, servings / logged.recipeServings, changed)
}
