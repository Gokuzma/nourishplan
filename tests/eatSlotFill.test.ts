import { describe, it, expect } from 'vitest'
import { fillEatSlots, readyMealNote, readyMealServings, type PlanSlotInput, type ReadyMealInput } from '../supabase/functions/_shared/eatSlotFill'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const safe = () => false

function slot(day_index: number, slot_name: string, status: string, recipe_id: string | null, eaters = 4): PlanSlotInput {
  return { day_index, slot_name, status, recipe_id, eaters }
}

const beefRice: ReadyMealInput = { id: 'inv-rice', name: 'Mexican Beef Rice', storage_location: 'freezer', slots: ['Lunch', 'Dinner'], servings: 4, expires_at: null }
const burritos: ReadyMealInput = { id: 'inv-burrito', name: 'Breakfast Burritos', storage_location: 'freezer', slots: ['Breakfast'], servings: 6, expires_at: null }

describe('fillEatSlots', () => {
  it('week one: an Eat slot with nothing cooked before it uses a ready meal', () => {
    const r = fillEatSlots([slot(0, 'Lunch', 'consume', 'r-soup'), slot(0, 'Dinner', 'prep', 'r-chili')], [beefRice], DAYS, safe)
    expect(r.fills.get('0|Lunch')).toEqual({ fill_source: 'ready_meal', fill_note: 'Freezer · uses 4 of 4', recipe_id: null, ready_meal_id: 'inv-rice' })
    expect(r.readyMealServingsUsed.get('inv-rice')).toBe(4)
  })

  it('an Eat slot after a cooked meal becomes its leftovers and the cook gets extra portions', () => {
    const r = fillEatSlots([slot(0, 'Dinner', 'prep', 'r-chili'), slot(1, 'Dinner', 'consume', 'r-soup', 1)], [beefRice], DAYS, safe)
    expect(r.fills.get('1|Dinner')).toEqual({ fill_source: 'leftover', fill_note: 'from Mon dinner', recipe_id: 'r-chili', ready_meal_id: null })
    expect(r.extraPortions.get('0|Dinner')).toBe(1)
  })

  it('lunch can be leftovers of the previous dinner, but breakfast never is', () => {
    const r = fillEatSlots([slot(0, 'Dinner', 'prep', 'r-chili'), slot(1, 'Breakfast', 'consume', 'r-oats'), slot(1, 'Lunch', 'consume', 'r-x', 2)], [], DAYS, safe)
    expect(r.fills.get('1|Lunch')?.recipe_id).toBe('r-chili')
    expect(r.fills.get('1|Breakfast')).toEqual({ fill_source: 'make_ahead', fill_note: 'prep ahead', recipe_id: 'r-oats', ready_meal_id: null })
  })

  it('a Cook meal feeds two small Eat slots, never more portions than it is cooked for; a Batch meal feeds up to three', () => {
    // Cooked for 4: two later meals of one person each are a double batch at most
    const small = fillEatSlots([slot(0, 'Dinner', 'prep', 'r-a'), slot(1, 'Lunch', 'consume', 'r-x', 1), slot(1, 'Dinner', 'consume', 'r-y', 1), slot(2, 'Lunch', 'consume', 'r-z', 1)], [], DAYS, safe)
    expect(small.fills.get('1|Lunch')?.fill_source).toBe('leftover')
    expect(small.fills.get('1|Dinner')?.fill_source).toBe('leftover')
    expect(small.fills.get('2|Lunch')?.fill_source).toBe('make_ahead')
    expect(small.extraPortions.get('0|Dinner')).toBe(2)
    // Two later meals for the whole table would be a triple batch: the second is not covered
    const big = fillEatSlots([slot(0, 'Dinner', 'prep', 'r-a'), slot(1, 'Lunch', 'consume', 'r-x', 4), slot(1, 'Dinner', 'consume', 'r-y', 4)], [], DAYS, safe)
    expect(big.fills.get('1|Lunch')?.fill_source).toBe('leftover')
    expect(big.fills.get('1|Dinner')?.fill_source).toBe('make_ahead')
    const batch = fillEatSlots([slot(0, 'Dinner', 'batch', 'r-a'), slot(1, 'Lunch', 'consume', 'r-x', 1), slot(1, 'Dinner', 'consume', 'r-y', 1), slot(2, 'Lunch', 'consume', 'r-z', 1), slot(2, 'Dinner', 'consume', 'r-w', 1)], [], DAYS, safe)
    expect(['1|Lunch', '1|Dinner', '2|Lunch'].map(k => batch.fills.get(k)?.recipe_id)).toEqual(['r-a', 'r-a', 'r-a'])
    expect(batch.fills.get('2|Dinner')?.fill_source).toBe('make_ahead')
    expect(batch.extraPortions.get('0|Dinner')).toBe(3)
  })

  it('an empty Snacks slot takes a snack from the house, and the snacks rotate', () => {
    const bars: ReadyMealInput = { id: 'inv-bars', name: 'Granola Bars', storage_location: 'pantry', slots: ['Snacks'], servings: 40, expires_at: null }
    const strings: ReadyMealInput = { id: 'inv-strings', name: 'Cheese Strings', storage_location: 'fridge', slots: ['Snacks'], servings: 12, expires_at: null }
    const r = fillEatSlots([
      slot(0, 'Snacks', 'quick', null, 3), slot(1, 'Snacks', 'quick', null, 3), slot(2, 'Snacks', 'quick', 'r-snack', 3),
      slot(0, 'Lunch', 'quick', null, 3),
    ], [bars, strings], DAYS, safe)
    // the fuller box first, then the one not used yet
    expect(r.fills.get('0|Snacks')?.ready_meal_id).toBe('inv-bars')
    expect(r.fills.get('1|Snacks')?.ready_meal_id).toBe('inv-strings')
    // a slot that already has a snack recipe keeps it, and a snack is never put on a meal
    expect(r.fills.get('2|Snacks')).toBeUndefined()
    expect(r.fills.get('0|Lunch')).toBeUndefined()
  })

  it('leftovers older than three days are not used', () => {
    const r = fillEatSlots([slot(0, 'Dinner', 'prep', 'r-a'), slot(4, 'Lunch', 'consume', 'r-x')], [], DAYS, safe)
    expect(r.fills.get('4|Lunch')?.fill_source).toBe('make_ahead')
  })

  it('skips ready meals without enough servings, of the wrong meal type, or pregnancy-unsafe', () => {
    const small = { ...beefRice, servings: 2 }
    expect(fillEatSlots([slot(0, 'Lunch', 'consume', 'r-x', 4)], [small], DAYS, safe).fills.get('0|Lunch')?.fill_source).toBe('make_ahead')
    expect(fillEatSlots([slot(0, 'Lunch', 'consume', 'r-x')], [burritos], DAYS, safe).fills.get('0|Lunch')?.fill_source).toBe('make_ahead')
    const unsafe = (n: string) => n.includes('Beef')
    expect(fillEatSlots([slot(0, 'Lunch', 'consume', 'r-x')], [beefRice], DAYS, unsafe).fills.get('0|Lunch')?.fill_source).toBe('make_ahead')
  })

  it('does not use the same ready-meal servings twice', () => {
    const r = fillEatSlots([slot(0, 'Lunch', 'consume', 'r-x'), slot(1, 'Lunch', 'consume', 'r-y')], [beefRice], DAYS, safe)
    expect(r.fills.get('0|Lunch')?.fill_source).toBe('ready_meal')
    expect(r.fills.get('1|Lunch')?.fill_source).toBe('make_ahead')
  })

  it('a Quick slot the AI left empty takes a ready meal; filled Quick slots and Cook slots are untouched', () => {
    const r = fillEatSlots([slot(0, 'Breakfast', 'quick', null), slot(1, 'Breakfast', 'quick', 'r-oats'), slot(2, 'Dinner', 'prep', 'r-a')], [burritos], DAYS, safe)
    expect(r.fills.get('0|Breakfast')?.ready_meal_id).toBe('inv-burrito')
    expect(r.fills.has('1|Breakfast')).toBe(false)
    expect(r.fills.has('2|Dinner')).toBe(false)
  })

  it('prefers the ready meal that expires first', () => {
    const soon = { ...beefRice, id: 'inv-soon', name: 'Chicken Fried Rice', expires_at: '2026-11-20' }
    const r = fillEatSlots([slot(0, 'Lunch', 'consume', 'r-x')], [beefRice, soon], DAYS, safe)
    expect(r.fills.get('0|Lunch')?.ready_meal_id).toBe('inv-soon')
  })
})

