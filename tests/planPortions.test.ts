import { describe, it, expect } from 'vitest'
import {
  familyServing,
  mealTargets,
  planWeek,
  servingsToCook,
  worstProteinShortfall,
  type PlannedMeal,
  type PortionMember,
} from '../supabase/functions/_shared/planPortions'

const SLOT_KCAL: Record<string, number> = { Breakfast: 400, Lunch: 500, Dinner: 600, Snacks: 300 }

function meal(slot_name: string, eaterIds: string[], protein = 20): PlannedMeal {
  return { slot_name, eaterIds, perServing: { calories: SLOT_KCAL[slot_name], protein, fat: 15, carbs: 50 } }
}

// 7 days x 4 meals, 1800 kcal and 80 g protein a day at one serving each
function fullWeek(eaterIds: string[]): PlannedMeal[] {
  return Array.from({ length: 7 }, () => Object.keys(SLOT_KCAL).map(slot => meal(slot, eaterIds))).flat()
}

const adult: PortionMember = { id: 'adult', calories: 2700, protein_g: 110, carbs_g: 300, fat_g: 90 }
const child: PortionMember = { id: 'child', calories: 1350, protein_g: 40, carbs_g: 180, fat_g: 45 }

describe('planWeek', () => {
  it('serves a child a fixed fraction of the full portion, listed first or not, and counts family servings from it', () => {
    // The child eats fewer meals than the adult: their own portion would not be half
    const meals = [...fullWeek(['adult', 'child']), meal('Dinner', ['adult'])]
    const week = planWeek(meals, [{ ...child, fraction: 0.5 }, adult])
    const full = week.get('adult')!.servings
    expect(week.get('child')!.servings).toBeCloseTo(full / 2, 6)
    expect(week.get('adult')!.share).toBeCloseTo(1, 6)
    expect(week.get('child')!.share).toBe(0.5)
    expect(familyServing(week)).toBeCloseTo(full, 6)
    // their percent of target still says how the meals meet their own needs
    expect(week.get('child')!.percent.calories).not.toBeNull()
  })

  it('gives a child served a fraction half of one serving when nobody has targets', () => {
    const week = planWeek(fullWeek(['adult', 'child']), [{ id: 'adult', calories: null }, { id: 'child', calories: null, fraction: 0.5 }])
    expect(week.get('child')!.servings).toBe(0.5)
    expect(week.get('adult')!.servings).toBe(1)
  })

  it('serves someone the same portions as another member when asked to, whoever is listed first', () => {
    // same targets, but one of them eats fewer of the week's meals: their own portion would come out different
    const meals = [...fullWeek(['adult', 'other']), meal('Dinner', ['adult'])]
    const other: PortionMember = { ...adult, id: 'other' }
    expect(planWeek(meals, [other, adult]).get('other')!.servings).not.toBeCloseTo(planWeek(meals, [other, adult]).get('adult')!.servings, 3)
    const week = planWeek(meals, [{ ...other, sameAs: 'adult' }, adult])
    expect(week.get('other')!.servings).toBe(week.get('adult')!.servings)
    // their own targets still measure the plan
    expect(week.get('other')!.percent.calories).not.toBeNull()
  })

  it('sizes each portion to the calorie target, so calories are on target for everyone', () => {
    const week = planWeek(fullWeek(['adult', 'child']), [adult, child])

    expect(week.get('adult')!.servings).toBeCloseTo(1.5)
    expect(week.get('child')!.servings).toBeCloseTo(0.75)
    expect(week.get('adult')!.percent.calories).toBeCloseTo(1)
    expect(week.get('child')!.percent.calories).toBeCloseTo(1)
    expect(week.get('adult')!.short).toEqual([])
  })

  it('reports protein against the target at that portion', () => {
    const week = planWeek(fullWeek(['adult', 'child']), [adult, child])

    // adult: 1.5 x 80 g = 120 g of 110 g; child: 0.75 x 80 g = 60 g of 40 g
    expect(week.get('adult')!.percent.protein).toBeCloseTo(120 / 110)
    expect(week.get('child')!.percent.protein).toBeCloseTo(1.5)
  })

  it('flags protein when the planned meals are too low in it', () => {
    const lowProtein = fullWeek(['adult']).map(m => ({ ...m, perServing: { ...m.perServing, protein: 10 } }))
    const week = planWeek(lowProtein, [adult])

    // 1.5 x 40 g = 60 g of 110 g
    expect(week.get('adult')!.percent.protein).toBeCloseTo(60 / 110)
    expect(week.get('adult')!.short).toEqual(['protein'])
    expect(worstProteinShortfall(week)).toBeCloseTo(0.9 - 60 / 110)
  })

  it('does not inflate portions when only the dinners are planned', () => {
    const dinners = Array.from({ length: 7 }, () => meal('Dinner', ['adult'], 30))
    const week = planWeek(dinners, [adult])

    // dinner carries 35% of the day: 2700 x 0.35 = 945 kcal of a 600 kcal serving
    expect(week.get('adult')!.servings).toBeCloseTo(1.575)
    expect(week.get('adult')!.percent.calories).toBeCloseTo(1)
    expect(week.get('adult')!.short).toEqual([])
  })

  it('leaves out the meals a member is away for, without making the others bigger', () => {
    const withAdultAwayAtLunch = fullWeek(['adult', 'child']).map(m =>
      m.slot_name === 'Lunch' ? { ...m, eaterIds: ['child'] } : m,
    )
    const week = planWeek(withAdultAwayAtLunch, [adult, child])

    // adult eats 70% of each day at home: 2700 x 0.7 = 1890 kcal of 1300 kcal
    expect(week.get('adult')!.servings).toBeCloseTo(1890 / 1300)
    expect(week.get('child')!.servings).toBeCloseTo(0.75)
  })

  it('caps the portion at 2 servings and then reports calories short', () => {
    const tinyMeals = fullWeek(['adult']).map(m => ({ ...m, perServing: { ...m.perServing, calories: m.perServing.calories / 3 } }))
    const week = planWeek(tinyMeals, [adult])

    expect(week.get('adult')!.servings).toBe(2)
    // 2 x 600 kcal = 1200 of 2700
    expect(week.get('adult')!.percent.calories).toBeCloseTo(1200 / 2700)
    expect(week.get('adult')!.short).toContain('calories')
  })

  it('gives one serving and no percentages to a member with no calorie target', () => {
    const week = planWeek(fullWeek(['guest']), [{ id: 'guest', calories: null }])

    expect(week.get('guest')).toEqual({
      servings: 1,
      percent: { calories: null, protein: null, carbs: null, fat: null },
      short: [],
      share: null,
    })
  })

  it('ignores empty slots and meals with no calories', () => {
    const meals = [...fullWeek(['adult']), { slot_name: 'Snacks', eaterIds: ['adult'], perServing: { calories: 0, protein: 0, fat: 0, carbs: 0 } }]
    expect(planWeek(meals, [adult]).get('adult')!.servings).toBeCloseTo(1.5)
  })
})

