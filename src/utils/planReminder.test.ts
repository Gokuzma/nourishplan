import { describe, it, expect } from 'vitest'
import { nextPlanDue } from './planReminder'

describe('nextPlanDue', () => {
  it('reminds from the day before the plan ends', () => {
    expect(nextPlanDue('2026-12-10', '2026-12-06', false)).toBeNull()
    expect(nextPlanDue('2026-12-11', '2026-12-06', false)).toBe('tomorrow')
    expect(nextPlanDue('2026-12-12', '2026-12-06', false)).toBe('today')
  })

  it('stays quiet once next week has a plan', () => {
    expect(nextPlanDue('2026-12-11', '2026-12-06', true)).toBeNull()
  })
})
