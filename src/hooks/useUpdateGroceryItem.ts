import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import type { LabelValues } from '../utils/labelFields'

export interface UpdateGroceryItemInput {
  id: string
  list_id: string
  food_name?: string
  quantity?: number | null
  unit?: string | null
  category?: string
  estimated_cost?: number | null
  /** 'removed' takes a generated row off the list without forgetting it (see missingIngredients.ts). */
  notes?: string | null
  /** "We have it": true with notes 'inventory-covered', false again with "Need it". */
  marked_have?: boolean
  /** The item's label, with its brand and the size of one package (migration 117). */
  label?: LabelValues & { brand: string | null; unit_size: number | null; unit_size_unit: 'g' | 'ml' | null }
}

export function useUpdateGroceryItem() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, list_id, ...updates }: UpdateGroceryItemInput) => {
      const patch: Record<string, unknown> = {}
      if (updates.food_name !== undefined) patch.food_name = updates.food_name
      if (updates.quantity !== undefined) patch.quantity = updates.quantity
      if (updates.unit !== undefined) patch.unit = updates.unit
      // When the user picks a category they implicitly override the auto-classifier.
      if (updates.category !== undefined) {
        patch.category = updates.category
        patch.category_source = 'user'
      }
      if (updates.estimated_cost !== undefined) patch.estimated_cost = updates.estimated_cost
      if (updates.notes !== undefined) patch.notes = updates.notes
      if (updates.marked_have !== undefined) patch.marked_have = updates.marked_have
      if (updates.label !== undefined) Object.assign(patch, updates.label)

      const { data, error } = await supabase
        .from('grocery_items')
        .update(patch)
        .eq('id', id)
        .select()
        .single()
      if (error) throw error
      void list_id
      return data
    },
    // The list shows the change straight away; the save catches up behind it
    // and the row goes back to how it was if the save fails.
    onMutate: async ({ id, list_id, ...updates }) => {
      const key = queryKeys.grocery.items(list_id)
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<{ id: string }[]>(key)
      if (previous) {
        const { label, ...rest } = updates
        const patch = { ...Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined)), ...(label ?? {}) }
        queryClient.setQueryData(key, previous.map(row => (row.id === id ? { ...row, ...patch } : row)))
      }
      return { key, previous }
    },
    onError: (_error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
    },
    onSettled: (_data, _error, { list_id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.grocery.items(list_id) })
    },
  })
}

export function useDeleteGroceryItem() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, list_id }: { id: string; list_id: string }) => {
      const { error } = await supabase.from('grocery_items').delete().eq('id', id)
      if (error) throw error
      void list_id
    },
    // The row disappears at once and comes back if the delete fails
    onMutate: async ({ id, list_id }) => {
      const key = queryKeys.grocery.items(list_id)
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<{ id: string }[]>(key)
      if (previous) queryClient.setQueryData(key, previous.filter(row => row.id !== id))
      return { key, previous }
    },
    onError: (_error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
    },
    onSettled: (_data, _error, { list_id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.grocery.items(list_id) })
    },
  })
}
