import { useMemo } from 'react'
import { detectMonotony } from '../utils/monotonyDetection'
import type { MonotonyWarning, SlotEntry } from '../utils/monotonyDetection'
import type { SlotWithMeal } from './useMealPlan'
import { isCookedSlot } from '../utils/slotStates'

// The same recipe cooked again and again within the week. Last week does not count.
export function useMonotonyWarnings(
  slots: SlotWithMeal[],
  currentWeekStart: string,
): MonotonyWarning[] {
  return useMemo(() => {
    // Only meals cooked at their own slot: eating the leftovers or a ready meal is not a repeat
    const entries: SlotEntry[] = slots
      .filter(s => isCookedSlot(s))
      .map(s => ({
        recipeId: s.meal_id ?? s.meals!.id,
        recipeName: s.meals!.name,
        weekStart: currentWeekStart,
        dayIndex: s.day_index,
      }))
    return detectMonotony(entries, currentWeekStart)
  }, [slots, currentWeekStart])
}
