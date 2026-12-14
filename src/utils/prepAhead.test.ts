import { describe, it, expect } from 'vitest'
import { prepNotices } from './prepAhead'

const slot = (day_index: number, slot_name: string, recipeId: string, name: string, over: object = {}) => ({
  id: `slot-${day_index}-${slot_name}`,
  day_index,
  slot_name,
  meal_id: `meal-${recipeId}`,
  fill_source: null,
  leftover_of_day: null,
  meals: { name, meal_items: [{ item_type: 'recipe', item_id: recipeId }] },
  ...over,
})

// Week of Monday 2026-11-30: day 2 is Wednesday
const slots = [
  slot(2, 'Breakfast', 'oats', 'Overnight Oats'),
  slot(3, 'Breakfast', 'oats', 'Overnight Oats'),
  slot(4, 'Breakfast', 'oats', 'Overnight Oats'),
  slot(5, 'Breakfast', 'oats', 'Overnight Oats'),
  slot(3, 'Dinner', 'tacos', 'Tacos'),
  slot(3, 'Lunch', 'salad', 'Jar Salad', { fill_source: 'make_ahead' }),
  slot(4, 'Lunch', 'oats', 'Overnight Oats', { fill_source: 'leftover' }),
]

describe('prepNotices', () => {
  it('lists tomorrow as tonight\'s prep and the day after as possible now, and nothing further off', () => {
    const notices = prepNotices(slots, new Set(['oats']), 2, '2026-11-30', new Map([['slot-3-Breakfast', 1.5]]))
    expect(notices.map(notice => `${notice.meal} ${notice.when} ${notice.tonight ? 'tonight' : 'can also'} x${notice.scale}`)).toEqual([
      'Overnight Oats Thu breakfast tonight x1.5',
      'Jar Salad Thu lunch tonight x1',
      'Overnight Oats Fri breakfast can also x1',
    ])
  })

  it('reaches into next week from the last day of this one: its first day comes as day 7', () => {
    const nextWeek = [slot(7, 'Breakfast', 'oats', 'Overnight Oats'), slot(8, 'Breakfast', 'oats', 'Overnight Oats'), slot(9, 'Breakfast', 'oats', 'Overnight Oats')]
    const notices = prepNotices(nextWeek, new Set(['oats']), 6, '2026-11-30')
    expect(notices.map(notice => `${notice.when} ${notice.tonight ? 'tonight' : 'can also'}`)).toEqual(['Mon breakfast tonight', 'Tue breakfast can also'])
  })

  it('says nothing when no recipe is marked and the planner filled nothing as make ahead', () => {
    expect(prepNotices([slot(3, 'Dinner', 'tacos', 'Tacos')], new Set(), 2, '2026-11-30')).toEqual([])
  })

  it('tells a recipe made the evening before from one only started then', () => {
    const slots = [slot(3, 'Breakfast', 'oats', 'Overnight Oats'), slot(3, 'Dinner', 'kebab', 'Chicken Kebabs')]
    const notices = prepNotices(slots, new Set(['oats', 'kebab']), 2, '2026-11-30', undefined, new Set(['kebab']))
    expect(notices.map(notice => `${notice.meal}: ${notice.kind}`)).toEqual(['Overnight Oats: make', 'Chicken Kebabs: start'])
  })

  it('offers a meal the plan marks as made the day before, whatever its recipe says', () => {
    const sides = { ...slot(3, 'Dinner', 'stuffing', 'Stuffing'), make_day_before: true }
    expect(prepNotices([sides], new Set(), 2, '2026-11-30')).toMatchObject([{ meal: 'Stuffing', kind: 'make', tonight: true }])
  })

  it('shows a meal on the day chosen to make it, and not the evening before it', () => {
    const claws = [
      slot(2, 'Snacks', 'claws', 'Banana Oat Claws', { make_day_before: true, make_on_day: 0 }),
      slot(4, 'Snacks', 'claws', 'Banana Oat Claws', { make_day_before: true, make_on_day: 0 }),
    ]
    const monday = prepNotices(claws, new Set(), 0, '2026-11-30')
    expect(monday.map(notice => notice.dayIndex)).toEqual([2, 4])
    expect(monday.every(notice => notice.tonight && notice.chosenDay === 'today' && notice.kind === 'make')).toBe(true)
    // Not made on Monday: still asked for, saying so, until it is eaten
    const tuesday = prepNotices(claws, new Set(), 1, '2026-11-30')
    expect(tuesday.map(notice => [notice.dayIndex, notice.chosenDay, notice.makeOn])).toEqual([[2, 'late', 'Monday'], [4, 'late', 'Monday']])
    // Before the chosen day: nothing yet
    expect(prepNotices([slot(4, 'Snacks', 'claws', 'Banana Oat Claws', { make_day_before: true, make_on_day: 2 })], new Set(), 1, '2026-11-30')).toEqual([])
  })

  it('does not ask on Sunday for a meal chosen for next Monday, when next week follows this one (days 7 on)', () => {
    const nextWeek = [slot(9, 'Snacks', 'claws', 'Banana Oat Claws', { make_day_before: true, make_on_day: 7 })]
    expect(prepNotices(nextWeek, new Set(), 6, '2026-11-30')).toEqual([])
    expect(prepNotices(nextWeek, new Set(), 7, '2026-11-30').map(notice => notice.chosenDay)).toEqual(['today'])
  })
})

