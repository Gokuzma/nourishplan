import { describe, it, expect } from 'vitest'
import { nextPlanDue } from './planReminder'

describe('nextPlanDue', () => {
  it('reminds from the day before the plan ends', () => {
    expect(nextPlanDue('2026-12-10', '2026-12-06', false)).toBeNull()
    expect(nextPlanDue('2026-12-11', '2026-12-06', false)).toBe(1)
    expect(nextPlanDue('2026-12-12', '2026-12-06', false)).toBe(0)
  })

  it('reminds from the day chosen for the plan', () => {
    expect(nextPlanDue('2026-12-08', '2026-12-06', false, 3)).toBeNull()
    expect(nextPlanDue('2026-12-09', '2026-12-06', false, 3)).toBe(3)
  })

  it('stays quiet once next week has a plan, and after the plan', () => {
    expect(nextPlanDue('2026-12-11', '2026-12-06', true)).toBeNull()
    expect(nextPlanDue('2026-12-13', '2026-12-06', false)).toBeNull()
  })
})
