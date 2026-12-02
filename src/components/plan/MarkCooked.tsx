import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import { queryKeys } from '../../lib/queryKeys'
import { useRecipe, useRecipeIngredients } from '../../hooks/useRecipes'
import { useInventoryItems } from '../../hooks/useInventory'
import { useIngredientSwaps } from '../../hooks/useIngredientSwaps'
import { useCookCompletion } from '../../hooks/useCookCompletion'
import { applyIngredientSwaps, swapsForCook } from '../../utils/ingredientSwaps'
import { stockName } from '../../utils/groceryGeneration'
import { scaledIngredient } from '../../utils/cookScale'
import type { RecipeIngredient } from '../../types/database'

/** A cook recorded on the day, with what it took out of the inventory (null on cooks recorded before that was kept). */
interface CookedRow {
  id: string
  recipe_id: string | null
  deductions: { item_id: string; name: string; unit: string; taken: number }[] | null
}

interface MarkCookedProps {
  recipeId: string
  mealName: string
  planId: string | undefined
  /** The day it is cooked on (YYYY-MM-DD): today. */
  date: string
  /** How many times the plan makes the recipe (for the table and the leftovers planned from it). */
  scale?: number
  /** Slices of bread for a sandwich recipe (two each, one for a child); null for any other. */
  breadSlices?: number | null
  /** Told when the cook is recorded, and when it is taken back. */
  onCooked?: () => void
  onUndone?: () => void
}

/**
 * "Mark as cooked" on a planned meal: takes the recipe's ingredients out of
 * the inventory in one go, for the whole amount the plan cooks, and records
 * what it cost, without going through cook mode. The meals that eat its
 * leftovers take nothing more out, and "Close the day" leaves a meal marked
 * here unticked.
 */
