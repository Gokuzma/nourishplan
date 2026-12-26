import { describe, it, expect } from 'vitest'
import { houseServings, mealPerServing, weekPortions, type PortionSlot, type TargetRow } from './planPortions'
import { resolveWeek } from '../../supabase/functions/_shared/slotSchedule'

// A recipe meal is one item of 100 g holding the per-serving values
function recipeMeal(calories: number, protein = 20) {
  return {
    meal_items: [{ quantity_grams: 100, calories_per_100g: calories, protein_per_100g: protein, fat_per_100g: 10, carbs_per_100g: 40 }],
  }
}

const SLOT_KCAL: Record<string, number> = { Breakfast: 400, Lunch: 500, Dinner: 600, Snacks: 300 }

// Week starting Sunday 2026-11-29: day_index equals day_of_week
function fullWeek(): PortionSlot[] {
  return Array.from({ length: 7 }, (_, day) =>
    Object.keys(SLOT_KCAL).map(slot_name => ({ day_index: day, slot_name, extra_portions: 0, meals: recipeMeal(SLOT_KCAL[slot_name]) })),
  ).flat()
}

const roster = [{ id: 'mum', isChild: false }, { id: 'kid', isChild: true }]
const rosterIds = roster.map(r => r.id)
const targets: TargetRow[] = [
  { user_id: 'mum', member_profile_id: null, calories: 2700, protein_g: 100, carbs_g: 300, fat_g: 90 },
  { user_id: null, member_profile_id: 'kid', calories: 1350, protein_g: 40, carbs_g: 180, fat_g: 45 },
]

describe('mealPerServing', () => {
  it('adds up the items of a meal; an empty slot is zero', () => {
    expect(mealPerServing(recipeMeal(450, 30))).toEqual({ calories: 450, protein: 30, fat: 10, carbs: 40 })
    expect(mealPerServing(null).calories).toBe(0)
  })
})

