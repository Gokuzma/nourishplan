import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useHousehold } from './useHousehold'
import { queryKeys } from '../lib/queryKeys'
import { combineItems, pairsAfterCombine, pairsOnLine, splitItem, type SameAsRow } from '../utils/groceryCombine'
import type { GroceryItem } from '../types/database'
import type { Json } from '../types/database.gen'

/** Lines that cannot be added together; the message says why, in words for the page. */
export class CannotCombine extends Error {}

async function fetchSameAs(householdId: string): Promise<SameAsRow[]> {
  const { data, error } = await supabase
    .from('grocery_same_as')
    .select('id, name, same_as')
    .eq('household_id', householdId)
    .order('same_as')
    .order('name')
  if (error) throw error
  return data ?? []
}

/** The foods the household combined on the grocery list by hand: `name` is bought as `same_as`. */
export function useGrocerySameAs() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.grocery.sameAs(householdId),
    queryFn: () => fetchSameAs(householdId!),
    enabled: !!householdId,
  })
}

// The list's rows and the remembered pairs both change
function useRefresh() {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()
  return (listId?: string) => {
    if (listId) queryClient.invalidateQueries({ queryKey: queryKeys.grocery.items(listId) })
    queryClient.invalidateQueries({ queryKey: queryKeys.grocery.sameAs(membership?.household_id) })
  }
}

/**
 * Adds lines of the list to another: the amounts, costs and recipes go onto
 * `target`, the other lines come off, and each of their names is remembered
 * as bought with the target, so the next list keeps them on one line.
 */
export function useCombineGroceryItems() {
  const { data: membership } = useHousehold()
  const refresh = useRefresh()

  return useMutation({
    mutationFn: async ({ target, others }: { target: GroceryItem; others: GroceryItem[] }) => {
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')
      const combined = combineItems(target, others)
      if ('problem' in combined) throw new CannotCombine(combined.problem)

      const { combined_from, ...patch } = combined.patch
      const { error: updateError } = await supabase
        .from('grocery_items')
        .update({ ...patch, combined_from: combined_from as unknown as Json })
        .eq('id', target.id)
      if (updateError) throw updateError
      const { error: deleteError } = await supabase.from('grocery_items').delete().in('id', others.map(other => other.id))
      if (deleteError) throw deleteError

      const changes = pairsAfterCombine(await fetchSameAs(householdId), combined_from.rows.map(row => row.food_name), target.food_name)
      if (changes.remove.length > 0) {
        const { error } = await supabase.from('grocery_same_as').delete().in('id', changes.remove)
        if (error) throw error
      }
      for (const change of changes.repoint) {
        const { error } = await supabase.from('grocery_same_as').update({ same_as: change.same_as }).eq('id', change.id)
        if (error) throw error
      }
      if (changes.add.length > 0) {
        const { error } = await supabase.from('grocery_same_as').insert(changes.add.map(pair => ({ ...pair, household_id: householdId })))
        if (error) throw error
      }
    },
    onSettled: (_data, _error, { target }) => refresh(target.list_id),
  })
}

/**
 * Splits a combined line. The names stop being bought together; when the
 * line was combined on this list, the lines it was made from come back as
 * they were. Gives whether they did: a line the list was generated with is
 * only split when the list is next regenerated.
 */
export function useSplitGroceryItem() {
  const { data: membership } = useHousehold()
  const refresh = useRefresh()

  return useMutation({
    mutationFn: async ({ item }: { item: GroceryItem }): Promise<{ putBack: boolean }> => {
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')
      const pairs = pairsOnLine(await fetchSameAs(householdId), item.food_name)
      if (pairs.length > 0) {
        const { error } = await supabase.from('grocery_same_as').delete().in('id', pairs.map(pair => pair.id))
        if (error) throw error
      }
      const split = splitItem(item)
      if (!split) return { putBack: false }
      const { error: insertError } = await supabase
        .from('grocery_items')
        .insert(split.rows.map(row => ({ ...row, serving_micronutrients: row.serving_micronutrients ?? {} })))
      if (insertError) throw insertError
      const { error: updateError } = await supabase.from('grocery_items').update(split.patch).eq('id', item.id)
      if (updateError) throw updateError
      return { putBack: true }
    },
    onSettled: (_data, _error, { item }) => refresh(item.list_id),
  })
}

/** Forgets one remembered pair: the two names get a line each when the list is next made. */
export function useKeepApart() {
  const refresh = useRefresh()

  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      const { error } = await supabase.from('grocery_same_as').delete().eq('id', id)
      if (error) throw error
    },
    onSettled: () => refresh(),
  })
}
