import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import type { IngredientSwap } from '../utils/ingredientSwaps'

/**
 * This week's changes to recipe ingredients: something used in place of an
 * ingredient, or an ingredient left out. They belong to the plan, so the
 * recipes stay as written.
 */
export function useIngredientSwaps(planId: string | undefined) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: ['ingredient-swaps', householdId, planId],
    queryFn: async (): Promise<IngredientSwap[]> => {
      const { data, error } = await supabase
        .from('plan_ingredient_swaps')
        .select('id, plan_id, recipe_id, ingredient_name, action, with_name')
        .eq('plan_id', planId!)
        .order('created_at', { ascending: true })
      if (error) throw error
      return (data ?? []) as IngredientSwap[]
    },
    enabled: !!householdId && !!planId,
  })
}

/** Sets the change for one ingredient of a recipe this week: `withName` null leaves it out. */
export function useSetIngredientSwap() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (params: { planId: string; recipeId: string; ingredientName: string; withName: string | null }) => {
      const withName = params.withName?.trim() || null
      // One change per ingredient: the earlier one goes first
      const { error: clearError } = await supabase
        .from('plan_ingredient_swaps')
        .delete()
        .eq('plan_id', params.planId)
        .eq('recipe_id', params.recipeId)
        .ilike('ingredient_name', params.ingredientName.replace(/[%_\\]/g, match => `\\${match}`))
      if (clearError) throw clearError
      const { error } = await supabase.from('plan_ingredient_swaps').insert({
        household_id: householdId!,
        plan_id: params.planId,
        recipe_id: params.recipeId,
        ingredient_name: params.ingredientName,
        action: withName ? 'swap' : 'omit',
        with_name: withName,
        created_by: session!.user.id,
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ingredient-swaps', householdId] })
    },
  })
}

export function useRemoveIngredientSwap() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('plan_ingredient_swaps').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ingredient-swaps', householdId] })
    },
  })
}
