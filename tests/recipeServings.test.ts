import { describe, expect, it } from 'vitest'
import { eatenGrams, fullPortionCalories, mealSizedServings, piecesPerServing, servingCalories } from '../supabase/functions/_shared/recipeServings'
import { houseItemId, weekPortions, type PortionSlot } from '../src/utils/planPortions'
import { sidePeople } from '../src/hooks/useSlotSides'
import { usualSideCalories } from '../src/hooks/useRecipeSides'

const FULL = 2040

describe('fullPortionCalories', () => {
  it('is the calories of whoever is served a whole portion', () => {
    expect(fullPortionCalories([{ calories: 2040, fraction: 1 }, { calories: 2040, fraction: 1 }, { calories: 1250, fraction: 0.5 }])).toBe(2040)
  })

  it('is null while anyone with targets has no set share', () => {
    expect(fullPortionCalories([{ calories: 2040, fraction: null }, { calories: 1250, fraction: 0.5 }])).toBeNull()
    expect(fullPortionCalories([])).toBeNull()
  })

  it('leaves out people with no calorie target', () => {
    expect(fullPortionCalories([{ calories: 2000, fraction: 1 }, { calories: null, fraction: null }])).toBe(2000)
  })
})

describe('mealSizedServings', () => {
  it('counts a dinner in a full portion’s dinners, to the half', () => {
    // 4 written servings of 540 kcal: 2160 in all, a dinner is 714
    expect(mealSizedServings({ name: 'Pasta with Tomato Sauce', writtenServings: 4, totalCalories: 2160, mealTypes: ['Dinner'] }, FULL)).toBe(3)
    expect(mealSizedServings({ name: 'Pulled Pork', writtenServings: 10, totalCalories: 2410, mealTypes: ['Dinner'] }, FULL)).toBe(3.5)
  })

  it('never makes less than one serving', () => {
    expect(mealSizedServings({ name: 'Cold Oats', writtenServings: 1, totalCalories: 313, mealTypes: ['Breakfast'] }, FULL)).toBe(1)
  })

  it('takes the middle for a recipe that suits two meals', () => {
    expect(servingCalories(['Lunch', 'Dinner'], null, FULL)).toBeCloseTo(663, 0)
  })

  it('leaves room for the usual sides of a main dish', () => {
    // A 714 kcal dinner with 274 of rice beside it: the main is 440
    expect(servingCalories(['Dinner'], 274, FULL)).toBeCloseTo(440, 0)
    expect(servingCalories(['Dinner'], 0, FULL)).toBeCloseTo(714, 0)
    // Butter chicken, 3107 kcal in all, is 4.5 dinners on its own and 7 with rice
    expect(mealSizedServings({ name: 'Butter Chicken', writtenServings: 6, totalCalories: 3107, mealTypes: ['Dinner'] }, FULL)).toBe(4.5)
    expect(mealSizedServings({ name: 'Butter Chicken', writtenServings: 6, totalCalories: 3107, mealTypes: ['Dinner'], sideCalories: 274 }, FULL)).toBe(7)
  })

  it('never sizes the main under half the meal, whatever goes with it', () => {
    expect(servingCalories(['Dinner'], 600, FULL)).toBeCloseTo(357, 0)
  })

  it('never makes a serving more than a normal portion', () => {
    // Vegetable borscht: 2759 g and only 970 kcal. By calories it was 1.5 servings of 1.8 kg each
    const borscht = { name: 'Vegetarian Borscht', writtenServings: 4, totalCalories: 970, mealTypes: ['Lunch', 'Dinner'] }
    expect(mealSizedServings(borscht, FULL)).toBe(1.5)
    expect(mealSizedServings({ ...borscht, totalGrams: 2759 }, FULL)).toBe(4)
    // Never more servings than it was written to make
    expect(mealSizedServings({ ...borscht, writtenServings: 3, totalGrams: 2759 }, FULL)).toBe(3)
    // A dish that is a normal portion is still sized by the meal
    expect(mealSizedServings({ name: 'Pasta with Tomato Sauce', writtenServings: 4, totalCalories: 2160, totalGrams: 1500, mealTypes: ['Dinner'] }, FULL)).toBe(3)
  })

  it('never stretches a serving in pieces, or a burger or wrap, to reach the calories', () => {
    // 12 cabbage rolls, 1780 kcal: by calories 5 each, now 3
    expect(mealSizedServings({ name: 'Keto Cabbage Rolls', writtenServings: 12, totalCalories: 1780, totalGrams: 1719, mealTypes: ['Dinner'] }, FULL)).toBe(4)
    // 12 cauliflower muffins, 1165 kcal: by calories 5 each, now 2
    expect(mealSizedServings({ name: 'Cauliflower Breakfast Muffins', writtenServings: 12, totalCalories: 1165, totalGrams: 1209, mealTypes: ['Breakfast'] }, FULL)).toBe(6)
    // Crackers are too small to count out
    expect(mealSizedServings({ name: 'Homemade Cracker', writtenServings: 100, totalCalories: 1880, totalGrams: 440, mealTypes: ['Snacks'] }, FULL)).toBeCloseTo(9.09, 1)
    expect(mealSizedServings({ name: 'The Perfect Burger', writtenServings: 4, totalCalories: 1045, totalGrams: 553, mealTypes: ['Dinner'] }, FULL)).toBe(4)
    expect(mealSizedServings({ name: 'Tuna Salad Wraps with Lemon Dressing', writtenServings: 3, totalCalories: 1028, totalGrams: 730, mealTypes: ['Lunch'] }, FULL)).toBe(3)
    expect(mealSizedServings({ name: 'Ham and Cheese Quesadilla', writtenServings: 2, totalCalories: 914, totalGrams: 330, mealTypes: ['Lunch'] }, FULL)).toBe(2)
  })

  it('weighs what is eaten: a soup with its water, but not pasta water or frying oil', () => {
    const water = { ingredient_name: 'Water', quantity_grams: 2840 }
    const beets = { ingredient_name: 'Beets', quantity_grams: 400 }
    expect(eatenGrams("Doris' Borscht", [water, beets])).toBe(3240)
    expect(eatenGrams('Miso Udon Noodle Soup', [water, beets])).toBe(3240)
    expect(eatenGrams('Cacio e Pepe', [water, beets])).toBe(400)
    expect(eatenGrams('Butter Chicken with Rice', [{ ingredient_name: 'Water (for cooking rice)', quantity_grams: 400 }, beets])).toBe(400)
    expect(eatenGrams('Fresh Spring Rolls', [{ ingredient_name: 'wild Canadian cold water shrimp', quantity_grams: 200 }])).toBe(200)
    expect(eatenGrams('Fried Cod', [{ ingredient_name: 'Vegetable oil (canola)', quantity_grams: 1920 }, { ingredient_name: 'Olive Oil', quantity_grams: 30 }, beets])).toBe(430)
  })

  it('leaves a side, a dessert or a sauce as written', () => {
    expect(mealSizedServings({ name: 'Rice Pilaf', writtenServings: 4, totalCalories: 900, mealTypes: ['Side'] }, FULL)).toBeNull()
    expect(mealSizedServings({ name: 'Brownies', writtenServings: 16, totalCalories: 3200, mealTypes: ['Dessert'] }, FULL)).toBeNull()
    expect(mealSizedServings({ name: 'Mulled Wine', writtenServings: 6, totalCalories: 1200, mealTypes: ['Beverage'] }, FULL)).toBeNull()
    expect(mealSizedServings({ name: 'Stew', writtenServings: 4, totalCalories: 0, mealTypes: ['Dinner'] }, FULL)).toBeNull()
  })

  it('keeps whole pieces in a serving', () => {
    // 16 balls of 116 kcal for a 204 kcal snack: 2 balls each, 8 servings
    const balls = mealSizedServings({ name: 'Peanut Butter Protein Balls', writtenServings: 16, totalCalories: 1856, mealTypes: ['Snacks'] }, FULL)
    expect(balls).toBe(8)
    expect(piecesPerServing({ name: 'Peanut Butter Protein Balls', servings: 8, written_servings: 16 })).toBe(2)
    // One wrap of 418 is nearer a 612 lunch than two
    expect(mealSizedServings({ name: 'Turkey Wraps', writtenServings: 2, totalCalories: 836, mealTypes: ['Lunch'] }, FULL)).toBe(2)
  })

  it('keeps a sandwich one each', () => {
    expect(mealSizedServings({ name: 'Classic Tuna Salad Sandwich', writtenServings: 2, totalCalories: 680, mealTypes: ['Lunch'] }, FULL)).toBe(2)
    expect(piecesPerServing({ name: 'Classic Tuna Salad Sandwich', servings: 2, written_servings: 2 })).toBe(1)
    expect(piecesPerServing({ name: 'Stew', servings: 2.5, written_servings: 4 })).toBe(1)
  })
})

