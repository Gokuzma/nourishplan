import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { guestCount, type MealGuestRow, type MealGuests } from '../utils/guests'

/** The guests set for one week's meals, on the day's schedule. */
export function useMealGuests(householdId: string | undefined, weekStart: string) {
  return useQuery({
    queryKey: queryKeys.mealGuests.forWeek(householdId, weekStart),
    queryFn: async (): Promise<MealGuestRow[]> => {
      const { data, error } = await supabase
        .from('meal_guests')
        .select('day_of_week, slot_name, adults, children')
        .eq('household_id', householdId!)
        .eq('week_start', weekStart)
      if (error) throw error
      return data ?? []
    },
    enabled: !!householdId && !!weekStart,
  })
}

interface SaveDayGuestsParams {
  householdId: string
  weekStart: string
  dayOfWeek: number
  /** The meals whose guests were changed, by schedule slot name ("Snack"); nobody clears a meal. */
  changes: Map<string, MealGuests>
}

/** Saves one day's changed guests: a meal with none left has no row. */
export function useSaveDayGuests() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ householdId, weekStart, dayOfWeek, changes }: SaveDayGuestsParams) => {
      const set = [...changes].filter(([, guests]) => guestCount(guests) > 0)
      const cleared = [...changes].filter(([, guests]) => guestCount(guests) === 0).map(([slotName]) => slotName)
      if (set.length > 0) {
        const { error } = await supabase.from('meal_guests').upsert(
          set.map(([slotName, guests]) => ({
            household_id: householdId,
            week_start: weekStart,
            day_of_week: dayOfWeek,
            slot_name: slotName,
            adults: guests.adults,
            children: guests.children,
          })),
          { onConflict: 'household_id,week_start,day_of_week,slot_name' },
        )
        if (error) throw error
      }
      if (cleared.length > 0) {
        const { error } = await supabase
          .from('meal_guests')
          .delete()
          .eq('household_id', householdId)
          .eq('week_start', weekStart)
          .eq('day_of_week', dayOfWeek)
          .in('slot_name', cleared)
        if (error) throw error
      }
    },
    onSuccess: (_data, params) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.mealGuests.all(params.householdId) })
    },
  })
}
