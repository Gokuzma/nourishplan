import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import { queryKeys } from '../lib/queryKeys'
import { categorizeFoodName, isListedProductOf } from '../utils/groceryGeneration'

/**
 * Adds an item typed by hand to the week's grocery list. The list is started
 * when there is none yet, so things can be put on it before the plan or the
 * list is generated (Generate Plan can count them as food you will have).
 */
export function useAddManualGroceryItem() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async ({ listId: existingListId, weekStart, name, pack }: {
      listId?: string
      weekStart: string
      name: string
      /** A saved product picked from the suggestions: its pack goes on the list with its price. */
      pack?: { quantity: number | null; unit: string | null; cost: number; store: string | null }
    }) => {
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')
      const userId = session?.user.id
      if (!userId) throw new Error('Not authenticated')

      let listId = existingListId
      if (!listId) {
        const { data: list, error: listError } = await supabase
          .from('grocery_lists')
          .upsert(
            { household_id: householdId, week_start: weekStart, generated_by: userId },
            { onConflict: 'household_id,week_start' },
          )
          .select('id')
          .single()
        if (listError) throw listError
        listId = list.id
      }

      const { data, error } = await supabase
        .from('grocery_items')
        .insert({
          list_id: listId,
          household_id: householdId,
          food_name: name,
          food_id: null,
          quantity: pack?.quantity ?? null,
          unit: pack?.unit ?? null,
          category: categorizeFoodName(name),
          category_source: 'auto',
          is_checked: false,
          checked_by: null,
          checked_at: null,
          is_manual: true,
          is_staple_restock: false,
          estimated_cost: pack?.cost ?? null,
          notes: pack?.store ? `Added by you · ${pack.store}` : 'Added by you',
        })
        .select()
        .single()
      if (error) throw error

      // The same food the list already has for the recipes (Basmati Rice, when
      // the Costco bag of basmati is added) is what this is bought for: it
      // comes off, and this row says which recipes it is for
      const { data: generated, error: generatedError } = await supabase
        .from('grocery_items')
        .select('id, food_name, for_recipes')
        .eq('list_id', listId)
        .eq('is_manual', false)
        .eq('is_checked', false)
        .is('notes', null)
      if (generatedError) throw generatedError
      const same = (generated ?? []).filter(row => isListedProductOf(row.food_name, name))
      if (same.length > 0) {
        const forRecipes = [...new Set(same.flatMap(row => row.for_recipes ?? []))]
        const { error: deleteError } = await supabase.from('grocery_items').delete().in('id', same.map(row => row.id))
        if (deleteError) throw deleteError
        if (forRecipes.length > 0) {
          const { error: updateError } = await supabase.from('grocery_items').update({ for_recipes: forRecipes }).eq('id', data.id)
          if (updateError) throw updateError
        }
      }
      return data
    },
    onSuccess: (data, { listId, weekStart }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.grocery.items(data.list_id) })
      if (!listId) queryClient.invalidateQueries({ queryKey: queryKeys.grocery.list(membership?.household_id, weekStart) })
    },
  })
}
