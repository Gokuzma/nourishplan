// What the planner is told to weigh first, and how its picks are mixed: kept
// on this device per household, set in the panels under Plan.

export const DEFAULT_PRIORITIES = ['Nutrition', 'Preferences', 'Budget', 'Variety', 'Inventory']

export interface RecipeMix {
  favorites: number
  liked: number
  novel: number
}

export const DEFAULT_MIX: RecipeMix = { favorites: 50, liked: 30, novel: 20 }

export function isValidMix(value: unknown): value is RecipeMix {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    typeof v.favorites === 'number' &&
    Number.isFinite(v.favorites) &&
    typeof v.liked === 'number' &&
    Number.isFinite(v.liked) &&
    typeof v.novel === 'number' &&
    Number.isFinite(v.novel)
  )
}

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

export function getRecipeMix(householdId: string): RecipeMix {
  try {
    const stored = localStorage.getItem(`plan-recipe-mix-${householdId}`)
    if (stored) {
      const parsed = JSON.parse(stored) as unknown
      if (isValidMix(parsed)) {
        const sum = parsed.favorites + parsed.liked + parsed.novel
        if (Math.abs(sum - 100) <= 1) {
          return { favorites: parsed.favorites, liked: parsed.liked, novel: parsed.novel }
        }
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_MIX
}
