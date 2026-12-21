import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import { MOVED_NOTE } from '../utils/missingIngredients'
import type { GroceryItem } from '../types/database'
import { queryKeys } from '../lib/queryKeys'

type MoveContext = { listId: string; previous: GroceryItem[] | undefined }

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
    // toWeekStart: the week the Grocery page shows as next week
    mutationFn: async ({ item, toWeekStart }: { item: GroceryItem; toWeekStart: string }) => {
      const { data: nextList, error: listError } = await supabase
        .from('grocery_lists')
        .upsert({ household_id: householdId!, week_start: toWeekStart, generated_by: session!.user.id }, { onConflict: 'household_id,week_start', ignoreDuplicates: false })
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
    // The item leaves this week's list at once: the saving takes seconds on a phone
    onMutate: async ({ item }): Promise<MoveContext> => {
      const key = queryKeys.grocery.items(item.list_id)
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<GroceryItem[]>(key)
      queryClient.setQueryData<GroceryItem[]>(key, old =>
        old?.map(row => (row.id === item.id ? { ...row, is_manual: true, is_checked: false, notes: MOVED_NOTE } : row)))
      return { listId: item.list_id, previous }
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.grocery.items(context.listId), context.previous)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['grocery', householdId] })
      queryClient.invalidateQueries({ queryKey: ['grocery-items'] })
    },
  })
}

/**
 * Brings an item on next week's list back to this week's, to buy now: the
 * note left when it was moved becomes the item again (or it goes on as one of
 * the house's own items), and it comes off next week's list.
 */
export function useMoveToThisWeek() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    // toWeekStart: the week the Grocery page shows as this week
    mutationFn: async ({ item, toWeekStart }: { item: GroceryItem; toWeekStart: string }) => {
      const { data: thisList, error: listError } = await supabase
        .from('grocery_lists')
        .upsert({ household_id: householdId!, week_start: toWeekStart, generated_by: session!.user.id }, { onConflict: 'household_id,week_start', ignoreDuplicates: false })
        .select('id')
        .single()
      if (listError) throw listError

      const { data: movedRows, error: movedError } = await supabase
        .from('grocery_items')
        .select('id')
        .eq('list_id', thisList.id)
        .eq('notes', MOVED_NOTE)
        .ilike('food_name', item.food_name)
        .limit(1)
      if (movedError) throw movedError

      const backNote = 'Added by you · moved back from next week'
      if (movedRows && movedRows.length > 0) {
        const { error } = await supabase
          .from('grocery_items')
          .update({ notes: backNote, is_checked: false, quantity: item.quantity, unit: item.unit, estimated_cost: item.estimated_cost })
          .eq('id', movedRows[0].id)
        if (error) throw error
      } else {
        const label = Object.fromEntries(LABEL_COLUMNS.map(column => [column, (item as unknown as Record<string, unknown>)[column] ?? null]))
        const { error } = await supabase.from('grocery_items').insert({
          ...label,
          serving_micronutrients: item.serving_micronutrients ?? {},
          list_id: thisList.id,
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
          notes: item.is_manual && item.notes?.startsWith('Added by you') && !item.notes.includes('moved from last week') ? item.notes : backNote,
          for_recipes: null,
        } as never)
        if (error) throw error
      }

      const { error: deleteError } = await supabase.from('grocery_items').delete().eq('id', item.id)
      if (deleteError) throw deleteError
    },
    // The item leaves next week's list at once
    onMutate: async ({ item }): Promise<MoveContext> => {
      const key = queryKeys.grocery.items(item.list_id)
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<GroceryItem[]>(key)
      queryClient.setQueryData<GroceryItem[]>(key, old => old?.filter(row => row.id !== item.id))
      return { listId: item.list_id, previous }
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.grocery.items(context.listId), context.previous)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['grocery', householdId] })
      queryClient.invalidateQueries({ queryKey: ['grocery-items'] })
    },
  })
}
