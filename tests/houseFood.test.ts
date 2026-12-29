import { describe, it, expect } from 'vitest'
import {
  houseFoods,
  isDrinkName,
  isSnackItem,
  readyMealItemKey,
  readyMealItemRow,
  readyMealName,
  readyMealSlotsFor,
  type HouseFoodRow,
} from '../supabase/functions/_shared/houseFood'

function row(overrides: Partial<HouseFoodRow>): HouseFoodRow {
  return {
    id: 'inv-1',
    food_name: 'Rice Crackers',
    quantity_remaining: 12,
    unit: 'units',
    storage_location: 'pantry',
    is_leftover: false,
    expires_at: null,
    removed_at: null,
    eat_as_is: false,
    is_ready_meal: false,
    ready_meal_slots: null,
    serving_grams: null,
    servings_per_unit: null,
    serving_calories: null,
    serving_protein_g: null,
    serving_carbs_g: null,
    serving_fat_g: null,
    ...overrides,
  }
}

const crackers = row({ id: 'inv-crackers', eat_as_is: true })
const burritos = row({
  id: 'inv-burrito', food_name: 'Breakfast Burritos', storage_location: 'freezer', quantity_remaining: 6,
  is_ready_meal: true, ready_meal_slots: ['Breakfast'], servings_per_unit: 1,
  serving_calories: 310, serving_protein_g: 14, serving_carbs_g: 30, serving_fat_g: 12,
})

describe('isDrinkName', () => {
  it('knows a drink from a food named after one', () => {
    for (const name of ['Sports Drink Mix, Orange (packet)', 'Orange Juice, No Pulp', 'Ginger Ale']) expect(isDrinkName(name)).toBe(true)
    for (const name of ['SuperJuice Organic Freezie Pops', 'Frozen Juice Bars', 'Baking Soda', 'ReaLemon Lemon Juice', 'Pineapple in Juice', 'Yogourt Granola Bar, Vanilla', 'Rye Crispbread, Multi-Grain']) expect(isDrinkName(name)).toBe(false)
  })
  it('does not offer a drink as a snack', () => {
    expect(isSnackItem(row({ food_name: 'Sports Drink Mix, Orange (packet)', eat_as_is: true }))).toBe(false)
  })
})

describe('isSnackItem / readyMealSlotsFor', () => {
  it('a snack is eaten as it is, and is not a ready meal or a leftover', () => {
    expect(isSnackItem(crackers)).toBe(true)
    expect(isSnackItem(row({ eat_as_is: true, is_ready_meal: true }))).toBe(false)
    expect(isSnackItem(row({ eat_as_is: true, is_leftover: true }))).toBe(false)
    expect(isSnackItem(row({}))).toBe(false)
  })

  it('a snack suits Snacks; a ready meal suits its own meals, lunch and dinner when it lists none', () => {
    expect(readyMealSlotsFor(crackers)).toEqual(['Snacks'])
    expect(readyMealSlotsFor(burritos)).toEqual(['Breakfast'])
    expect(readyMealSlotsFor(row({ is_ready_meal: true, ready_meal_slots: [] }))).toEqual(['Lunch', 'Dinner'])
    expect(readyMealSlotsFor(row({ is_ready_meal: true, ready_meal_slots: null }))).toEqual(['Lunch', 'Dinner'])
  })
})

describe('readyMealItemRow', () => {
  it('is one food item keyed by the inventory id, holding per-serving values at 100 g', () => {
    expect(readyMealItemKey('inv-burrito')).toBe('ready:inv-burrito')
    expect(readyMealItemRow(burritos, 'Breakfast Burritos')).toEqual({
      item_type: 'food',
      item_id: 'ready:inv-burrito',
      item_name: 'Breakfast Burritos',
      quantity_grams: 100,
      calories_per_100g: 310,
      protein_per_100g: 14,
      carbs_per_100g: 30,
      fat_per_100g: 12,
      sort_order: 0,
    })
  })

  it('counts nutrition that is not recorded as zero', () => {
    const item = readyMealItemRow(crackers, 'Rice Crackers')
    expect([item.calories_per_100g, item.protein_per_100g, item.carbs_per_100g, item.fat_per_100g]).toEqual([0, 0, 0, 0])
  })

  it('removes control characters from the meal name', () => {
    expect(readyMealName('Rice\u0000 Crackers\n')).toBe('Rice Crackers')
  })
})

describe('houseFoods', () => {
  const TODAY = '2026-12-01'

  it('lists ready meals and snacks with their kind, meals, servings and what is left', () => {
    expect(houseFoods([crackers, burritos], TODAY)).toEqual([
      { id: 'inv-crackers', name: 'Rice Crackers', kind: 'snack', slots: ['Snacks'], servings: 12, left: '12 left', storage_location: 'pantry', calories: null, protein: null },
      { id: 'inv-burrito', name: 'Breakfast Burritos', kind: 'ready meal', slots: ['Breakfast'], servings: 6, left: '6 left', storage_location: 'freezer', calories: 310, protein: 14 },
    ])
  })

  it('says what is left of an item kept by weight in its own unit', () => {
    const soup = row({ id: 'inv-soup', food_name: 'Lentil Soup', is_ready_meal: true, quantity_remaining: 1.5, unit: 'kg', serving_grams: 400 })
    expect(houseFoods([soup], TODAY)[0]).toMatchObject({ left: '1.5 kg left', servings: 3 })
  })

  it('leaves out what cannot be eaten from the house', () => {
    const rows = [
      row({ id: 'plain', food_name: 'Flour' }),
      row({ id: 'removed', eat_as_is: true, removed_at: '2026-11-30T10:00:00Z' }),
      row({ id: 'gone', eat_as_is: true, quantity_remaining: 0 }),
      row({ id: 'expired', eat_as_is: true, expires_at: '2026-11-30' }),
      row({ id: 'today', eat_as_is: true, expires_at: '2026-12-01' }),
    ]
    expect(houseFoods(rows, TODAY).map(food => food.id)).toEqual(['today'])
  })

  it('offers a leftover kept in the inventory, such as a frozen pack, as a leftover for lunch or dinner', () => {
    const pack = row({ id: 'pack', food_name: 'Salsa Verde Chicken, frozen pack', is_leftover: true, quantity_remaining: 2, unit: 'units', unit_size: 250, serving_grams: 250 })
    expect(houseFoods([pack], TODAY)[0]).toMatchObject({ id: 'pack', kind: 'leftover', slots: ['Lunch', 'Dinner'], left: '2 left' })
  })

  it('keeps an item past its date when it is marked "use this up"', () => {
    const rows = [
      row({ id: 'expired', eat_as_is: true, expires_at: '2026-11-30' }),
      row({ id: 'checked', eat_as_is: true, expires_at: '2026-11-30', use_up: true }),
    ]
    expect(houseFoods(rows, TODAY).map(food => food.id)).toEqual(['checked'])
  })
})
