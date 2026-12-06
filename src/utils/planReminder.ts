// The reminder to make next week's plan: from the day chosen when the plan was
// made (by default its sixth day, the day before it ends), while next week has no plan.

/** The day of the plan's week the reminder starts on when none was chosen: the day before it ends. */
export const DEFAULT_REMINDER_DAY = 5

/** Days from the plan's first day to today: 0 on its first day, 6 on its last. */
export function daysIntoPlan(today: string, weekStart: string): number {
  return Math.round((new Date(today + 'T00:00:00Z').getTime() - new Date(weekStart + 'T00:00:00Z').getTime()) / 86400000)
}

/** Days left until the plan ends (0 on its last day) when the reminder is due; null when it is not. */
export function nextPlanDue(today: string, weekStart: string, hasNextPlan: boolean, reminderDay: number | null = null): number | null {
  if (hasNextPlan) return null
  const days = daysIntoPlan(today, weekStart)
  if (days < (reminderDay ?? DEFAULT_REMINDER_DAY) || days > 6) return null
  return 6 - days
}
