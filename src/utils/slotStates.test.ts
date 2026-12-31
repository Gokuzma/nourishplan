import { describe, it, expect } from 'vitest'
import { isOpenSlot, leftoverLink, leftoverSources, leftoversFedBy, plannerLeftoversOf, sameMealBefore, slotLabel, type StateSlot } from './slotStates'

function slot(day_index: number, slot_name: string, over: Partial<StateSlot> = {}): StateSlot {
  return {
    day_index,
    slot_name,
    meal_id: `meal-${day_index}-${slot_name}`,
    fill_source: null,
    is_placeholder: false,
    leftover_of_day: null,
    leftover_of_slot: null,
    meals: { name: `${slot_name} ${day_index}` },
    ...over,
  }
}

describe('leftoverSources', () => {
  it('offers earlier lunches and dinners for a lunch, latest first, up to three days back', () => {
    const sources = leftoverSources([slot(3, 'Dinner'), slot(0, 'Dinner')], 4, 'Lunch')

    expect(sources.map(s => `${s.dayIndex}:${s.slotName}`)).toEqual([
      '3:Dinner', '3:Lunch', '2:Dinner', '2:Lunch', '1:Dinner', '1:Lunch',
    ])
    expect(sources[0].mealName).toBe('Dinner 3')
  })

  it('offers the same day’s lunch for a dinner, and nothing from later meals', () => {
    const sources = leftoverSources([], 0, 'Dinner')
    expect(sources).toEqual([{ dayIndex: 0, slotName: 'Lunch', mealName: null }])
    expect(leftoverSources([], 0, 'Lunch')).toEqual([])
  })

  it('offers a meal that is not planned yet, with no name', () => {
    const sources = leftoverSources([slot(1, 'Dinner', { meal_id: null, meals: null })], 2, 'Lunch')
    expect(sources[0]).toEqual({ dayIndex: 1, slotName: 'Dinner', mealName: null })
  })

  it('keeps breakfast to breakfasts and snacks to snacks', () => {
    expect(leftoverSources([], 2, 'Breakfast').map(s => s.slotName)).toEqual(['Breakfast', 'Breakfast'])
    expect(leftoverSources([], 1, 'Snacks').map(s => s.slotName)).toEqual(['Snacks'])
  })

  it('offers nothing for a meal that already feeds a later one', () => {
    const slots = [slot(0, 'Lunch'), slot(0, 'Dinner'), slot(1, 'Lunch', { leftover_of_day: 0, leftover_of_slot: 'Dinner' })]
    expect(leftoverSources(slots, 0, 'Dinner')).toEqual([])
    expect(leftoverSources(slots, 1, 'Dinner').map(s => `${s.dayIndex}:${s.slotName}`)).toEqual(['0:Dinner', '0:Lunch'])
  })

  it('leaves out meals that are not cooked: leftovers, ready meals and meals left open', () => {
    const slots = [
      slot(1, 'Dinner', { leftover_of_day: 0, leftover_of_slot: 'Dinner' }),
      slot(1, 'Lunch', { fill_source: 'leftover' }),
      slot(0, 'Dinner', { fill_source: 'ready_meal' }),
      slot(0, 'Lunch', { meal_id: null, meals: null, is_placeholder: true }),
    ]
    expect(leftoverSources(slots, 2, 'Lunch')).toEqual([])
  })
})

describe('slot states', () => {
  it('a slot is open only while it holds no meal', () => {
    expect(isOpenSlot({ is_placeholder: true, meal_id: null })).toBe(true)
    expect(isOpenSlot({ is_placeholder: true, meal_id: 'meal-1' })).toBe(false)
    expect(isOpenSlot({ is_placeholder: false, meal_id: null })).toBe(false)
    expect(isOpenSlot(null)).toBe(false)
  })

  it('reads a leftover link only when both parts are set', () => {
    expect(leftoverLink({ leftover_of_day: 0, leftover_of_slot: 'Dinner' })).toEqual({ dayIndex: 0, slotName: 'Dinner' })
    expect(leftoverLink({ leftover_of_day: null, leftover_of_slot: null })).toBeNull()
  })

  it('labels a slot by its weekday, whatever day the week starts on', () => {
    expect(slotLabel('2026-11-29', 0, 'Dinner')).toBe('Sun dinner')
    expect(slotLabel('2026-11-30', 1, 'Lunch')).toBe('Tue lunch')
  })

  it('lists the later meals a meal feeds, in week order', () => {
    const slots = [
      slot(0, 'Dinner'),
      slot(2, 'Lunch', { leftover_of_day: 0, leftover_of_slot: 'Dinner' }),
      slot(1, 'Lunch', { leftover_of_day: 0, leftover_of_slot: 'Dinner' }),
      slot(1, 'Dinner', { leftover_of_day: 1, leftover_of_slot: 'Lunch' }),
    ]
    expect(leftoversFedBy(slots, slots[0], '2026-11-29')).toEqual(['Mon lunch', 'Tue lunch'])
    expect(leftoversFedBy(slots, slots[3], '2026-11-29')).toEqual([])
  })
})

describe('plannerLeftoversOf', () => {
  const at = (day_index: number, slot_name: string, meal_id: string | null, fill_source: string | null) => ({ day_index, slot_name, meal_id, fill_source })
  const week = [
    at(3, 'Dinner', 'chili', null),
    at(4, 'Lunch', 'chili', 'leftover'),
    at(4, 'Dinner', 'chili', 'leftover'),
    at(5, 'Dinner', 'pasta', 'leftover'),
    at(2, 'Dinner', 'chili', 'leftover'),
    at(7, 'Lunch', 'chili', 'leftover'),
    at(5, 'Lunch', 'chili', null),
  ]

  it('finds the later leftovers of the meal cooked at a slot', () => {
    expect(plannerLeftoversOf(week, 3, 'Dinner', 'chili').map(slot => `${slot.day_index} ${slot.slot_name}`)).toEqual(['4 Lunch', '4 Dinner'])
  })

  it('finds nothing when the slot had no meal', () => {
    expect(plannerLeftoversOf(week, 3, 'Dinner', null)).toEqual([])
  })
})

describe('sameMealBefore', () => {
  const shawarma = { meal_id: 'shawarma' }

  it('finds the dinner that was the same meal when its lunch lost the leftovers mark', () => {
    const lunch = slot(2, 'Lunch', shawarma)
    const week = [slot(1, 'Dinner', shawarma), slot(1, 'Lunch'), lunch]
    expect(sameMealBefore(week, lunch)).toMatchObject({ day_index: 1, slot_name: 'Dinner' })
  })

  it('says nothing for marked leftovers, breakfasts, or a meal four days before', () => {
    const marked = slot(2, 'Lunch', { ...shawarma, fill_source: 'leftover', leftover_of_day: 1, leftover_of_slot: 'Dinner' })
    expect(sameMealBefore([slot(1, 'Dinner', shawarma), marked], marked)).toBeNull()
    const eggs = slot(3, 'Breakfast', { meal_id: 'eggs' })
    expect(sameMealBefore([slot(2, 'Breakfast', { meal_id: 'eggs' }), eggs], eggs)).toBeNull()
    const late = slot(5, 'Dinner', shawarma)
    expect(sameMealBefore([slot(1, 'Dinner', shawarma), late], late)).toBeNull()
  })
})
