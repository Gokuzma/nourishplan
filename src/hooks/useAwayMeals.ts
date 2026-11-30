import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'

export interface AwayMeal {
  id: string
  plan_id: string
  day_index: number
  slot_name: string
  member_user_id: string | null
  member_profile_id: string | null
  description: string
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
}

/** The person an away meal is for, whichever kind of member they are. */
export function awayMealMemberId(meal: Pick<AwayMeal, 'member_user_id' | 'member_profile_id'>): string {
  return meal.member_user_id ?? meal.member_profile_id ?? ''
}

/**
 * What people plan to eat away from home this week (dinner out and the like).
 * Counted towards that person's nutrition; never cooked or shopped for.
 */
export function useAwayMeals(planId: string | undefined) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.awayMeals.list(householdId, planId),
    queryFn: async (): Promise<AwayMeal[]> => {
      const { data, error } = await supabase
        .from('away_meals')
        .select('id, plan_id, day_index, slot_name, member_user_id, member_profile_id, description, calories, protein_g, carbs_g, fat_g')
        .eq('plan_id', planId!)
        .order('created_at', { ascending: true })
      if (error) throw error
      return (data ?? []) as AwayMeal[]
    },
    enabled: !!householdId && !!planId,
  })
}

export function useAddAwayMeal() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (params: {
      planId: string
      dayIndex: number
      slotName: string
      memberId: string
      memberType: 'user' | 'profile'
      description: string
      calories: number
      protein_g: number
      carbs_g: number
      fat_g: number
    }) => {
      const { error } = await supabase.from('away_meals').insert({
        household_id: householdId!,
        plan_id: params.planId,
        day_index: params.dayIndex,
        slot_name: params.slotName,
        ...(params.memberType === 'user' ? { member_user_id: params.memberId } : { member_profile_id: params.memberId }),
        description: params.description,
        calories: params.calories,
        protein_g: params.protein_g,
        carbs_g: params.carbs_g,
        fat_g: params.fat_g,
        created_by: session!.user.id,
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['away-meals', householdId] })
    },
  })
}

export function useRemoveAwayMeal() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('away_meals').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['away-meals', householdId] })
    },
  })
}
