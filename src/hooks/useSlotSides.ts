import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'

export interface SlotSide {
  id: string
  plan_id: string
  day_index: number
  slot_name: string
  description: string
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  /** The recipe this is, when it was picked from the recipes; null when it was typed. */
  recipe_id: string | null
  /** Made the day before the meal it goes with. */
  make_day_before?: boolean
  /** The people eating the meal who do not have this (member user or profile ids). */
  not_for?: string[]
}

/**
 * What was added to planned meals this week (a salad with a frozen ready
 * meal, a dessert). One serving counts for everyone eating that meal. One
 * picked from the recipes is bought for; a typed one is not.
 */
export function useSlotSides(planId: string | undefined) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.slotSides.list(householdId, planId),
    queryFn: async (): Promise<SlotSide[]> => {
      const { data, error } = await supabase
        .from('slot_sides')
        .select('id, plan_id, day_index, slot_name, description, calories, protein_g, carbs_g, fat_g, recipe_id, make_day_before, not_for')
        .eq('plan_id', planId!)
        .order('created_at', { ascending: true })
      if (error) throw error
      return (data ?? []) as SlotSide[]
    },
    enabled: !!householdId && !!planId,
  })
}

export function useAddSlotSide() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (params: {
      planId: string
      dayIndex: number
      slotName: string
      description: string
      calories: number
      protein_g: number
      carbs_g: number
      fat_g: number
      recipeId?: string
    }) => {
      const { error } = await supabase.from('slot_sides').insert({
        household_id: householdId!,
        plan_id: params.planId,
        day_index: params.dayIndex,
        slot_name: params.slotName,
        description: params.description,
        calories: params.calories,
        protein_g: params.protein_g,
        carbs_g: params.carbs_g,
        fat_g: params.fat_g,
        recipe_id: params.recipeId ?? null,
        created_by: session!.user.id,
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['slot-sides', householdId] })
    },
  })
}

export function useRemoveSlotSide() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('slot_sides').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['slot-sides', householdId] })
    },
  })
}
