import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'

/**
 * Mutation to set how many extra servings a planned meal makes for the
 * freezer (0 to 20). The Plan page, the grocery list and Cook Mode read it
 * from the slot.
 */
export function useSetSlotFreezerPortions() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      slotId,
      portions,
    }: {
      slotId: string
      portions: number
      planId: string
    }): Promise<void> => {
      const { error } = await supabase
        .from('meal_plan_slots')
        .update({ freezer_portions: Math.min(20, Math.max(0, Math.round(portions))) })
        .eq('id', slotId)

      if (error) throw error
    },
    onSuccess: (_, { planId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.mealPlan.slots(planId) })
    },
  })
}
