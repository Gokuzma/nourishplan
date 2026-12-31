import { supabase } from '../lib/supabase'
import { applyIngredientSwaps, swapsForCook, type IngredientSwap } from './ingredientSwaps'
import { cookedIngredient, dishTable, type Eater } from './portionShares'
import { houseItemsFor } from './houseItem'
import type { InventoryItem, RecipeIngredient } from '../types/database'
import type { DeductionResult } from '../hooks/useInventoryDeduct'

/**
 * A recipe's ingredients as one cook of it uses them, ready to be taken out
 * of the inventory `times` over: this week's swaps, leave-outs and additions
 * made (an amount typed for the whole cook kept as typed), each ingredient
 * under the name the house keeps it by ("whole milk" is "3.25% Homogenized
 * Milk"), and things counted whole (eggs, slices) set so that multiplying by
 * `times` lands on a whole count. Used by "Mark as cooked" and by cook mode,
 * so both take the same things out.
 */
export function ingredientsAsCooked(input: {
  recipeId: string
  ingredients: RecipeIngredient[]
  swaps: IngredientSwap[]
  inventory: InventoryItem[]
  times: number
  /** Slices of bread for a sandwich recipe; null for any other. */
  breadSlices?: number | null
  /** The planned meal's dish and everyone it feeds: eggs and slices are then as many as they get between them. */
  meal?: { name: string; servings: number; eaters: Eater[] } | null
}): RecipeIngredient[] {
  const { recipeId, ingredients, swaps, inventory, times, breadSlices, meal } = input
  const held = inventory.filter(item => item.removed_at === null && item.quantity_remaining > 0 && !item.is_leftover)
  const table = meal ? dishTable(meal.name, ingredients, meal.eaters, meal.servings * times) : null
  return applyIngredientSwaps(ingredients, swapsForCook(swaps.filter(swap => swap.recipe_id === recipeId), times))
    .filter(ingredient => ingredient.ingredient_type === 'food')
    .map(ingredient => {
      const name = ingredient.ingredient_name ?? ''
      const exact = held.some(item => (ingredient.ingredient_id && item.food_id === ingredient.ingredient_id) || item.food_name.trim().toLowerCase() === name.trim().toLowerCase())
      if (exact) return ingredient
      const other = houseItemsFor(name, held)[0]
      return other ? { ...ingredient, ingredient_name: other.food_name } : ingredient
    })
    .map(ingredient => {
      const cooked = cookedIngredient(ingredient, times, breadSlices, table)
      return { ...ingredient, quantity_grams: cooked.quantity_grams / times, ...(cooked.display_amount != null ? { display_amount: cooked.display_amount / times } : {}) }
    }) as RecipeIngredient[]
}

/**
 * Keeps what a cook took out of the inventory on the cook's spend row: each
 * item and how much it lost, read back from the inventory itself. With it the
 * cook can be undone, and the day shows the meal as cooked.
 */
export async function recordCookDeductions(input: { householdId: string; date: string; recipeId: string; deductionResult: DeductionResult | null; slotIds?: string[] }): Promise<void> {
  const before = new Map((input.deductionResult?.deductions ?? []).map(deduction => [deduction.item.id, deduction.item]))
  const slotIds = (input.slotIds ?? []).filter(Boolean)
  if (before.size === 0 && slotIds.length === 0) return
  const { data: now } = before.size > 0
    ? await supabase.from('inventory_items').select('id, quantity_remaining').in('id', [...before.keys()])
    : { data: [] as { id: string; quantity_remaining: number }[] }
  const deductions = (now ?? []).flatMap(item => {
    const was = before.get(item.id)!
    const taken = Math.round((Number(was.quantity_remaining) - Number(item.quantity_remaining)) * 100) / 100
    return taken > 0 ? [{ item_id: item.id, name: was.food_name, unit: was.unit, taken }] : []
  })
  const { data: rows } = await supabase
    .from('spend_logs')
    .select('id')
    .eq('household_id', input.householdId)
    .eq('log_date', input.date)
    .eq('source', 'cook')
    .eq('recipe_id', input.recipeId)
    .order('created_at', { ascending: false })
    .limit(1)
  // The planned meals it was made for (the column is newer than the generated types)
  const patch = { ...(before.size > 0 ? { deductions } : {}), ...(slotIds.length > 0 ? { slot_ids: slotIds } : {}) }
  if (rows?.[0]) await supabase.from('spend_logs').update(patch as never).eq('id', rows[0].id)
}
