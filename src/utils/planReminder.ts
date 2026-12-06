// The reminder to make next week's plan: from the day before this week's plan
// ends (its sixth day), while next week has no plan.

/** Days from the plan's first day to today: 0 on its first day, 6 on its last. */
export function daysIntoPlan(today: string, weekStart: string): number {
  return Math.round((new Date(today + 'T00:00:00Z').getTime() - new Date(weekStart + 'T00:00:00Z').getTime()) / 86400000)
}

export function nextPlanDue(today: string, weekStart: string, hasNextPlan: boolean): 'tomorrow' | 'today' | null {
  if (hasNextPlan) return null
  const days = daysIntoPlan(today, weekStart)
  if (days === 5) return 'tomorrow'
  if (days === 6) return 'today'
  return null
}
