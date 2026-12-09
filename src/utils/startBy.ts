import { parseStepsSafely } from './recipeSteps'

/** When each meal is eaten, as an hour of the day: a long cook is timed back from it. */
const EAT_HOUR: Record<string, number> = { Breakfast: 8, Lunch: 12, Dinner: 18 }
/** A recipe taking this long in all (a slow cooker, a braise) gets a time to start it by. */
export const LONG_COOK_MINUTES = 180

function clock(minutes: number): string {
  const hour = Math.floor(minutes / 60)
  const minute = minutes % 60
  const suffix = hour >= 12 ? 'pm' : 'am'
  return `${hour % 12 === 0 ? 12 : hour % 12}:${String(minute).padStart(2, '0')} ${suffix}`
}

/**
 * When to start a long recipe so it is ready for its meal: the meal's usual
 * time less every step's minutes, rounded down to the quarter hour. Null for a
 * recipe under LONG_COOK_MINUTES, with no step times, or for a meal with no
 * usual time (snacks).
 */
export function startBy(instructions: unknown, slotName: string): { start: string; eatAt: string; totalMinutes: number } | null {
  const eatHour = EAT_HOUR[slotName]
  const steps = parseStepsSafely(instructions)
  if (eatHour == null || !steps) return null
  const totalMinutes = steps.reduce((sum, step) => sum + step.duration_minutes, 0)
  if (totalMinutes < LONG_COOK_MINUTES) return null
  const start = Math.floor((eatHour * 60 - totalMinutes) / 15) * 15
  if (start < 0) return null
  return { start: clock(start), eatAt: clock(eatHour * 60), totalMinutes }
}
