import { describe, it, expect } from 'vitest'
import { guestCount, guestIds, guestKey, guestsByMeal, guestServing, guestsText } from './guests'

describe('guests', () => {
  it('counts an adult as one serving and a child as half, each with an id of their own', () => {
    const ids = guestIds({ adults: 2, children: 1 })
    expect(new Set(ids).size).toBe(3)
    expect(ids.map(guestServing)).toEqual([1, 1, 0.5])
    expect(guestServing('b0baa297-e124-40cd-9bae-ddc204cfa9f1')).toBeUndefined()
    expect(guestIds(null)).toEqual([])
    expect(guestCount(undefined)).toBe(0)
  })

  it('says who is coming', () => {
    expect(guestsText({ adults: 3, children: 1 })).toBe('3 adults, 1 child')
    expect(guestsText({ adults: 1, children: 0 })).toBe('1 adult')
    expect(guestsText({ adults: 0, children: 2 })).toBe('2 children')
  })

  it('places stored rows in the plan week, which can start on any day', () => {
    const rows = [
      { day_of_week: 0, slot_name: 'Lunch', adults: 3, children: 0 },
      { day_of_week: 1, slot_name: 'Snack', adults: 0, children: 2 },
      { day_of_week: 2, slot_name: 'Dinner', adults: 0, children: 0 },
    ]
    // 2026-12-21 is a Monday: its Sunday is the last day
    expect([...guestsByMeal(rows, '2026-12-21').keys()]).toEqual(['6:Lunch', '0:Snacks'])
    expect(guestKey(0, 'Snack')).toBe(guestKey(0, 'Snacks'))
  })
})