describe('servingsToCook', () => {
  const week = planWeek(fullWeek(['adult', 'child']), [adult, child])

  it('adds up the portions of the people eating the meal', () => {
    expect(servingsToCook(['adult', 'child'], 0, week)).toBeCloseTo(2.25)
    expect(servingsToCook(['child'], 0, week)).toBeCloseTo(0.75)
    expect(servingsToCook([], 0, week)).toBe(0)
  })

  it('counts extra portions at the household average portion', () => {
    // average of 1.5 and 0.75 is 1.125
    expect(servingsToCook(['adult', 'child'], 2, week)).toBeCloseTo(2.25 + 2.25)
  })

  it('counts leftover and freezer portions together, each at the average portion', () => {
    // 2 for leftovers and 4 for the freezer: 6 x 1.125
    expect(servingsToCook(['adult', 'child'], 2 + 4, week)).toBeCloseTo(2.25 + 6.75)
  })

  it('gives a meal left open its slot share of each daily target', () => {
    const member = { id: 'adult', calories: 2000, protein_g: 100, carbs_g: 250, fat_g: null }
    expect(mealTargets(member, 'Dinner')).toEqual({ calories: 700, protein: 35, carbs: 87.5, fat: null })
    expect(mealTargets(member, 'Snacks').calories).toBe(200)
    expect(mealTargets({ id: 'guest', calories: null }, 'Lunch').calories).toBeNull()
  })

  it('counts one serving for someone the week does not know', () => {
    expect(servingsToCook(['adult', 'visitor'], 0, week)).toBeCloseTo(2.5)
    expect(servingsToCook(['a', 'b'], 1, new Map())).toBe(3)
  })
})

describe('planWeek with a meal eaten out', () => {
  const member = { id: 'a', calories: 2000, protein_g: 100 }
  const home = (slot_name: string) => ({ slot_name, perServing: { calories: 500, protein: 30, fat: 20, carbs: 50 }, eaterIds: ['a'] })

  it('counts a meal out as described and sizes the home meals to what is left', () => {
    const out = { slot_name: 'Dinner', perServing: { calories: 900, protein: 20, fat: 40, carbs: 100 }, eaterIds: ['a'], fixed: true }
    const week = planWeek([home('Breakfast'), home('Lunch'), out], [member]).get('a')!
    // Breakfast + lunch + dinner carry 0.9 of the day: 1800 kcal, 900 of it eaten out
    expect(week.servings).toBeCloseTo(0.9)
    expect(week.percent.calories).toBeCloseTo(1)
    expect(week.percent.protein).toBeCloseTo((0.9 * 60 + 20) / 90)
  })

  it('still reports on a day that is only a meal out', () => {
    const out = { slot_name: 'Dinner', perServing: { calories: 700, protein: 35, fat: 30, carbs: 60 }, eaterIds: ['a'], fixed: true }
    const week = planWeek([out], [member]).get('a')!
    expect(week.servings).toBe(1)
    expect(week.percent.calories).toBeCloseTo(1)
  })
})
