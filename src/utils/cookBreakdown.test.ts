import { describe, it, expect } from 'vitest'
import { cookBreakdown } from './cookBreakdown'

const slot = (id: string, day_index: number, slot_name: string, extra: Record<string, unknown> = {}) => ({
  id, day_index, slot_name, slot_order: slot_name === 'Lunch' ? 1 : 2, meal_id: 'm1', fill_source: null as string | null,
  is_placeholder: false, leftover_of_day: null as number | null, leftover_of_slot: null as string | null, meals: { name: 'Curry' }, ...extra,
})
const eaters = new Map([
  ['cook', [{ memberName: 'A', servings: 1.5 }, { memberName: 'B', servings: 1 }]],
  ['linked', [{ memberName: 'A', servings: 1.5 }]],
  ['planned', [{ memberName: 'B', servings: 1 }]],
])

describe('cookBreakdown', () => {
  const cook = slot('cook', 0, 'Dinner')
  const linked = slot('linked', 1, 'Lunch', { leftover_of_day: 0, leftover_of_slot: 'Dinner' })
  const planned = slot('planned', 2, 'Lunch', { fill_source: 'leftover' })
  const slots = [cook, linked, planned]

  it('lists the cooked meal, then each meal eating its leftovers', () => {
    const { groups } = cookBreakdown(cook, slots, eaters, '2026-11-30')
    expect(groups).toMatchObject([
      { label: 'Mon dinner', people: [{ name: 'A', servings: 1.5 }, { name: 'B', servings: 1 }] },
      { label: 'Tue lunch', people: [{ name: 'A', servings: 1.5 }] },
      { label: 'Wed lunch', people: [{ name: 'B', servings: 1 }] },
    ])
  })

  it('answers for the cooked meal when asked about a leftovers meal', () => {
    expect(cookBreakdown(linked, slots, eaters, '2026-11-30').cooked.id).toBe('cook')
    expect(cookBreakdown(planned, slots, eaters, '2026-11-30').cooked.id).toBe('cook')
  })
})

describe('cookBreakdown with guests', () => {
  it('lists the guests as one entry at their own meal', () => {
    const cook = slot('cook', 0, 'Dinner')
    const linked = slot('linked', 1, 'Lunch', { leftover_of_day: 0, leftover_of_slot: 'Dinner' })
    const { groups } = cookBreakdown(cook, [cook, linked], eaters, '2026-11-30', new Map([['cook', { adults: 3, children: 1, servings: 3.5 }]]))
    expect(groups[0].people.at(-1)).toMatchObject({ name: 'Guests: 3 adults, 1 child', servings: 3.5 })
    expect(groups[0].people).toHaveLength(3)
    expect(groups[1].people).toHaveLength(1)
  })
})
