import { createContext, useContext } from 'react'
import type { SlotWithMeal } from '../../hooks/useMealPlan'
import type { MealGuests, SlotGuests } from '../../utils/guests'

/** The week a side belongs to: its meals, and who eats each one. */
export interface WeekSides {
  planId: string | undefined
  weekStart: string
  slots: SlotWithMeal[]
  /** Everyone eating each meal, its guests among them (guestIds), by slot id. */
  eaterIdsBySlotId: Map<string, string[]>
  /** The guests at each planned meal, by slot id. */
  guestsBySlotId?: Map<string, SlotGuests>
  /** The guests at each meal of the week, planned or not, by guestKey. */
  guestsByMeal?: Map<string, MealGuests>
}

/** Given by the Plan and Today pages, so a side on a card can tell what other meals it is cooked for. */
export const WeekSidesContext = createContext<WeekSides | null>(null)

export const useWeekSides = () => useContext(WeekSidesContext)

/** Everyone having a meal, for what goes with it: its guests too, where the page knows of them. */
export function atTheMeal(week: WeekSides | null, side: { plan_id: string; day_index: number; slot_name: string }, familyIds: string[]): string[] {
  if (!week || week.planId !== side.plan_id) return familyIds
  const slot = week.slots.find(candidate => candidate.day_index === side.day_index && candidate.slot_name === side.slot_name)
  return (slot && week.eaterIdsBySlotId.get(slot.id)) ?? familyIds
}