describe('weekPortions', () => {
  it('gives each member their portion and each meal the servings to cook', () => {
    const { week, servingsBySlot } = weekPortions(fullWeek(), resolveWeek([], roster), '2026-11-29', rosterIds, targets)

    // 1800 kcal a day at one serving each
    expect(week.get('mum')!.servings).toBeCloseTo(1.5)
    expect(week.get('kid')!.servings).toBeCloseTo(0.75)
    expect(servingsBySlot[0]).toBeCloseTo(2.25)
  })

  it('follows the schedule: someone away is not cooked for, and "Snacks" matches the "Snack" rows', () => {
    const schedule = [
      { member_user_id: 'mum', member_profile_id: null, day_of_week: 2, slot_name: 'Snack', status: 'away' },
    ]
    const slots = fullWeek()
    const tuesdaySnacks = slots.findIndex(s => s.day_index === 2 && s.slot_name === 'Snacks')
    const { eaterIdsBySlot, servingsBySlot } = weekPortions(slots, resolveWeek(schedule, roster), '2026-11-29', rosterIds, targets)

    expect(eaterIdsBySlot[tuesdaySnacks]).toEqual(['kid'])
    expect(servingsBySlot[tuesdaySnacks]).toBeCloseTo(0.75)
  })

  it('cooks leftovers linked by hand at their source, for the people who eat them', () => {
    const schedule = [
      { member_user_id: null, member_profile_id: 'kid', day_of_week: 1, slot_name: 'Lunch', status: 'away' },
    ]
    const slots = fullWeek()
    const sundayDinner = slots.findIndex(s => s.day_index === 0 && s.slot_name === 'Dinner')
    const mondayLunch = slots.findIndex(s => s.day_index === 1 && s.slot_name === 'Lunch')
    slots[mondayLunch] = { ...slots[mondayLunch], leftover_of_day: 0, leftover_of_slot: 'Dinner', meals: recipeMeal(SLOT_KCAL.Dinner) }
    const { week, servingsBySlot } = weekPortions(slots, resolveWeek(schedule, roster), '2026-11-29', rosterIds, targets)

    // Sunday dinner feeds mum and the kid, then mum again on Monday
    const mum = week.get('mum')!.servings
    const kid = week.get('kid')!.servings
    expect(servingsBySlot[sundayDinner]).toBeCloseTo(mum + kid + mum)
    expect(servingsBySlot[mondayLunch]).toBe(0)
  })

  it('makes the servings set by hand while the slot has that meal, and the plan\'s own once the meal changes', () => {
    const slots = fullWeek()
    const sundayDinner = slots.findIndex(s => s.day_index === 0 && s.slot_name === 'Dinner')
    slots[sundayDinner] = { ...slots[sundayDinner], meal_id: 'chili', cook_servings: 3, cook_servings_meal_id: 'chili' }
    const set = weekPortions(slots, resolveWeek([], roster), '2026-11-29', rosterIds, targets)
    expect(set.servingsBySlot[sundayDinner]).toBe(3)
    expect(set.plannedServingsBySlot[sundayDinner]).toBeCloseTo(2.25)

    slots[sundayDinner] = { ...slots[sundayDinner], meal_id: 'tacos' }
    const changed = weekPortions(slots, resolveWeek([], roster), '2026-11-29', rosterIds, targets)
    expect(changed.servingsBySlot[sundayDinner]).toBeCloseTo(2.25)
  })

  it('leaves the portions normal when more is made by hand for guests, and makes them smaller when less is made', () => {
    const slots = fullWeek()
    const sundayDinner = slots.findIndex(s => s.day_index === 0 && s.slot_name === 'Dinner')
    const portionsAt = (cook_servings: number | null) => {
      slots[sundayDinner] = { ...slots[sundayDinner], meal_id: 'grilled-cheese', cook_servings, cook_servings_meal_id: 'grilled-cheese' }
      return weekPortions(slots, resolveWeek([], roster), '2026-11-29', rosterIds, targets).eaterServingsBySlot[sundayDinner]
    }
    const planned = portionsAt(null)
    const guests = portionsAt(6)
    const less = portionsAt(1.125)
    expect(planned.size).toBeGreaterThan(0)
    for (const [id, servings] of planned) {
      expect(guests.get(id)).toBeCloseTo(servings)
      expect(less.get(id)).toBeCloseTo(servings / 2)
    }
  })

  it('keeps what is made as planned when a person is given their own servings at a meal', () => {
    const slots = fullWeek()
    const sundayDinner = slots.findIndex(s => s.day_index === 0 && s.slot_name === 'Dinner')
    const mondayLunch = slots.findIndex(s => s.day_index === 1 && s.slot_name === 'Lunch')
    slots[sundayDinner] = { ...slots[sundayDinner], meal_id: 'chili', member_servings: { mum: 1 }, member_servings_meal_id: 'chili' }
    slots[mondayLunch] = { ...slots[mondayLunch], meal_id: 'chili', leftover_of_day: 0, leftover_of_slot: 'Dinner', member_servings: { kid: 0.5 }, member_servings_meal_id: 'chili' }
    const { week, servingsBySlot, plannedServingsBySlot, memberServingsBySlot } = weekPortions(slots, resolveWeek([], roster), '2026-11-29', rosterIds, targets)
    const mum = week.get('mum')!.servings
    const kid = week.get('kid')!.servings
    expect(plannedServingsBySlot[sundayDinner]).toBeCloseTo(2 * (mum + kid))
    expect(servingsBySlot[sundayDinner]).toBeCloseTo(plannedServingsBySlot[sundayDinner])
    expect(memberServingsBySlot[sundayDinner].get('mum')).toBe(1)

    // Set for another meal: the plan's own
    slots[sundayDinner] = { ...slots[sundayDinner], meal_id: 'tacos' }
    slots[mondayLunch] = { ...slots[mondayLunch], meal_id: 'tacos' }
    const changed = weekPortions(slots, resolveWeek([], roster), '2026-11-29', rosterIds, targets)
    expect(changed.servingsBySlot[sundayDinner]).toBeCloseTo(2 * (mum + kid))
  })

  it('cooks a linked slot for itself while its source holds no meal', () => {
    const slots = fullWeek()
    const sundayDinner = slots.findIndex(s => s.day_index === 0 && s.slot_name === 'Dinner')
    const mondayLunch = slots.findIndex(s => s.day_index === 1 && s.slot_name === 'Lunch')
    slots[sundayDinner] = { ...slots[sundayDinner], meals: null }
    slots[mondayLunch] = { ...slots[mondayLunch], leftover_of_day: 0, leftover_of_slot: 'Dinner' }
    const { servingsBySlot } = weekPortions(slots, resolveWeek([], roster), '2026-11-29', rosterIds, targets)

    expect(servingsBySlot[mondayLunch]).toBeGreaterThan(0)
  })

  it('counts something added to a meal only for the people it is not left off for', () => {
    const shake = { day_index: 0, slot_name: 'Snacks', perServing: { calories: 130, protein: 24, fat: 2, carbs: 4 } }
    const plain = weekPortions(fullWeek(), resolveWeek([], roster), '2026-11-29', rosterIds, targets)
    const forBoth = weekPortions(fullWeek(), resolveWeek([], roster), '2026-11-29', rosterIds, targets, [], [shake])
    const notKid = weekPortions(fullWeek(), resolveWeek([], roster), '2026-11-29', rosterIds, targets, [], [{ ...shake, notFor: ['kid'] }])

    expect(forBoth.week.get('kid')!.percent.protein).toBeGreaterThan(plain.week.get('kid')!.percent.protein!)
    expect(notKid.week.get('kid')!.percent.protein).toBeCloseTo(plain.week.get('kid')!.percent.protein!)
    expect(notKid.week.get('mum')!.percent.protein).toBeCloseTo(forBoth.week.get('mum')!.percent.protein!)
  })

  it('adds extra portions at the household average portion', () => {
    const slots = fullWeek()
    slots[2] = { ...slots[2], extra_portions: 2 }
    const { servingsBySlot } = weekPortions(slots, resolveWeek([], roster), '2026-11-29', rosterIds, targets)

    // 2.25 for the table plus 2 x the average of 1.5 and 0.75
    expect(servingsBySlot[2]).toBeCloseTo(4.5)
  })

  it('adds servings for the freezer on top of the table and the extra portions', () => {
    const slots = fullWeek()
    slots[2] = { ...slots[2], freezer_portions: 4 }
    slots[6] = { ...slots[6], extra_portions: 2, freezer_portions: 4 }
    const { servingsBySlot } = weekPortions(slots, resolveWeek([], roster), '2026-11-29', rosterIds, targets)

    // 2.25 for the table plus 4 x the average of 1.5 and 0.75
    expect(servingsBySlot[2]).toBeCloseTo(6.75)
    expect(servingsBySlot[6]).toBeCloseTo(9)
    // A slot with no number stored makes none
    expect(servingsBySlot[0]).toBeCloseTo(2.25)
  })

  it('makes nothing for the freezer at a slot that eats linked leftovers', () => {
    const slots = fullWeek()
    const mondayLunch = slots.findIndex(s => s.day_index === 1 && s.slot_name === 'Lunch')
    slots[mondayLunch] = { ...slots[mondayLunch], leftover_of_day: 0, leftover_of_slot: 'Dinner', freezer_portions: 4 }
    const { servingsBySlot } = weekPortions(slots, resolveWeek([], roster), '2026-11-29', rosterIds, targets)

    expect(servingsBySlot[mondayLunch]).toBe(0)
  })

  it('cooks one serving each when nobody has a calorie target', () => {
    const { servingsBySlot } = weekPortions(fullWeek(), resolveWeek([], roster), '2026-11-29', rosterIds, [])
    expect(servingsBySlot[0]).toBe(2)
  })
})

