// What the planner is told to weigh first: kept on this device per household.

export const DEFAULT_PRIORITIES = ['Nutrition', 'Preferences', 'Budget', 'Variety', 'Inventory']

export function getPriorityOrder(householdId: string): string[] {
  try {
    const stored = localStorage.getItem(`plan-priority-order-${householdId}`)
    if (stored) {
      const parsed = JSON.parse(stored) as string[]
      if (Array.isArray(parsed) && parsed.length === DEFAULT_PRIORITIES.length) return parsed
    }
  } catch {
    // ignore
  }
  return DEFAULT_PRIORITIES
}
