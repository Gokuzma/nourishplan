import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import { MOVED_NOTE } from '../utils/missingIngredients'
import type { GroceryItem } from '../types/database'

function weekAfter(weekStart: string): string {
  const d = new Date(weekStart + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + 7)
  return d.toISOString().slice(0, 10)
}

const LABEL_COLUMNS = ['brand', 'unit_size', 'unit_size_unit', 'serving_description', 'serving_unit', 'serving_grams', 'servings_per_unit', 'serving_calories', 'serving_protein_g', 'serving_carbs_g', 'serving_fat_g', 'serving_fiber_g', 'serving_sugar_g', 'serving_sodium_mg', 'serving_micronutrients'] as const

/**
 * Puts a list item on next week's list instead, to buy then: it goes on as one
 * of the house's own items (with its amount, price and label), and stays off
 * this week's list, regenerated or not, as a note that it was moved.
 */
export function useMoveToNextWeek() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ item, weekStart }: { item: GroceryItem; weekStart: string }) => {
      const { data: nextList, error: listError } = await supabase
        .from('grocery_lists')
        .upsert({ household_id: householdId!, week_start: weekAfter(weekStart), generated_by: session!.user.id }, { onConflict: 'household_id,week_start', ignoreDuplicates: false })
        .select('id')
        .single()
      if (listError) throw listError

      const label = Object.fromEntries(LABEL_COLUMNS.map(column => [column, (item as unknown as Record<string, unknown>)[column] ?? null]))
      const { error: insertError } = await supabase.from('grocery_items').insert({
        ...label,
        serving_micronutrients: item.serving_micronutrients ?? {},
        list_id: nextList.id,
        household_id: householdId!,
        food_name: item.food_name,
        food_id: item.food_id,
        quantity: item.quantity,
        unit: item.unit,
        category: item.category,
        category_source: item.category_source,
        is_checked: false,
        checked_by: null,
        checked_at: null,
        is_manual: true,
        is_staple_restock: false,
        estimated_cost: item.estimated_cost,
        notes: item.is_manual && item.notes?.startsWith('Added by you') ? item.notes : "Added by you · moved from last week's list",
        for_recipes: null,
      } as never)
      if (insertError) throw insertError

      // Left on this week's list as a note, which keeps it off when the list is regenerated
      const { error: moveError } = await supabase
        .from('grocery_items')
        .update({ is_manual: true, is_checked: false, notes: MOVED_NOTE })
        .eq('id', item.id)
      if (moveError) throw moveError
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['grocery', householdId] })
      queryClient.invalidateQueries({ queryKey: ['grocery-items'] })
    },
  })
}
