import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { useHousehold } from './useHousehold'

/**
 * One change to the plan the planner suggested. Nothing is applied until it is accepted.
 * It puts a recipe (recipe_id, recipe_name) or a food from the house
 * (inventory_item_id, item_name) in the slot, never both.
 */
export interface PlanChatChange {
  day_index: number
  slot_name: string
  recipe_id?: string
  recipe_name?: string
  inventory_item_id?: string
  item_name?: string
  current_meal: string | null
  /** Per serving; null for a food from the house with no nutrition recorded. */
  calories: number | null
  protein: number | null
  reason: string
}

export interface PlanChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  changes: PlanChatChange[]
  created_at: string
}

/** The conversation about one week's plan, oldest first. */
export function usePlanChatMessages(planId: string | undefined) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.planChat.list(householdId, planId),
    queryFn: async (): Promise<PlanChatMessage[]> => {
      const { data, error } = await supabase
        .from('plan_chat_messages')
        .select('id, role, content, changes, created_at')
        .eq('plan_id', planId!)
        .order('created_at', { ascending: true })
      if (error) throw error
      return (data ?? []) as unknown as PlanChatMessage[]
    },
    enabled: !!householdId && !!planId,
  })
}

export function useSendPlanChat() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (params: { planId: string; message: string; cookScales?: Record<string, number> }) => {
      const { data, error } = await supabase.functions.invoke('plan-chat', {
        body: { householdId, planId: params.planId, message: params.message, cookScales: params.cookScales },
      })
      if (error) throw error
      if (!data?.success) throw new Error(data?.error ?? 'The planner could not answer just now. Try again in a moment.')
      return data as { success: true; reply: string; changes: PlanChatChange[] }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['plan-chat', householdId] })
    },
  })
}
