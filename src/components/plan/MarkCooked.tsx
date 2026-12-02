import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import { queryKeys } from '../../lib/queryKeys'
import { useRecipe, useRecipeIngredients } from '../../hooks/useRecipes'
import { useInventoryItems } from '../../hooks/useInventory'
import { useIngredientSwaps } from '../../hooks/useIngredientSwaps'
import { useCookCompletion } from '../../hooks/useCookCompletion'
import { applyIngredientSwaps } from '../../utils/ingredientSwaps'
import { stockName } from '../../utils/groceryGeneration'
import { scaledIngredient } from '../../utils/cookScale'
import type { RecipeIngredient } from '../../types/database'

interface MarkCookedProps {
  recipeId: string
  mealName: string
  planId: string | undefined
  /** The day it is cooked on (YYYY-MM-DD): today. */
  date: string
  /** How many times the plan makes the recipe (for the table and the leftovers planned from it). */
  scale?: number
}

/**
 * "Mark as cooked" on a planned meal: takes the recipe's ingredients out of
 * the inventory in one go, for the whole amount the plan cooks, and records
 * what it cost, without going through cook mode. The meals that eat its
 * leftovers take nothing more out, and "Close the day" leaves a meal marked
 * here unticked.
 */
export function MarkCooked({ recipeId, mealName, planId, date, scale }: MarkCookedProps) {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const { data: recipe } = useRecipe(recipeId)
  const { data: ingredients } = useRecipeIngredients(recipeId)
  const { data: inventory = [] } = useInventoryItems()
  const { data: swaps = [] } = useIngredientSwaps(planId)
  const { runCookCompletion, isPending } = useCookCompletion()
  const [confirming, setConfirming] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [cookedWeight, setCookedWeight] = useState('')

  // Recipes already recorded as cooked on this day (here or in cook mode)
  const { data: cookedToday = [] } = useQuery({
    queryKey: ['cooked-on', householdId, date],
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from('spend_logs')
        .select('recipe_id')
        .eq('household_id', householdId!)
        .eq('log_date', date)
        .eq('source', 'cook')
        .not('recipe_id', 'is', null)
      if (error) throw error
      return (data ?? []).map(row => row.recipe_id!).filter(Boolean)
    },
    enabled: !!householdId,
  })
  const alreadyCooked = cookedToday.includes(recipeId)
  const times = scale != null && scale > 0 ? scale : 1
  const timesText = Math.abs(times - 1) >= 0.05 ? ` ×${Math.round(times * 10) / 10}` : ''

  async function cook() {
    if (!recipe || !ingredients) return
    setFailed(false)
    // This week's swaps, leave-outs and additions, then each ingredient under
    // the name the house keeps it by ("whole milk" is "3.25% Homogenized Milk")
    const held = inventory.filter(item => item.removed_at === null && item.quantity_remaining > 0 && !item.is_leftover)
    const adjusted = applyIngredientSwaps(ingredients, swaps.filter(swap => swap.recipe_id === recipeId))
      .filter(ingredient => ingredient.ingredient_type === 'food')
      .map(ingredient => {
        const name = ingredient.ingredient_name ?? ''
        const exact = held.some(item => (ingredient.ingredient_id && item.food_id === ingredient.ingredient_id) || item.food_name.trim().toLowerCase() === name.trim().toLowerCase())
        if (exact) return ingredient
        const plain = stockName(name)
        const other = plain ? held.find(item => stockName(item.food_name) === plain) : undefined
        return other ? { ...ingredient, ingredient_name: other.food_name } : ingredient
      })
      // Eggs and the like come out whole: the amount is set so that the cook's
      // multiplying by the scale lands on the whole count
      .map(ingredient => ({ ...ingredient, quantity_grams: scaledIngredient(ingredient, times).quantity_grams / times })) as RecipeIngredient[]
    const outcome = await runCookCompletion({ recipeId, recipeName: recipe.name, servings: recipe.servings, ingredients: adjusted, scale: times })
    if (!outcome.spendLogged) {
      setFailed(true)
      return
    }
    // A weighed batch: what a serving weighs cooked is kept on the recipe, so portions can be logged in grams
    const weighed = Number(cookedWeight)
    if (weighed > 0 && recipe.servings > 0) {
      await supabase.from('recipes').update({ cooked_grams_per_serving: weighed / (recipe.servings * times) }).eq('id', recipeId)
      queryClient.invalidateQueries({ queryKey: queryKeys.recipes.detail(recipeId) })
    }
    const takenOut = outcome.deductionResult?.deductions.length ?? 0
    const notFound = outcome.deductionResult?.missing ?? []
    setResult(
      `Cooked. ${takenOut} ingredient${takenOut === 1 ? '' : 's'} taken out of the inventory`
      + (notFound.length > 0 ? `; not in the inventory: ${notFound.slice(0, 6).join(', ')}${notFound.length > 6 ? '…' : ''}` : '')
      + '.',
    )
    setConfirming(false)
    queryClient.invalidateQueries({ queryKey: ['cooked-on', householdId] })
  }

  if (result) return <p data-testid="mark-cooked-result" style={{ fontSize: 12, color: 'var(--ink-dim)', marginTop: 6 }}>{result}</p>
  if (alreadyCooked) return <p data-testid="mark-cooked-done" style={{ fontSize: 12, color: 'var(--ink-dim)', marginTop: 6 }}>Cooked today ✓</p>

  return (
    <div data-testid="mark-cooked" style={{ marginTop: 6 }}>
      {!confirming ? (
        <button type="button" className="btn btn-sm" disabled={!recipe || !ingredients} onClick={() => setConfirming(true)} aria-label={`Mark ${mealName} as cooked`}>
          Mark as cooked
        </button>
      ) : (
        <div style={{ fontSize: 12, color: 'var(--ink-dim)' }}>
          <p>
            Takes the ingredients for {mealName}{timesText} out of the inventory and records what it cost. The leftovers planned from it take nothing more.
          </p>
          <label className="flex items-center gap-2 mt-1">
            <span>Weighed it? The whole cooked batch is</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              value={cookedWeight}
              onChange={event => setCookedWeight(event.target.value)}
              placeholder={recipe?.cooked_grams_per_serving ? String(Math.round(recipe.cooked_grams_per_serving * recipe.servings * times)) : 'optional'}
              aria-label="Cooked weight of the whole batch in grams"
              className="mono tnum"
              style={{ width: 84, background: 'transparent', border: '1px solid var(--rule-c)', padding: '2px 6px', color: 'var(--ink)' }}
            />
            <span>g</span>
          </label>
          <div className="flex gap-2 mt-1">
            <button type="button" className="btn btn-primary btn-sm" disabled={isPending} onClick={cook}>{isPending ? 'Recording…' : 'Yes, cooked'}</button>
            <button type="button" className="btn btn-sm" disabled={isPending} onClick={() => setConfirming(false)}>Not yet</button>
          </div>
          {failed && <p role="alert" className="mt-1 text-xs text-red-600">That could not be recorded. Try again.</p>}
        </div>
      )}
    </div>
  )
}