describe('houseServings', () => {
  const portions = new Map([['mom', 1.7], ['dad', 1.7], ['alex', 0.85]])
  const shares = new Map([['mom', 1], ['dad', 1], ['alex', 0.5]])
  const people = ['mom', 'dad', 'alex']
  const total = (servings: Map<string, number>) => [...servings.values()].reduce((sum, value) => sum + value, 0)

  it('makes a shared box a whole number of times and shares it 2/5, 2/5, 1/5', () => {
    const kd = houseServings({ unit: 'units', servings_per_unit: 2.35 }, people, portions, shares, null)
    expect(total(kd)).toBeCloseTo(4.7, 6) // 2 boxes
    expect(kd.get('mom')! / total(kd)).toBeCloseTo(0.4, 6)
    expect(kd.get('alex')! / total(kd)).toBeCloseTo(0.2, 6)
  })

  it('takes round servings out of a bag far bigger than the meal', () => {
    // Two parents at lunch want 3.6 servings each of a 15-serving bag of chicken strips
    const wanted = new Map([['mom', 3.6], ['dad', 3.6]])
    const strips = houseServings({ unit: 'units', servings_per_unit: 15 }, ['mom', 'dad'], wanted, shares, null)
    expect([...strips.values()]).toEqual([3.5, 3.5])
    // One parent and a box of Kraft Dinner that holds a little more than they want: the box is made
    const box = houseServings({ unit: 'units', servings_per_unit: 2.35 }, ['mom'], new Map([['mom', 1.97]]), shares, null)
    expect(box.get('mom')).toBeCloseTo(2.35, 6)
  })

  it('gives whole pieces each, and the child at least one', () => {
    const bags = houseServings({ unit: 'units', servings_per_unit: 1 }, people, portions, shares, null)
    expect([...bags.values()]).toEqual([2, 2, 1])
    const tiny = houseServings({ unit: 'units', servings_per_unit: 1 }, people, new Map([['mom', 0.6], ['dad', 0.6], ['alex', 0.3]]), shares, null)
    expect(tiny.get('alex')).toBe(1)
  })

  it('shares out a leftover pack, and a total set by hand, by share', () => {
    const packs = houseServings({ unit: 'units', servings_per_unit: null, is_leftover: true }, people, portions, shares, 2)
    expect(total(packs)).toBeCloseTo(2, 6)
    expect(packs.get('dad')).toBeCloseTo(0.8, 6)
    expect(packs.get('alex')).toBeCloseTo(0.4, 6)
  })
  describe('food from the house, held to what the house has', () => {
    const shares = new Map([['m', 1], ['d', 1], ['a', 0.5]])
    const total = (planned: Map<string, number>) => [...planned.values()].reduce((sum, value) => sum + value, 0)

    it('plans the cans that are there when the meal would take more', () => {
      // A lunch that wants 22 servings of soup, with 2 cans (4.6 servings) in the house
      const wanted = new Map([['m', 8.8], ['d', 8.8], ['a', 4.4]])
      const planned = houseServings({ unit: 'units', servings_per_unit: 2.3 }, ['m', 'd', 'a'], wanted, shares, null, 4.6)
      expect(total(planned)).toBeCloseTo(4.6)
      expect(planned.get('m')).toBeCloseTo(1.84)
      expect(planned.get('a')).toBeCloseTo(0.92)
    })

    it('shares what is left of a big bag in half servings', () => {
      // 15-serving bag with a third left (about 5 servings), two parents wanting 3.5 each
      const wanted = new Map([['m', 3.6], ['d', 3.6]])
      const planned = houseServings({ unit: 'units', servings_per_unit: 15 }, ['m', 'd'], wanted, shares, null, 4.95)
      expect(planned.get('m')).toBe(2)
      expect(planned.get('d')).toBe(2)
    })

    it('shares out a leftover pack no further than its pieces', () => {
      const wanted = new Map([['m', 3.76], ['d', 3.76], ['a', 1.88]])
      const planned = houseServings({ unit: 'units', servings_per_unit: null, is_leftover: true }, ['m', 'd', 'a'], wanted, shares, null, 6)
      expect(total(planned)).toBeCloseTo(6)
      expect(planned.get('a')).toBeCloseTo(1.2)
    })

    it('leaves a meal alone when the house has enough, and when the amount was set by hand', () => {
      const wanted = new Map([['m', 2.3], ['d', 2.3], ['a', 1.15]])
      const box = { unit: 'units', servings_per_unit: 2.35 }
      expect(total(houseServings(box, ['m', 'd', 'a'], wanted, shares, null, 11.75))).toBeCloseTo(4.7)
      expect(total(houseServings(box, ['m', 'd', 'a'], wanted, shares, 7.05, 2.35))).toBeCloseTo(7.05)
    })
  })
})

