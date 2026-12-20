import { describe, it, expect } from 'vitest'
import { swapCandidates, swapTargetFor, type SwapSlot } from './swapCandidates'

function slot(id: string, day_index: number, slot_name: string, recipeId: string, over: Partial<SwapSlot> = {}): SwapSlot {
  return {
    id,
    day_index,
    slot_name,
    meal_id: `meal-${recipeId}`,
    is_locked: false,
    fill_source: null,
    leftover_of_day: null,
    meals: { meal_items: [{ item_type: 'recipe', item_id: recipeId }] },
    ...over,
  }
}

const slots = [
  slot('a', 0, 'Dinner', 'stir-fry'),
  slot('b', 2, 'Dinner', 'stir-fry'),
  slot('c', 4, 'Dinner', 'stir-fry', { is_locked: true }),
  slot('d', 3, 'Lunch', 'stir-fry', { fill_source: 'leftover', leftover_of_day: 2 }),
  slot('e', 1, 'Dinner', 'curry'),
]

describe('swapTargetFor', () => {
  it('picks the last appearance of the meal that is not locked or leftovers', () => {
    expect(swapTargetFor(slots, 'meal-stir-fry')?.id).toBe('b')
  })

  it('finds nothing when every appearance is pinned', () => {
    expect(swapTargetFor(slots.filter(s => s.id === 'c' || s.id === 'd'), 'meal-stir-fry')).toBeNull()
  })
})

describe('swapCandidates', () => {
  const recipes = [
    { id: 'stir-fry', name: 'Chicken Stir-Fry', meal_types: ['Dinner'] },
    { id: 'curry', name: 'Turkey Curry', meal_types: ['Dinner'] },
    { id: 'tacos', name: 'Beef Tacos', meal_types: ['Dinner'] },
    { id: 'salad', name: 'Chicken Caesar Salad', meal_types: [] },
    { id: 'oats', name: 'Overnight Oats', meal_types: ['Breakfast'] },
    { id: 'pasta', name: 'Chicken Alfredo Pasta', meal_types: ['Dinner', 'Lunch'] },
    { id: 'mystery', name: 'Chicken Mystery', meal_types: ['Dinner'] },
  ]
  const macros = new Map([
    ['stir-fry', { calories: 420, protein: 35, fat: 10, carbs: 40 }],
    ['tacos', { calories: 640, protein: 30, fat: 30, carbs: 50 }],
    ['salad', { calories: 430, protein: 33, fat: 20, carbs: 15 }],
    ['pasta', { calories: 500, protein: 36, fat: 18, carbs: 45 }],
  ])
  const target = slots[1]

  it('offers recipes that fit the slot and are not planned, closest in calories and protein first', () => {
    expect(swapCandidates(recipes, macros, slots, target).map(r => r.id)).toEqual(['salad', 'pasta', 'tacos'])
  })

  it('never offers a beverage in place of a meal', () => {
    const withDrink = [{ id: 'wine', name: 'Mulled Wine', meal_types: ['Beverage'] }, ...recipes]
    expect(swapCandidates(withDrink, macros, slots, target, '', 10).map(r => r.id)).not.toContain('wine')
  })

  it('narrows to recipes whose name has every typed word, and puts ones with no nutrition data last', () => {
    expect(swapCandidates(recipes, macros, slots, target, 'chicken').map(r => r.id)).toEqual(['salad', 'pasta', 'mystery'])
    expect(swapCandidates(recipes, macros, slots, target, 'chicken pasta').map(r => r.id)).toEqual(['pasta'])
    expect(swapCandidates(recipes, macros, slots, target, 'lobster')).toEqual([])
  })
})
