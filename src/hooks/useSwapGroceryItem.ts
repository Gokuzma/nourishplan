import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useHousehold } from './useHousehold'
import { useSetIngredientSwap } from './useIngredientSwaps'
import { queryKeys } from '../lib/queryKeys'
import { categorizeFoodName, stockName } from '../utils/groceryGeneration'
import { linesForListItem } from '../utils/grocerySwap'
import type { GroceryItem, InventoryItem } from '../types/database'

/**
 * "Use something else" on a list item: the recipes it is for use the
 * replacement this week (or leave it out), and the list follows. The item
 * comes off; the replacement goes on, as already in the house when the stock
 * has it. Nothing else on the list changes, so ticks and removals are kept.
 */
export function useSwapGroceryItem() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const setSwap = useSetIngredientSwap()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (params: { item: GroceryItem; planId: string; withName: string | null; stock: InventoryItem[] }) => {
      const { item, planId, stock } = params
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
      if (recipeIds.size === 0) throw new Error('The recipes for this item are not on the plan')

      const [linesRes, swapsRes] = await Promise.all([
        supabase.from('recipe_ingredients').select('recipe_id, ingredient_id, ingredient_name').eq('ingredient_type', 'food').in('recipe_id', [...recipeIds]),
        supabase.from('plan_ingredient_swaps').select('recipe_id, ingredient_name, action, with_name').eq('plan_id', planId),
      ])
      if (linesRes.error) throw linesRes.error
      if (swapsRes.error) throw swapsRes.error
      const targets = linesForListItem(item, linesRes.data ?? [], swapsRes.data ?? [])
      if (targets.length === 0) throw new Error('This item was not found in its recipes')

      for (const target of targets) {
        await setSwap.mutateAsync({ planId, recipeId: target.recipeId, ingredientName: target.ingredientName, withName })
      }

      const { error: deleteError } = await supabase.from('grocery_items').delete().eq('id', item.id)
      if (deleteError) throw deleteError
      if (!withName) return

      // The replacement already on the list: it is for these recipes too
      const { data: onList, error: onListError } = await supabase
        .from('grocery_items')
        .select('id, for_recipes')
        .eq('list_id', item.list_id)
        .ilike('food_name', withName.replace(/[%_\\]/g, match => `\\${match}`))
        .limit(1)
      if (onListError) throw onListError
      if (onList && onList.length > 0) {
        const merged = [...new Set([...(onList[0].for_recipes ?? []), ...forRecipes])]
        const { error } = await supabase.from('grocery_items').update({ for_recipes: merged }).eq('id', onList[0].id)
        if (error) throw error
        return
      }

      const plain = stockName(withName)
      const inHouse = stock.some(stockItem => stockItem.removed_at === null && Number(stockItem.quantity_remaining) > 0
        && (stockItem.food_name.trim().toLowerCase() === withName.toLowerCase() || (plain !== '' && stockName(stockItem.food_name) === plain)))
      const { error: insertError } = await supabase.from('grocery_items').insert({
        list_id: item.list_id,
        household_id: item.household_id,
        food_name: withName,
        food_id: null,
        quantity: item.quantity,
        unit: item.unit,
        category: categorizeFoodName(withName),
        category_source: 'auto',
        is_checked: false,
        checked_by: null,
        checked_at: null,
        is_manual: false,
        is_staple_restock: false,
        estimated_cost: null,
        notes: inHouse ? 'inventory-covered' : null,
        for_recipes: forRecipes,
        serving_micronutrients: {},
      })
      if (insertError) throw insertError
    },
    onSuccess: (_data, { item }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.grocery.items(item.list_id) })
      queryClient.invalidateQueries({ queryKey: ['grocery', householdId] })
    },
  })
}
