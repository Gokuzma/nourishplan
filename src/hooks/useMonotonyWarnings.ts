import { useMemo } from 'react'
import { detectMonotony } from '../utils/monotonyDetection'
import type { MonotonyWarning, SlotEntry } from '../utils/monotonyDetection'
import type { SlotWithMeal } from './useMealPlan'
import { isCookedSlot } from '../utils/slotStates'
import { overDishLimit } from '../../supabase/functions/_shared/dishKind'

// The same recipe cooked again and again within the week, or a second recipe
// of the same dish. Last week does not count.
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
    // A different recipe of a dish already on the week: two kinds of pancakes
    const sameDish: MonotonyWarning[] = overDishLimit(
      [...entries].sort((a, b) => a.dayIndex - b.dayIndex).map(e => ({ recipeId: e.recipeId, name: e.recipeName })),
    ).map(extra => ({ recipeId: extra.recipeId, recipeName: extra.name, count: 0, sameDish: { kind: extra.kind, keptNames: extra.keptNames } }))
    return [...detectMonotony(entries, currentWeekStart), ...sameDish]
  }, [slots, currentWeekStart])
}