describe('weekPortions with food from the house', () => {
  const family: TargetRow[] = [
    { user_id: 'mum', member_profile_id: null, calories: 2040, protein_g: 100, carbs_g: 300, fat_g: 90, portion_fraction: 1 },
    { user_id: null, member_profile_id: 'kid', calories: 1250, protein_g: 40, carbs_g: 180, fat_g: 45, portion_fraction: 0.5 },
  ]
  const kraftDinner = { meal_items: [{ item_id: 'ready:kd', quantity_grams: 100, calories_per_100g: 310, protein_per_100g: 9, fat_per_100g: 3, carbs_per_100g: 60 }] }
  const withDinners = (days: number[]) => fullWeek().map(slot => (slot.slot_name === 'Dinner' && days.includes(slot.day_index) ? { ...slot, meals: kraftDinner } : slot))
  const dinnerTotal = (result: ReturnType<typeof weekPortions>, slots: PortionSlot[], day: number) => {
    const index = slots.findIndex(slot => slot.day_index === day && slot.slot_name === 'Dinner')
    return [...result.eaterServingsBySlot[index].values()].reduce((sum, servings) => sum + servings, 0)
  }
  const house = (boxes: number) => new Map([['kd', { unit: 'units', servings_per_unit: 2.35, servings_left: boxes * 2.35 }]])

  it('plans later meals from what earlier ones leave in the house', () => {
    const slots = withDinners([1, 3])
    // Each dinner wants about 3.5 servings: one box. With three boxes both get theirs
    const plenty = weekPortions(slots, resolveWeek([], roster), '2026-11-29', rosterIds, family, [], [], house(3))
    expect(dinnerTotal(plenty, slots, 1)).toBeCloseTo(2.35)
    expect(dinnerTotal(plenty, slots, 3)).toBeCloseTo(2.35)
    // With a box and a half, the second dinner shares the half box that is left
    const short = weekPortions(slots, resolveWeek([], roster), '2026-11-29', rosterIds, family, [], [], house(1.5))
    expect(dinnerTotal(short, slots, 1)).toBeCloseTo(2.35)
    expect(dinnerTotal(short, slots, 3)).toBeCloseTo(1.175)
  })

  it('does not count a settled day against the stock', () => {
    const slots = withDinners([1, 3])
    const result = weekPortions(slots, resolveWeek([], roster), '2026-11-29', rosterIds, family, [], [], house(1), new Set([0, 1]))
    expect(dinnerTotal(result, slots, 1)).toBeCloseTo(2.35)
    expect(dinnerTotal(result, slots, 3)).toBeCloseTo(2.35)
  })
})