describe('fillEatSlots packed portions', () => {
  const packedSlot = (day_index: number, slot_name: string, status: string, recipe_id: string | null, eaters: number, packed: number): PlanSlotInput =>
    ({ day_index, slot_name, status, recipe_id, eaters, packed })

  it('armory: Greg is packed while Stacy cooks — his portion comes from the last cooked meal, which gets +1', () => {
    const r = fillEatSlots([slot(0, 'Dinner', 'prep', 'r-chili', 2), packedSlot(1, 'Lunch', 'prep', 'r-stirfry', 1, 1)], [beefRice], DAYS, safe)
    expect(r.packedFills.get('1|Lunch')).toEqual({ packed_source: 'leftover', packed_note: 'from Mon dinner', recipe_id: 'r-chili', ready_meal_id: null })
    expect(r.extraPortions.get('0|Dinner')).toBe(1)
    expect(r.packedSources.has('0|Dinner')).toBe(true)
    // The meal Stacy cooks at home is left alone
    expect(r.fills.has('1|Lunch')).toBe(false)
  })

  it('with nothing cooked earlier a packed portion uses a ready meal, one serving per person', () => {
    const r = fillEatSlots([packedSlot(0, 'Lunch', 'prep', 'r-stirfry', 1, 1)], [beefRice], DAYS, safe)
    expect(r.packedFills.get('0|Lunch')).toEqual({ packed_source: 'ready_meal', packed_note: 'Freezer · uses 1 of 4', recipe_id: null, ready_meal_id: 'inv-rice' })
    expect(r.readyMealServingsUsed.get('inv-rice')).toBe(1)
  })

  it('says so when there is nothing to pack', () => {
    const r = fillEatSlots([packedSlot(0, 'Lunch', 'prep', 'r-stirfry', 1, 1)], [], DAYS, safe)
    expect(r.packedFills.get('0|Lunch')).toEqual({ packed_source: 'none', packed_note: '', recipe_id: null, ready_meal_id: null })
  })

  it('a packed portion counts against what a cooked meal can stretch to', () => {
    const r = fillEatSlots([
      slot(0, 'Dinner', 'prep', 'r-chili', 2),
      packedSlot(1, 'Lunch', 'prep', 'r-stirfry', 1, 1),
      slot(1, 'Dinner', 'consume', 'r-x', 2),
    ], [], DAYS, safe)
    expect(r.packedFills.get('1|Lunch')?.recipe_id).toBe('r-chili')
    // Mon dinner is used up; Tue dinner eats what was cooked at Tue lunch
    expect(r.fills.get('1|Dinner')?.recipe_id).toBe('r-stirfry')
  })

  it('at an Eat meal the packed person shares the same leftovers as everyone home', () => {
    const r = fillEatSlots([slot(0, 'Dinner', 'batch', 'r-chili', 2), packedSlot(1, 'Lunch', 'consume', 'r-x', 1, 1)], [], DAYS, safe)
    expect(r.fills.get('1|Lunch')?.recipe_id).toBe('r-chili')
    expect(r.extraPortions.get('0|Dinner')).toBe(2)
    expect(r.packedFills.has('1|Lunch')).toBe(false)
    expect(r.packedSources.has('0|Dinner')).toBe(true)
  })

  it('a meal where the only eaters are packed is filled like an Eat meal for them', () => {
    const r = fillEatSlots([slot(0, 'Dinner', 'prep', 'r-chili', 2), packedSlot(1, 'Lunch', 'packed', 'r-x', 0, 2)], [], DAYS, safe)
    expect(r.fills.get('1|Lunch')).toEqual({ fill_source: 'leftover', fill_note: 'from Mon dinner', recipe_id: 'r-chili', ready_meal_id: null })
    expect(r.extraPortions.get('0|Dinner')).toBe(2)
    const alone = fillEatSlots([packedSlot(0, 'Lunch', 'packed', 'r-x', 0, 1)], [], DAYS, safe)
    expect(alone.fills.get('0|Lunch')?.fill_source).toBe('make_ahead')
  })
})