export function MarkCooked({ recipeId, mealName, planId, date, scale, breadSlices, onCooked, onUndone }: MarkCookedProps) {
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
    // Close the day reads the same day's cooks under ['cooked-on', householdId, date] as plain recipe ids
    queryKey: ['cooked-on', householdId, date, 'rows'],
    queryFn: async (): Promise<CookedRow[]> => {
      const { data, error } = await supabase
        .from('spend_logs')
        .select('id, recipe_id, deductions')
        .eq('household_id', householdId!)
        .eq('log_date', date)
        .eq('source', 'cook')
        .not('recipe_id', 'is', null)
      if (error) throw error
      return (data ?? []) as unknown as CookedRow[]
    },
    enabled: !!householdId,
  })
  const cookedRows = cookedToday.filter(row => row.recipe_id === recipeId)
  const alreadyCooked = cookedRows.length > 0
  const [undoing, setUndoing] = useState(false)
  const [undone, setUndone] = useState<string | null>(null)
  const times = scale != null && scale > 0 ? scale : 1
  const timesText = Math.abs(times - 1) >= 0.05 ? ` ×${Math.round(times * 10) / 10}` : ''

  async function cook() {
    if (!recipe || !ingredients) return
    setFailed(false)
    // This week's swaps, leave-outs and additions, then each ingredient under
    // the name the house keeps it by ("whole milk" is "3.25% Homogenized Milk")
    const held = inventory.filter(item => item.removed_at === null && item.quantity_remaining > 0 && !item.is_leftover)
    const adjusted = applyIngredientSwaps(ingredients, swapsForCook(swaps.filter(swap => swap.recipe_id === recipeId), times))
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
      .map(ingredient => ({ ...ingredient, quantity_grams: scaledIngredient(ingredient, times, breadSlices).quantity_grams / times })) as RecipeIngredient[]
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
    // What each item lost, read back from the inventory, kept on the cook's row so it can be undone
    const before = new Map((outcome.deductionResult?.deductions ?? []).map(deduction => [deduction.item.id, deduction.item]))
    if (before.size > 0 && householdId) {
      const { data: now } = await supabase.from('inventory_items').select('id, quantity_remaining').in('id', [...before.keys()])
      const deductions = (now ?? []).flatMap(item => {
        const was = before.get(item.id)!
        const taken = Math.round((Number(was.quantity_remaining) - Number(item.quantity_remaining)) * 100) / 100
        return taken > 0 ? [{ item_id: item.id, name: was.food_name, unit: was.unit, taken }] : []
      })
      const { data: rows } = await supabase
        .from('spend_logs')
        .select('id')
        .eq('household_id', householdId)
        .eq('log_date', date)
        .eq('source', 'cook')
        .eq('recipe_id', recipeId)
        .order('created_at', { ascending: false })
        .limit(1)
      if (rows?.[0]) await supabase.from('spend_logs').update({ deductions }).eq('id', rows[0].id)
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
    onCooked?.()
  }

  // Takes the cook back: what it took out goes back into the inventory, and its cost comes off the spend
  async function undo() {
    setUndoing(false)
    let returned = 0
    let unrecorded = false
    for (const row of cookedRows) {
      if (!row.deductions) unrecorded = true
      for (const deduction of row.deductions ?? []) {
        const { data: item } = await supabase.from('inventory_items').select('quantity_remaining').eq('id', deduction.item_id).maybeSingle()
        if (!item) continue
        const { error } = await supabase
          .from('inventory_items')
          .update({ quantity_remaining: Math.round((Number(item.quantity_remaining) + deduction.taken) * 100) / 100, updated_at: new Date().toISOString() })
          .eq('id', deduction.item_id)
        if (!error) returned += 1
      }
      await supabase.from('spend_logs').delete().eq('id', row.id)
    }
    setResult(null)
    setUndone(unrecorded
      ? 'No longer marked as cooked. It was marked before amounts were kept, so nothing was put back: check the inventory by hand.'
      : `No longer marked as cooked. ${returned} ingredient${returned === 1 ? '' : 's'} put back in the inventory.`)
    queryClient.invalidateQueries({ queryKey: ['cooked-on', householdId] })
    queryClient.invalidateQueries({ queryKey: ['inventory', householdId] })
    queryClient.invalidateQueries({ queryKey: ['spend-logs', householdId] })
    queryClient.invalidateQueries({ queryKey: ['weekly-spend', householdId] })
    onUndone?.()
  }

  const undoControl = !undoing ? (
    <button type="button" onClick={() => setUndoing(true)} aria-label={`Undo cooked for ${mealName}`} style={{ marginLeft: 8, fontSize: 12, color: 'var(--ink-dim)', textDecoration: 'underline', background: 'none', border: 0, padding: 0, cursor: 'pointer' }}>
      Undo
    </button>
  ) : (
    <span className="block mt-1">
      {cookedRows.some(row => !row.deductions)
        ? 'This was marked before amounts were kept, so the inventory will not be put back. Unmark it anyway?'
        : 'Puts the ingredients back in the inventory and takes the cost off. Undo?'}
      <span className="flex gap-2 mt-1">
        <button type="button" className="btn btn-sm" onClick={undo}>Yes, undo</button>
        <button type="button" className="btn btn-sm" onClick={() => setUndoing(false)}>Keep it</button>
      </span>
    </span>
  )

  if (result && alreadyCooked) return <p data-testid="mark-cooked-result" style={{ fontSize: 12, color: 'var(--ink-dim)', marginTop: 6 }}>{result}{undoControl}</p>
  if (result) return <p data-testid="mark-cooked-result" style={{ fontSize: 12, color: 'var(--ink-dim)', marginTop: 6 }}>{result}</p>
  if (alreadyCooked) return <p data-testid="mark-cooked-done" style={{ fontSize: 12, color: 'var(--ink-dim)', marginTop: 6 }}>Cooked today ✓{undoControl}</p>

  return (
    <div data-testid="mark-cooked" style={{ marginTop: 6 }}>
      {undone && <p data-testid="mark-cooked-undone" style={{ fontSize: 12, color: 'var(--ink-dim)', marginBottom: 4 }}>{undone}</p>}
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
