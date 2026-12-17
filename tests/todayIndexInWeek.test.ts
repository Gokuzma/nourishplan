import { describe, it, expect } from 'vitest'
import { todayIndexInWeek } from '../src/utils/mealPlan'

describe('todayIndexInWeek', () => {
  it('is today\'s place in a week that starts on a Monday', () => {
    expect(todayIndexInWeek('2026-12-14', '2026-12-17')).toBe(3)
  })
  it('is the first and last day at the week\'s edges', () => {
    expect(todayIndexInWeek('2026-12-14', '2026-12-14')).toBe(0)
    expect(todayIndexInWeek('2026-12-14', '2026-12-20')).toBe(6)
  })
  it('opens another week on its first day', () => {
    expect(todayIndexInWeek('2026-12-21', '2026-12-17')).toBe(0)
    expect(todayIndexInWeek('2026-12-07', '2026-12-17')).toBe(0)
  })
})
