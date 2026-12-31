/**
 * Yesterday's date when it was never closed, or null: when it was closed, when
 * someone set it aside ("close-day:<date>"), or when the household has closed
 * no day lately and so does not use closing.
 */
export function yesterdayLeftOpen(today: string, recentlyClosed: string[], setAside: string[]): string | null {
  const day = new Date(today + 'T00:00:00Z')
  day.setUTCDate(day.getUTCDate() - 1)
  const yesterday = day.toISOString().slice(0, 10)
  if (recentlyClosed.length === 0 || recentlyClosed.includes(yesterday) || setAside.includes(`close-day:${yesterday}`)) return null
  return yesterday
}
