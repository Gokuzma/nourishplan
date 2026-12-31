import { describe, expect, it } from 'vitest'
import { ingredientsAsCooked } from './cookedIngredients'
import { closeDayLines } from './closeDay'

const name = 'Classic Scrambled Eggs, Toast and Crispy Bacon'
const eaters = [{ servings: 1 }, { servings: 1 }, { servings: 0.5 }]
const row = (id: string, ingredient_name: string, display_amount: number, display_unit: string, quantity_grams: number) =>
  ({ id, recipe_id: 'r', ingredient_type: 'food', ingredient_id: id, ingredient_name, display_amount, display_unit, quantity_grams })
const ingredients = [row('e', 'Eggs', 6, 'large', 300), row('b', 'Bacon', 6, 'slice', 120), row('u', 'Butter', 2, 'tbsp', 28)]

describe('what a counted-out breakfast takes from the stock', () => {
  it('is what everyone gets, from Mark as cooked', () => {
    const used = ingredientsAsCooked({ recipeId: 'r', ingredients: ingredients as never, swaps: [], inventory: [], times: 0.625, meal: { name, servings: 4, eaters } })
    const taken = used.map(ingredient => Math.round(ingredient.quantity_grams * 0.625 * 100) / 100)
    expect(taken).toEqual([250, 100, 17.5])
    expect(Math.round(used[0].display_amount! * 0.625)).toBe(5)
  })
  it('and from Close the day', () => {
    const item = (id: string, food_name: string) => ({ id: `i-${id}`, food_id: id, food_name, unit: 'g', quantity_remaining: 1000, removed_at: null, is_leftover: false })
    const lines = closeDayLines({
      slots: [{ id: 's', slot_name: 'Breakfast', meal_id: 'm', day_index: 3, meals: { name, meal_items: [{ item_type: 'recipe', item_id: 'r' }] } }] as never,
      eatersBySlotId: new Map([['s', 3]]),
      cookScaleBySlotId: new Map([['s', 0.625]]),
      recipeServings: new Map([['r', 4]]),
      tableBySlotId: new Map([['s', eaters]]),
      ingredients: ingredients as never,
      inventory: [item('e', 'Eggs'), item('b', 'Bacon')] as never,
      logs: [],
      cookedRecipeIds: new Set(),
    })
    expect(lines.map(line => [line.itemName, line.amount])).toEqual([['Bacon', 100], ['Eggs', 250]])
  })
})