describe('readyMealServings', () => {
  it('counts units, and weight against the serving size', () => {
    expect(readyMealServings(4, 'units', null)).toBe(4)
    expect(readyMealServings(0.5, 'kg', null)).toBe(1)
    expect(readyMealServings(1, 'kg', 250)).toBe(4)
  })
})

describe('fillEatSlots dates', () => {
  const dates = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']
  it('does not place a ready meal after it expires or on a day already past', () => {
    const fridgeMeal: ReadyMealInput = { ...beefRice, storage_location: 'fridge', expires_at: '2026-11-17' }
    const r = fillEatSlots([slot(4, 'Lunch', 'consume', 'r-x')], [fridgeMeal], DAYS, safe, dates, '2026-11-16')
    expect(r.fills.get('4|Lunch')?.fill_source).toBe('make_ahead')
    const past = fillEatSlots([slot(0, 'Lunch', 'consume', 'r-x')], [beefRice], DAYS, safe, dates, '2026-11-18')
    expect(past.fills.get('0|Lunch')?.fill_source).toBe('make_ahead')
  })

  it('places a ready meal past its date when it is marked "use this up"', () => {
    const checked: ReadyMealInput = { ...beefRice, storage_location: 'fridge', expires_at: '2026-11-17', use_up: true }
    const r = fillEatSlots([slot(4, 'Lunch', 'consume', 'r-x')], [checked], DAYS, safe, dates, '2026-11-16')
    expect(r.fills.get('4|Lunch')?.fill_source).toBe('ready_meal')
  })
})

