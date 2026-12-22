import { createContext, useContext } from 'react'
import type { SlotWithMeal } from '../../hooks/useMealPlan'

/** The week a side belongs to: its meals, and who eats each one. */
export interface WeekSides {
  planId: string | undefined
  weekStart: string
  slots: SlotWithMeal[]
  /** The people eating each meal, by slot id. */
  eaterIdsBySlotId: Map<string, string[]>
}

/** Given by the Plan and Today pages, so a side on a card can tell what other meals it is cooked for. */
export const WeekSidesContext = createContext<WeekSides | null>(null)

export const useWeekSides = () => useContext(WeekSidesContext)
