import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import { queryKeys } from '../lib/queryKeys'
import { getWeekStart } from '../utils/mealPlan'
import { localToday } from '../utils/localDate'

function addDays(date: string, days: number): string {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function useCreateSpendLog() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async (params: {
      recipe_id?: string
      amount: number
      is_partial: boolean
      log_date?: string
      source?: 'cook' | 'grocery'
      /** Which week a shop counts towards, when chosen; otherwise the last-day rule decides */
      for_week?: 'this' | 'next'
    }) => {
      const userId = session?.user.id
      if (!userId) throw new Error('Not authenticated')
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')
      const logDate = params.log_date ?? localToday()
      const dayWeekStart = getWeekStart(
        new Date(logDate + 'T00:00:00Z'),
        membership?.households?.week_start_day ?? 0
      )
      // A shop on a week's last day is for the week ahead, as the Grocery
      // page's list is then: its spend counts against next week's budget
      const forNext = params.for_week
        ? params.for_week === 'next'
        : params.source === 'grocery' && logDate >= addDays(dayWeekStart, 6)
      const weekStart = forNext ? addDays(dayWeekStart, 7) : dayWeekStart
      const { data, error } = await supabase
        .from('spend_logs')
        .insert({
          household_id: householdId,
          logged_by: userId,
          log_date: logDate,
          week_start: weekStart,
          source: params.source ?? 'cook',
          recipe_id: params.recipe_id ?? null,
          amount: params.amount,
          is_partial: params.is_partial,
        })
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: (data) => {
      const householdId = membership?.household_id
      if (householdId) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.weeklySpend.root(householdId, data.week_start),
        })
        queryClient.invalidateQueries({
          queryKey: queryKeys.spendLogs.byWeek(householdId, data.week_start),
        })
      }
    },
  })
}
