import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import type { IngredientSwap, SwapUnit } from '../utils/ingredientSwaps'
import type { ScratchLine } from '../utils/scratchRecipes'
import type { Json } from '../types/database.gen'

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
        .select('id, plan_id, recipe_id, ingredient_name, action, with_name, with_amount, with_unit, with_grams, with_item_id, at_scale, with_recipe_id, scratch_batches, scratch_lines, auto, rule_id')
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
    mutationFn: async (params: {
      planId: string
      recipeId: string
      ingredientName: string
      withName: string | null
      /** How much of the replacement; left out, it keeps the recipe's weight. */
      amount?: { value: number; unit: SwapUnit; grams: number | null; atScale?: number }
      /** Made from scratch: the house's recipe for it, how many batches for one making, and its lines for those batches. */
      scratch?: { recipeId: string; batches: number; lines: ScratchLine[]; atScale?: number }
      /** The very package in the house to use, when there is more than one by the name. */
      itemId?: string | null
    }) => {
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
        with_amount: withName && params.amount ? params.amount.value : null,
        with_unit: withName && params.amount ? params.amount.unit : null,
        with_grams: withName && params.amount ? params.amount.grams : null,
        with_item_id: withName ? params.itemId ?? null : null,
        at_scale: withName && params.amount ? params.amount.atScale ?? null : withName && params.scratch ? params.scratch.atScale ?? null : null,
        with_recipe_id: withName && params.scratch ? params.scratch.recipeId : null,
        scratch_batches: withName && params.scratch ? params.scratch.batches : null,
        scratch_lines: withName && params.scratch ? (params.scratch.lines as unknown as Json) : null,
        created_by: session!.user.id,
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ingredient-swaps', householdId] })
      // The week's meals are read through the changes: their calories follow
      queryClient.invalidateQueries({ queryKey: ['meal-plan-slots'] })
    },
  })
}

/** Adds an ingredient to a recipe for this week. */
export function useAddPlanIngredient() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (params: {
      planId: string
      recipeId: string
      name: string
      amount?: { value: number; unit: SwapUnit; grams: number | null; atScale?: number }
    }) => {
      const { error } = await supabase.from('plan_ingredient_swaps').insert({
        household_id: householdId!,
        plan_id: params.planId,
        recipe_id: params.recipeId,
        ingredient_name: params.name.trim(),
        action: 'add',
        with_name: null,
        with_amount: params.amount?.value ?? null,
        with_unit: params.amount?.unit ?? null,
        with_grams: params.amount?.grams ?? null,
        at_scale: params.amount?.atScale ?? null,
        created_by: session!.user.id,
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ingredient-swaps', householdId] })
      // The week's meals are read through the changes: their calories follow
      queryClient.invalidateQueries({ queryKey: ['meal-plan-slots'] })
    },
  })
}

/** A new amount for something added to a recipe this week (more of the ground beef), kept where it is. */
export function useUpdatePlanIngredientAmount() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (params: {
      id: string
      amount: { value: number; unit: SwapUnit; grams: number | null; atScale?: number }
      /** For a swap: the package in the house to use; left out, the one it names stays. */
      itemId?: string | null
    }) => {
      const { error } = await supabase
        .from('plan_ingredient_swaps')
        .update({
          with_amount: params.amount.value,
          with_unit: params.amount.unit,
          with_grams: params.amount.grams,
          at_scale: params.amount.atScale ?? null,
          ...(params.itemId !== undefined ? { with_item_id: params.itemId } : {}),
        })
        .eq('id', params.id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ingredient-swaps', householdId] })
      queryClient.invalidateQueries({ queryKey: ['meal-plan-slots'] })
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
      // The week's meals are read through the changes: their calories follow
      queryClient.invalidateQueries({ queryKey: ['meal-plan-slots'] })
    },
  })
}
