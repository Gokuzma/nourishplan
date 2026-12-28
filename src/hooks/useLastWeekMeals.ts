import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { LastWeekMeals } from '../utils/slotStates'

/**
 * The meals planned the week before `weekStart`, for choosing one's leftovers
 * in the first days of this week. Read only while it is asked for.
 */
export function useLastWeekMeals(householdId: string | undefined, weekStart: string, wanted: boolean) {
  return useQuery({
    queryKey: ['last-week-meals', householdId, weekStart],
    queryFn: async (): Promise<LastWeekMeals | null> => {
      const before = new Date(weekStart + 'T00:00:00Z')
      before.setUTCDate(before.getUTCDate() - 7)
      const { data, error } = await supabase
        .from('meal_plans')
        .select('week_start, meal_plan_slots(day_index, slot_name, meal_id, fill_source, is_placeholder, leftover_of_day, leftover_of_slot, cooked_on, meals(name, meal_items(item_type, item_id)))')
        .eq('household_id', householdId!)
        .eq('week_start', before.toISOString().slice(0, 10))
        .maybeSingle()
      if (error) throw error
      return data ? { weekStart: data.week_start, slots: data.meal_plan_slots } : null
    },
    enabled: wanted && !!householdId,
  })
}