describe('readyMealServings per unit', () => {
  it('multiplies counted units by servings per unit', () => {
    expect(readyMealServings(2, 'units', null, 3)).toBe(6)
    expect(readyMealServings(10, 'units', null, 0.2)).toBe(2)
    expect(readyMealServings(6, 'units', null, null)).toBe(6)
    // A quarter of a 570 g cereal box at 24 g a bowl
    expect(readyMealServings(0.25, 'units', 24, null, 570)).toBe(5)
    expect(readyMealServings(0.25, 'units', null, null, 570)).toBe(0)
  })
})

describe('readyMealNote', () => {
  it('says where the food is kept and how many of its servings the meal uses', () => {
    expect(readyMealNote('freezer', 2, 4)).toBe('Freezer · uses 2 of 4')
    expect(readyMealNote('pantry', 3, 12)).toBe('Pantry · uses 3 of 12')
  })
})

describe('fillEatSlots with ready meals sized by what people eat', () => {
  const soup: ReadyMealInput = { id: 'inv-soup', name: 'Chicken Noodle Soup', storage_location: 'pantry', slots: ['Lunch'], servings: 4, expires_at: null }
  const boxes: ReadyMealInput = { id: 'inv-kd', name: 'Kraft Dinner', storage_location: 'pantry', slots: ['Lunch', 'Dinner'], servings: 11, expires_at: null }
  // The table eats 23 servings of soup at a lunch, 4.7 of Kraft Dinner at any meal
  const packets: ReadyMealInput = { id: 'inv-packet', name: 'Instant Soup', storage_location: 'pantry', slots: ['Dinner'], servings: 6, expires_at: null }
  // A packet each is far less than a dinner: the table would need 9 servings for a third of one
  const servingsFor = (meal: ReadyMealInput) =>
    meal.id === 'inv-packet' ? { want: 3, least: 9 } : meal.id === 'inv-soup' ? { want: 23, least: 23 * 2 / 3 } : { want: 4.7, least: 4.7 * 2 / 3 }

  it('passes over food that would not make a meal', () => {
    const r = fillEatSlots([slot(0, 'Dinner', 'consume', null, 3)], [packets], DAYS, safe, undefined, undefined, servingsFor)
    expect(r.fills.has('0|Dinner')).toBe(false)
  })

  it('passes over food the house does not hold enough of', () => {
    const r = fillEatSlots([slot(0, 'Lunch', 'consume', null, 3)], [soup], DAYS, safe, undefined, undefined, servingsFor)
    expect(r.fills.has('0|Lunch')).toBe(false)
  })

  it('takes what the meal eats out of the stock, and stops when too little is left', () => {
    const r = fillEatSlots(
      [slot(0, 'Dinner', 'consume', null, 3), slot(1, 'Dinner', 'consume', null, 3), slot(2, 'Dinner', 'consume', null, 3)],
      [boxes], DAYS, safe, undefined, undefined, servingsFor,
    )
    expect(r.fills.get('0|Dinner')?.fill_note).toBe('Pantry · uses 4.7 of 11')
    expect(r.readyMealServingsBySlot.get('1|Dinner')).toBe(4.7)
    // 1.6 servings are left: under two thirds of a meal
    expect(r.fills.has('2|Dinner')).toBe(false)
    expect(r.readyMealServingsUsed.get('inv-kd')).toBeCloseTo(9.4)
  })
})

describe('fillEatSlots with guests', () => {
  it('does not give guests leftovers of an earlier meal', () => {
    const cooked = slot(0, 'Dinner', 'prep', 'r-chili', 6)
    const lunch = slot(1, 'Lunch', 'consume', 'r-soup', 5)
    expect(fillEatSlots([cooked, lunch], [], DAYS, safe).fills.get('1|Lunch')?.fill_source).toBe('leftover')
    expect(fillEatSlots([cooked, { ...lunch, guests: 2 }], [], DAYS, safe).fills.get('1|Lunch')?.fill_source).not.toBe('leftover')
  })
})
