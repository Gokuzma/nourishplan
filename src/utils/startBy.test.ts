import { describe, it, expect } from 'vitest'
import { startBy } from './startBy'

const step = (minutes: number) => ({ id: `s${minutes}`, text: 'step', duration_minutes: minutes, is_active: false, ingredients_used: [], equipment: [] })

describe('startBy', () => {
  it('times a slow cooker dinner back from 6 pm, to the quarter hour', () => {
    // The chicken soup: 5 + 420 + 5 + 35 + 2 + 1 minutes
    expect(startBy([step(5), step(420), step(5), step(35), step(2), step(1)], 'Dinner')).toEqual({ start: '10:00 am', eatAt: '6:00 pm', totalMinutes: 468 })
  })

  it('says nothing for a quick recipe, a snack, or steps with no times', () => {
    expect(startBy([step(30), step(20)], 'Dinner')).toBeNull()
    expect(startBy([step(300)], 'Snacks')).toBeNull()
    expect(startBy(null, 'Dinner')).toBeNull()
  })
})
