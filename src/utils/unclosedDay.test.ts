import { describe, it, expect } from 'vitest'
import { yesterdayLeftOpen } from './unclosedDay'

describe('yesterdayLeftOpen', () => {
  it('gives yesterday when it was never closed, across a new year too', () => {
    expect(yesterdayLeftOpen('2026-12-31', ['2026-12-29', '2026-12-27'], [])).toBe('2026-12-30')
    expect(yesterdayLeftOpen('2027-01-01', ['2026-12-30'], [])).toBe('2026-12-31')
  })

  it('says nothing once yesterday is closed or set aside, or for a household that never closes a day', () => {
    expect(yesterdayLeftOpen('2026-12-31', ['2026-12-30'], [])).toBeNull()
    expect(yesterdayLeftOpen('2026-12-31', ['2026-12-29'], ['close-day:2026-12-30'])).toBeNull()
    expect(yesterdayLeftOpen('2026-12-31', [], [])).toBeNull()
  })
})
