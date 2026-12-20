import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useHousehold } from './useHousehold'
import { useSetIngredientSwap } from './useIngredientSwaps'
import { queryKeys } from '../lib/queryKeys'
import { useAuth } from './useAuth'
import { groceryRowsToInsert, planGroceryRows } from './useGenerateGroceryList'
import { handRowRecipesAfterSwap, linesForListItem, listAfterSwap } from '../utils/grocerySwap'
import { isOffTheList, MOVED_NOTE } from '../utils/missingIngredients'
import type { GroceryItem } from '../types/database'

// The label columns of a list row (migration 117), for the row made in its place
function labelColumnsOf(row: GroceryItem): Record<string, unknown> {
  const { brand, unit_size, unit_size_unit, serving_description, serving_unit, serving_grams, servings_per_unit, serving_calories, serving_protein_g, serving_carbs_g, serving_fat_g, serving_fiber_g, serving_sugar_g, serving_sodium_mg, serving_micronutrients } = row
  return { brand, unit_size, unit_size_unit, serving_description, serving_unit, serving_grams, servings_per_unit, serving_calories, serving_protein_g, serving_carbs_g, serving_fat_g, serving_fiber_g, serving_sugar_g, serving_sodium_mg, serving_micronutrients: serving_micronutrients ?? {} }
}

/**
 * "Use something else" on a list item: the recipes it is for use the
 * replacement this week (or leave it out), and the list follows. The lines of
 * the item and of the replacement are made again from the plan as Regenerate
 * makes them (see listAfterSwap): what the house has of the replacement is
 * counted, the amount is the whole of what the recipes now need, and the cost
 * is worked out for it. Nothing else on the list changes, so ticks, removals
 * and hand-added things are kept.
 */
export function useSwapGroceryItem() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const setSwap = useSetIngredientSwap()
  const queryClient = useQueryClient()
  const { session } = useAuth()

  return useMutation({
    mutationFn: async (params: { item: GroceryItem; planId: string; withName: string | null }) => {
      const { item, planId } = params
      const withName = params.withName?.trim() || null
      const forRecipes = item.for_recipes ?? []

      // The recipes the item is for, as they are on this week's plan
      const { data: slots, error: slotsError } = await supabase
        .from('meal_plan_slots')
        .select('meals(meal_items(item_type, item_id, item_name))')
        .eq('plan_id', planId)
      if (slotsError) throw slotsError
      const recipeIds = new Set<string>()
      for (const slot of (slots ?? []) as unknown as { meals: { meal_items: { item_type: string; item_id: string; item_name: string | null }[] } | null }[]) {
        for (const mealItem of slot.meals?.meal_items ?? []) {
          if (mealItem.item_type === 'recipe' && forRecipes.includes((mealItem.item_name ?? '').trim())) recipeIds.add(mealItem.item_id)
        }
      }
      // A recipe added to a meal as a course, side or drink, or to a day as
      // something else to make, is on the plan too
      const [sidesRes, extrasRes] = await Promise.all([
        supabase.from('slot_sides').select('recipe_id').eq('plan_id', planId).not('recipe_id', 'is', null),
        supabase.from('plan_extras').select('recipe_id').eq('plan_id', planId).not('recipe_id', 'is', null),
      ])
      if (sidesRes.error) throw sidesRes.error
      if (extrasRes.error) throw extrasRes.error
      const addedIds = [...new Set([...(sidesRes.data ?? []), ...(extrasRes.data ?? [])].flatMap(row => (row.recipe_id ? [row.recipe_id] : [])))]
      if (addedIds.length > 0) {
        const { data: added, error: addedError } = await supabase.from('recipes').select('id, name').in('id', addedIds)
        if (addedError) throw addedError
        for (const recipe of added ?? []) {
          if (forRecipes.includes(recipe.name.trim())) recipeIds.add(recipe.id)
        }
      }
      if (recipeIds.size === 0) throw new Error('The recipes for this item are not on the plan')

      const [linesRes, swapsRes, sameAsRes] = await Promise.all([
        supabase.from('recipe_ingredients').select('recipe_id, ingredient_id, ingredient_name').eq('ingredient_type', 'food').in('recipe_id', [...recipeIds]),
        supabase.from('plan_ingredient_swaps').select('recipe_id, ingredient_name, action, with_name').eq('plan_id', planId),
        // Foods combined on the list by hand: the item stands for each of their names
        supabase.from('grocery_same_as').select('name, same_as').eq('household_id', item.household_id),
      ])
      if (linesRes.error) throw linesRes.error
      if (swapsRes.error) throw swapsRes.error
      if (sameAsRes.error) throw sameAsRes.error
      const targets = linesForListItem(item, linesRes.data ?? [], swapsRes.data ?? [], sameAsRes.data ?? [])
      if (targets.length === 0) throw new Error('This item was not found in its recipes')

      for (const target of targets) {
        await setSwap.mutateAsync({ planId, recipeId: target.recipeId, ingredientName: target.ingredientName, withName })
      }

      // The lines of the food taken out and of the one used instead are made
      // again from the plan, as Regenerate makes them: netted against what is
      // in the house, in the plan's units, and costed
      const { data: list, error: listError } = await supabase.from('grocery_lists').select('week_start').eq('id', item.list_id).single()
      if (listError) throw listError
      const planned = await planGroceryRows({ householdId: item.household_id, userId: session?.user.id ?? '', weekStart: list.week_start, saveStandIns: false })
      const { data: listRows, error: rowsError } = await supabase.from('grocery_items').select('*').eq('list_id', item.list_id)
      if (rowsError) throw rowsError
      const existing = (listRows ?? []) as unknown as GroceryItem[]

      // A label typed on a row that is made again stays with it
      const labelFor = (name: string) => {
        const labelled = existing.find(row => row.serving_calories != null && row.food_name.trim().toLowerCase() === name.trim().toLowerCase())
        return labelled ? labelColumnsOf(labelled) : { serving_micronutrients: {} }
      }
      // The item itself comes off, also when it was added by hand: the recipes no longer use it
      const handRows = existing.filter(row => row.is_manual && row.id !== item.id && (!isOffTheList(row.notes) || row.notes === MOVED_NOTE))
      const { inserts, recipesForHandRow } = groceryRowsToInsert(planned, { listId: item.list_id, householdId: item.household_id, handRows, labelFor })
      const changes = listAfterSwap(
        existing,
        inserts,
        [item, ...(withName ? [{ food_id: null, food_name: withName }] : [])],
        planned.lineOf,
      )

      const { error: removeError } = await supabase.from('grocery_items').delete().in('id', [...new Set([item.id, ...changes.remove])])
      if (removeError) throw removeError
      if (changes.add.length > 0) {
        const { error } = await supabase.from('grocery_items').insert(changes.add)
        if (error) throw error
      }
      // A thing added by hand that these recipes now use says so, and one they no longer use stops saying so
      for (const row of handRows) {
        const recipes = handRowRecipesAfterSwap(row.for_recipes, recipesForHandRow.get(row.id) ?? [], forRecipes)
        if ((row.for_recipes ?? []).join('|') === recipes.join('|')) continue
        const { error } = await supabase.from('grocery_items').update({ for_recipes: recipes.length > 0 ? recipes : null }).eq('id', row.id)
        if (error) throw error
      }
    },
    onSuccess: (_data, { item }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.grocery.items(item.list_id) })
      queryClient.invalidateQueries({ queryKey: ['grocery', householdId] })
    },
  })
}
