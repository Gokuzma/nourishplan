import { describe, it, expect } from 'vitest'
import { isOffTheList, missingIngredients, type RemovedItem } from './missingIngredients'

const milk: RemovedItem = { id: 'g1', list_id: 'l1', food_id: null, food_name: 'Whole milk', quantity: 500, unit: 'g', category: 'Dairy', notes: 'removed' }
const ingredients = [
  { recipe_id: 'oats', ingredient_id: 'x1', ingredient_name: 'whole milk' },
  { recipe_id: 'oats', ingredient_id: 'x2', ingredient_name: 'rolled oats' },
  { recipe_id: 'pancakes', ingredient_id: 'x3', ingredient_name: 'Whole Milk' },
  { recipe_id: 'curry', ingredient_id: 'x4', ingredient_name: 'coconut milk' },
]
const slot = (day_index: number, slot_name: string, recipeId: string, name: string) =>
  ({ day_index, slot_name, meals: { name, meal_items: [{ item_type: 'recipe', item_id: recipeId }] } })
// Week of Monday 2026-11-30
const slots = [slot(1, 'Breakfast', 'oats', 'Overnight Oats'), slot(3, 'Breakfast', 'pancakes', 'Pancakes'), slot(2, 'Dinner', 'curry', 'Curry')]

describe('missingIngredients', () => {
  it('warns about a food taken off the list that planned meals need and the house does not have', () => {
    const result = missingIngredients([milk], ingredients, slots, [], '2026-11-30')
    expect(result).toHaveLength(1)
    expect(result[0].neededFor.map(n => `${n.label}: ${n.meal}`)).toEqual(['Tue breakfast: Overnight Oats', 'Thu breakfast: Pancakes'])
  })

  it('says nothing once the food is in the inventory', () => {
    const stock = [{ food_id: null, food_name: 'whole milk', quantity_remaining: 2, removed_at: null }]
    expect(missingIngredients([milk], ingredients, slots, stock, '2026-11-30')).toEqual([])
    const used = [{ food_id: null, food_name: 'whole milk', quantity_remaining: 0, removed_at: null }]
    expect(missingIngredients([milk], ingredients, slots, used, '2026-11-30')).toHaveLength(1)
  })

  it('finds the food in the house under another wording', () => {
    const stock = [{ food_id: null, food_name: '3.25% Homogenized Milk', quantity_remaining: 4, removed_at: null }]
    expect(missingIngredients([milk], ingredients, slots, stock, '2026-11-30')).toEqual([])
  })

  it('does not warn for a recipe where the food was swapped or left out this week', () => {
    const oneLeft = missingIngredients([milk], ingredients, slots, [], '2026-11-30', [{ recipe_id: 'oats', ingredient_name: 'Whole Milk' }])
    expect(oneLeft[0].neededFor.map(n => n.meal)).toEqual(['Pancakes'])
    expect(oneLeft[0].neededFor[0]).toMatchObject({ recipeId: 'pancakes', ingredientName: 'Whole Milk' })
    const none = missingIngredients([milk], ingredients, slots, [], '2026-11-30', [
      { recipe_id: 'oats', ingredient_name: 'whole milk' },
      { recipe_id: 'pancakes', ingredient_name: 'whole milk' },
    ])
    expect(none).toEqual([])
  })

  it('says nothing for a removal that was settled, or a food no planned meal uses', () => {
    expect(missingIngredients([{ ...milk, notes: 'removed-ok' }], ingredients, slots, [], '2026-11-30')).toEqual([])
    expect(missingIngredients([{ ...milk, food_name: 'Dish soap' }], ingredients, slots, [], '2026-11-30')).toEqual([])
  })

  it('matches by food id when both sides have one', () => {
    const byId = { ...milk, food_id: 'x4', food_name: 'Canned coconut milk' }
    expect(missingIngredients([byId], ingredients, slots, [], '2026-11-30')[0].neededFor[0].meal).toBe('Curry')
  })
})

describe('isOffTheList', () => {
  it('is true for removed rows, settled or not, and false for everything else', () => {
    expect(isOffTheList('removed')).toBe(true)
    expect(isOffTheList('removed-ok')).toBe(true)
    expect(isOffTheList('inventory-covered')).toBe(false)
    expect(isOffTheList(null)).toBe(false)
  })
})