describe('weekPortions with set shares', () => {
  const targets = [
    { user_id: 'mom', member_profile_id: null, calories: 2040, protein_g: 120, carbs_g: null, fat_g: null, portion_fraction: 1 },
    { user_id: 'dad', member_profile_id: null, calories: 2040, protein_g: 120, carbs_g: null, fat_g: null, portion_fraction: 1 },
    { user_id: null, member_profile_id: 'alex', calories: 1250, protein_g: 19, carbs_g: null, fat_g: null, portion_fraction: 0.5 },
  ]
  const roster = ['mom', 'dad', 'alex']
  const item = (calories: number, itemId = 'recipe-1') => ({ item_id: itemId, quantity_grams: 100, calories_per_100g: calories, protein_per_100g: 20, fat_per_100g: 10, carbs_per_100g: 30 })
  const slot = (slot_name: string, meal_items: ReturnType<typeof item>[], more: Partial<PortionSlot> = {}): PortionSlot => ({ day_index: 0, slot_name, extra_portions: 0, meal_id: `meal-${slot_name}`, meals: { meal_items }, ...more })

  it('serves a parent one serving and a child a half, with no multiplier', () => {
    const result = weekPortions([slot('Dinner', [item(714)])], new Map(), '2026-12-14', roster, targets)
    expect(result.week.get('mom')!.servings).toBe(1)
    expect(result.week.get('alex')!.servings).toBe(0.5)
    expect(result.servingsBySlot[0]).toBe(2.5)
    expect(result.familyServing).toBe(1)
    expect(result.week.get('mom')!.percent.calories).toBeCloseTo(1, 6)
  })

  it('makes as many boxes as the meal should give, and measures people on their share of them', () => {
    // Kraft Dinner: 310 kcal a serving, 2.35 servings a box. A 714 kcal dinner for 2.5 portions is 2 boxes
    const kd = slot('Dinner', [item(310, 'ready:kd')])
    expect(houseItemId(kd)).toBe('kd')
    const result = weekPortions([kd], new Map(), '2026-12-14', roster, targets, [], [], new Map([['kd', { unit: 'units', servings_per_unit: 2.35 }]]))
    expect(result.servingsBySlot[0]).toBeCloseTo(4.7, 6)
    expect(result.eaterServingsBySlot[0].get('mom')).toBeCloseTo(1.88, 6)
    expect(result.eaterServingsBySlot[0].get('alex')).toBeCloseTo(0.94, 6)
    // 1.88 servings of 310 against a 714 dinner
    expect(result.week.get('mom')!.percent.calories).toBeCloseTo((1.88 * 310) / 714, 4)
  })

  it('names a meal that is light on its own, until a side makes it up or its day is over', () => {
    const borscht = slot('Dinner', [item(243)])
    const lunch = slot('Lunch', [item(600)])
    const light = (sides: Parameters<typeof weekPortions>[6] = [], settled = new Set<number>()) =>
      weekPortions([lunch, borscht], new Map(), '2026-12-14', roster, targets, [], sides, new Map(), settled).lightMeals
    expect(light()).toEqual([{ slotIndex: 1, calories: 243, wanted: 714 }])
    expect(light([{ day_index: 0, slot_name: 'Dinner', perServing: { calories: 380, protein: 5, fat: 1, carbs: 60 }, byShare: true }])).toEqual([])
    expect(light([], new Set([0]))).toEqual([])
  })

  it('gives one of its servings each of a thing eaten one at a time', () => {
    // Waffles: 2 to a serving
    const waffles = slot('Breakfast', [item(180, 'ready:waffles')])
    const result = weekPortions([waffles], new Map(), '2026-12-14', roster, targets, [], [], new Map([['waffles', { unit: 'units', servings_per_unit: 0.5 }]]))
    expect(result.eaterServingsBySlot[0].get('mom')).toBe(1)
    expect(result.eaterServingsBySlot[0].get('alex')).toBe(0.5)
  })

  it('gives each person their share of a side that goes by share, and all of one that does not', () => {
    const dinner = slot('Dinner', [item(440)])
    const rice = { day_index: 0, slot_name: 'Dinner', perServing: { calories: 274, protein: 5, fat: 1, carbs: 60 } }
    const shared = weekPortions([dinner], new Map(), '2026-12-14', roster, targets, [], [{ ...rice, byShare: true }])
    // Mom: 440 + 274 of a 714 dinner. Alex: half of each against his own dinner (35% of 1250)
    expect(shared.week.get('mom')!.percent.calories).toBeCloseTo(1, 6)
    expect(shared.week.get('alex')!.percent.calories).toBeCloseTo((220 + 137) / (1250 * 0.35), 4)
    const whole = weekPortions([dinner], new Map(), '2026-12-14', roster, targets, [], [rice])
    expect(whole.week.get('alex')!.percent.calories).toBeCloseTo((220 + 274) / (1250 * 0.35), 4)
  })

  it('measures an amount set by hand as what the person gets', () => {
    const dinner = slot('Dinner', [item(714)], { member_servings: { mom: 0.5 }, member_servings_meal_id: 'meal-Dinner' })
    const result = weekPortions([dinner], new Map(), '2026-12-14', roster, targets)
    expect(result.week.get('mom')!.percent.calories).toBeCloseTo(0.5, 6)
    expect(result.week.get('dad')!.percent.calories).toBeCloseTo(1, 6)
  })
})

