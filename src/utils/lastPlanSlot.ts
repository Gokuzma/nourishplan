// The meal last opened on the Plan page, kept for the browser tab, so "Add to
// plan" on a recipe starts on that day and meal.

const KEY = 'plan-last-slot'

export interface PlanSlotRef {
  weekStart: string
  dayIndex: number
  slotName: string
}

export function rememberPlanSlot(slot: PlanSlotRef): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(slot))
  } catch {
    // Storage can be unavailable (private window); the dialog then starts on today
  }
}

/** The remembered meal, when it belongs to the given week. */
export function recallPlanSlot(weekStart: string): PlanSlotRef | null {
  try {
    const stored = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as PlanSlotRef | null
    return stored && stored.weekStart === weekStart && typeof stored.dayIndex === 'number' && typeof stored.slotName === 'string' ? stored : null
  } catch {
    return null
  }
}