describe('weekPortions with guests', () => {
  const plan = (slots: PortionSlot[], guests: Map<string, { adults: number; children: number }>, house = new Map()) =>
    weekPortions(slots, resolveWeek([], roster), '2026-11-29', rosterIds, targets, [], [], house, new Set(), guests)
  const at = (slots: PortionSlot[], day: number, name: string) => slots.findIndex(slot => slot.day_index === day && slot.slot_name === name)

  it('cooks for the guests and leaves the family\'s portions alone', () => {
    const slots = fullWeek()
    const lunch = at(slots, 2, 'Lunch')
    const without = plan(slots, new Map())
    const result = plan(slots, new Map([['2:Lunch', { adults: 3, children: 1 }]]))
    expect(result.servingsBySlot[lunch]).toBeCloseTo(without.servingsBySlot[lunch] + 3.5)
    expect(result.guestServingsBySlot[lunch]).toBeCloseTo(3.5)
    expect(result.week).toEqual(without.week)
    expect(result.eaterIdsBySlot).toEqual(without.eaterIdsBySlot)
    expect(result.eaterServingsBySlot[lunch]).toEqual(without.eaterServingsBySlot[lunch])
    // Every other meal is as it was
    expect(result.servingsBySlot.filter((_, index) => index !== lunch)).toEqual(without.servingsBySlot.filter((_, index) => index !== lunch))
  })

  it('cooks for guests at a leftovers meal when the meal is cooked', () => {
    const linked = fullWeek()
    const dinner = at(linked, 0, 'Dinner')
    const lunch = at(linked, 1, 'Lunch')
    linked[lunch] = { ...linked[lunch], leftover_of_day: 0, leftover_of_slot: 'Dinner', meals: recipeMeal(SLOT_KCAL.Dinner) }
    const guests = new Map([['1:Lunch', { adults: 2, children: 0 }]])
    expect(plan(linked, guests).servingsBySlot[dinner]).toBeCloseTo(plan(linked, new Map()).servingsBySlot[dinner] + 2)
    expect(plan(linked, guests).servingsBySlot[lunch]).toBe(0)

    // The planner's own leftovers: same meal, no link
    const planned = fullWeek()
    planned[dinner] = { ...planned[dinner], meal_id: 'm', extra_portions: 2 }
    planned[lunch] = { ...planned[lunch], meal_id: 'm', fill_source: 'leftover', meals: recipeMeal(SLOT_KCAL.Dinner) }
    expect(plan(planned, guests).servingsBySlot[dinner]).toBeCloseTo(plan(planned, new Map()).servingsBySlot[dinner] + 2)
  })

  it('keeps an amount set by hand as the total', () => {
    const slots = fullWeek()
    const lunch = at(slots, 2, 'Lunch')
    slots[lunch] = { ...slots[lunch], meal_id: 'm', cook_servings: 6, cook_servings_meal_id: 'm' }
    expect(plan(slots, new Map([['2:Lunch', { adults: 3, children: 0 }]])).servingsBySlot[lunch]).toBe(6)
  })

  it('takes more boxes from the house for them', () => {
    const slots = fullWeek()
    const dinner = at(slots, 1, 'Dinner')
    slots[dinner] = { ...slots[dinner], meals: { meal_items: [{ item_id: 'ready:kd', quantity_grams: 100, calories_per_100g: 310, protein_per_100g: 9, fat_per_100g: 3, carbs_per_100g: 60 }] } }
    const house = new Map([['kd', { unit: 'units', servings_per_unit: 2, servings_left: 40 }]])
    const total = (result: ReturnType<typeof plan>) => [...result.eaterServingsBySlot[dinner].values()].reduce((sum, value) => sum + value, result.guestServingsBySlot[dinner])
    const alone = plan(slots, new Map(), house)
    const company = plan(slots, new Map([['1:Dinner', { adults: 4, children: 0 }]]), house)
    expect(total(company)).toBeGreaterThan(total(alone) + 2)
    expect(company.guestServingsBySlot[dinner]).toBeGreaterThan(0)
  })
})