describe('sidePeople', () => {
  const shares = new Map([['mom', 1], ['dad', 1], ['alex', 0.5]])

  it('counts shares for a side that goes by share and people for any other', () => {
    expect(sidePeople({ by_share: true }, ['mom', 'dad', 'alex'], shares)).toBe(2.5)
    expect(sidePeople({ by_share: false }, ['mom', 'dad', 'alex'], shares)).toBe(3)
  })

  it('leaves out the people who do not have the side, and counts someone with no share as one', () => {
    expect(sidePeople({ by_share: true, not_for: ['dad'] }, ['mom', 'dad', 'alex'], shares)).toBe(1.5)
    expect(sidePeople({ by_share: true }, ['mom', 'guest'], shares)).toBe(2)
  })
})

describe('usualSideCalories', () => {
  const side = { id: 's', recipe_id: 'r', inventory_item_id: null, protein_g: 0, carbs_g: 0, fat_g: 0, whole: false, sort_order: 0 }

  it('adds a serving of each side recipe as it stands now and the servings of each food', () => {
    const sides = [
      { ...side, side_recipe_id: 'rice', name: 'Rice', calories: 250, servings_each: 1 },
      { ...side, side_recipe_id: null, name: 'Buns', calories: 140, servings_each: 2 },
    ]
    expect(usualSideCalories(sides, new Map([['rice', { calories: 274 }]]))).toBe(554)
    // The recipe's nutrition not loaded: what was saved with the side
    expect(usualSideCalories(sides)).toBe(530)
  })
})
