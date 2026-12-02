import { useRecipe, useRecipeIngredients } from '../../hooks/useRecipes'
import { useIngredientSwaps } from '../../hooks/useIngredientSwaps'
import { useInventoryItems } from '../../hooks/useInventory'
import { applyIngredientSwaps, swapsForCook } from '../../utils/ingredientSwaps'
import { formatIngredientQuantity } from '../../utils/ingredientDisplay'
import { ingredientKey, loggedRecipeTotals, type IngredientGrams } from '../../utils/loggedRecipe'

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

interface LoggedRecipeAmountsProps {
  recipeId: string
  planId: string | undefined
  /** The servings being logged; the amounts follow it. */
  servings: number
  /** How many times the plan makes the recipe for this cook. */
  cookScale?: number
  /** Ingredients eaten in another amount than the servings give, in grams by name. */
  changed?: IngredientGrams
  onChange?: (changed: IngredientGrams) => void
}

/**
 * What a number of servings of a recipe is in food: each ingredient's share,
 * with this week's swaps. An ingredient's amount can be typed over when that
 * one thing was eaten differently (half of someone else's toast).
 */
export function LoggedRecipeAmounts({ recipeId, planId, servings, cookScale, changed = {}, onChange }: LoggedRecipeAmountsProps) {
  const logged = useLoggedRecipe(recipeId, planId, cookScale)
  if (!logged) return null
  const share = servings / logged.recipeServings
  const tenth = Math.round(servings * 10) / 10

  return (
    <div className="mb-4" data-testid="logged-recipe-amounts">
      <p className="mono" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--butter)', marginBottom: 6 }}>
        {tenth} serving{tenth === 1 ? '' : 's'} is about
      </p>
      <ul className="text-sm font-sans" style={{ maxHeight: 200, overflowY: 'auto' }}>
        {logged.ingredients.map((ingredient, index) => {
          const key = ingredientKey(ingredient.ingredient_name)
          const amount = formatIngredientQuantity(ingredient, share)
          // Counted in the recipe's own unit (slices, eggs) when it has one, else in grams
          const counted = ingredient.display_amount != null && ingredient.display_amount > 0 && ingredient.display_unit != null
          const gramsOfOne = counted ? ingredient.quantity_grams / ingredient.display_amount! : 1
          const unitText = counted ? (ingredient.display_unit || 'whole') : 'g'
          const typed = changed[key] != null ? Math.round((changed[key] / gramsOfOne) * 100) / 100 : ''
          return (
            <li key={ingredient.id ?? index} className="flex items-center justify-between gap-2 py-0.5">
              <span className="text-text flex-1 min-w-0 truncate">{ingredient.ingredient_name ?? 'Ingredient'}</span>
              <span className="text-text/60 text-right mono tnum" style={{ fontSize: 12, textDecoration: changed[key] != null ? 'line-through' : undefined }}>
                {amount.text}{amount.grams ? ` ${amount.grams}` : ''}
              </span>
              {onChange && (
                <>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={typed}
                    placeholder="ate"
                    aria-label={`Amount of ${ingredient.ingredient_name ?? 'ingredient'} eaten`}
                    onChange={event => {
                      const next = { ...changed }
                      const value = parseFloat(event.target.value)
                      if (event.target.value === '' || isNaN(value) || value < 0) delete next[key]
                      else next[key] = value * gramsOfOne
                      onChange(next)
                    }}
                    className="mono tnum"
                    style={{ width: 56, background: 'transparent', border: '1px solid var(--rule-c)', padding: '2px 4px', fontSize: 12, color: 'var(--ink)' }}
                  />
                  <span className="mono" style={{ fontSize: 10, width: 34, color: 'var(--ink-dim)' }}>{unitText}</span>
                </>
              )}
            </li>
          )
        })}
      </ul>
      <p className="text-xs text-text/50 font-sans mt-1">
        The recipe as written serves {logged.recipeServings}.{onChange ? ' Had more or less of one thing? Type what was eaten beside it; 0 for none.' : ''}
      </p>
    </div>
  )
}
