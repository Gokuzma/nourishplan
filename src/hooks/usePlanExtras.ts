import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'

export interface PlanExtraWithRecipe {
  id: string
  plan_id: string
  day_index: number
  /** The recipe made; null for a plain thing to make, which has a title in its place. */
  recipe_id: string | null
  title?: string | null
  batches: number
  note: string | null
  made_at: string | null
  recipes: { name: string; servings: number } | null
}

/**
 * "Also making": cooking planned for a day of the week that is not a meal
 * (a loaf of bread, cookies for an event). Each is a number of batches of a
 * recipe, where one batch is the recipe as written. The planner leaves them
 * alone and they are no one's nutrition; the grocery list buys for the ones
 * not yet made.
 */
export function usePlanExtras(planId: string | undefined) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.planExtras.list(householdId, planId),
    queryFn: async (): Promise<PlanExtraWithRecipe[]> => {
      const { data, error } = await supabase
        .from('plan_extras')
        .select('id, plan_id, day_index, recipe_id, title, batches, note, made_at, recipes(name, servings)' as 'id, plan_id, day_index, recipe_id, batches, note, made_at, recipes(name, servings)')
        .eq('plan_id', planId!)
        .order('created_at', { ascending: true })
      if (error) throw error
      return (data ?? []).map(row => ({ ...row, batches: Number(row.batches) })) as unknown as PlanExtraWithRecipe[]
    },
    enabled: !!householdId && !!planId,
  })
}

export function useAddPlanExtra() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (params: {
      planId: string
      dayIndex: number
      /** The recipe to make, or null with a title for a plain thing to make. */
      recipeId: string | null
      title?: string | null
      batches: number
      note: string | null
    }) => {
      const { error } = await supabase.from('plan_extras').insert({
        household_id: householdId!,
        plan_id: params.planId,
        day_index: params.dayIndex,
        recipe_id: params.recipeId,
        title: params.recipeId ? null : params.title ?? null,
        batches: params.batches,
        note: params.note,
        created_by: session!.user.id,
      } as never)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['plan-extras', householdId] })
    },
  })
}

export function useUpdatePlanExtra() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, updates }: {
      id: string
      updates: { batches?: number; note?: string | null; made_at?: string | null; title?: string; day_index?: number }
    }) => {
      const { error } = await supabase.from('plan_extras').update(updates as never).eq('id', id)
      if (error) throw error
    },
    // Shown at once (an entry dragged to another day lands there), put right by the refetch if the save fails
    onMutate: ({ id, updates }) => {
      queryClient.setQueriesData<PlanExtraWithRecipe[]>({ queryKey: ['plan-extras', householdId] }, old =>
        old?.map(entry => (entry.id === id ? { ...entry, ...updates } : entry)))
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['plan-extras', householdId] })
    },
  })
}

export function useRemovePlanExtra() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('plan_extras').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['plan-extras', householdId] })
    },
  })
}
