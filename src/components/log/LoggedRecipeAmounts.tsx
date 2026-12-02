import { useRecipe, useRecipeIngredients } from '../../hooks/useRecipes'
import { useIngredientSwaps } from '../../hooks/useIngredientSwaps'
import { applyIngredientSwaps } from '../../utils/ingredientSwaps'
import { formatIngredientQuantity } from '../../utils/ingredientDisplay'

interface LoggedRecipeAmountsProps {
  recipeId: string
  planId: string | undefined
  /** The servings being logged; the amounts follow it. */
  servings: number
}

/**
 * What a number of servings of a recipe is in food: each ingredient's share,
 * with this week's swaps. Shown while editing a log entry, so "1.5 servings"
 * can be set against what was actually on the plate.
 */
export function LoggedRecipeAmounts({ recipeId, planId, servings }: LoggedRecipeAmountsProps) {
  const { data: recipe } = useRecipe(recipeId)
  const { data: ingredients } = useRecipeIngredients(recipeId)
  const { data: swaps = [] } = useIngredientSwaps(planId)
  if (!recipe || !ingredients || ingredients.length === 0 || !(recipe.servings > 0)) return null
  const eaten = applyIngredientSwaps(ingredients, swaps.filter(swap => swap.recipe_id === recipeId))
  const tenth = Math.round(servings * 10) / 10

  return (
    <div className="mb-4" data-testid="logged-recipe-amounts">
      <p className="mono" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--butter)', marginBottom: 6 }}>
        {tenth} serving{tenth === 1 ? '' : 's'} is about
      </p>
      <ul className="text-sm font-sans" style={{ maxHeight: 180, overflowY: 'auto' }}>
        {eaten.map((ingredient, index) => {
          const amount = formatIngredientQuantity(ingredient, servings / recipe.servings)
          return (
            <li key={ingredient.id ?? index} className="flex items-baseline justify-between gap-3 py-0.5">
              <span className="text-text">{ingredient.ingredient_name ?? 'Ingredient'}</span>
              <span className="text-text/60 text-right mono tnum" style={{ fontSize: 12 }}>
                {amount.text}{amount.grams ? ` ${amount.grams}` : ''}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="text-xs text-text/50 font-sans mt-1">The recipe as written serves {recipe.servings}. Change the servings until this matches what was eaten.</p>
    </div>
  )
}
