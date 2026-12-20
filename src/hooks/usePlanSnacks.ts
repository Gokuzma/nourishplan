import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useHousehold } from './useHousehold'
import { planSlotNames, type DefaultSlotName } from '../utils/mealPlan'
import { localToday } from '../utils/localDate'

/**
 * Whether the household plans snacks (households.plan_snacks), and the meals
 * the plan shows and fills because of it. On until the household is read.
 */
export function usePlanSnacks(): { planSnacks: boolean; slotNames: DefaultSlotName[] } {
  const { data: membership } = useHousehold()
  const planSnacks = membership?.households?.plan_snacks !== false
  return { planSnacks, slotNames: planSlotNames(planSnacks) }
}

/**
 * Turns snacks on or off for the household (set_plan_snacks, migration 161).
 * Off also takes the unlocked snacks planned from today on off the plan, so
 * every week's slots, sides and the grocery list are read again.
 */
export function useSetPlanSnacks() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (on: boolean): Promise<number> => {
      const { data, error } = await supabase.rpc('set_plan_snacks' as never, { p_on: on, p_today: localToday() } as never)
      if (error) throw error
      return (data as unknown as number) ?? 0
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['household'] })
      queryClient.invalidateQueries({ queryKey: ['meal-plan'] })
      queryClient.invalidateQueries({ queryKey: ['meal-plan-slots'] })
      queryClient.invalidateQueries({ queryKey: ['slot-sides'] })
      queryClient.invalidateQueries({ queryKey: ['grocery'] })
      queryClient.invalidateQueries({ queryKey: ['grocery-items'] })
    },
  })
}
