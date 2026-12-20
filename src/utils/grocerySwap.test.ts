import { describe, it, expect } from 'vitest'
import { linesForListItem } from './grocerySwap'

describe('linesForListItem', () => {
  const lines = [
    { recipe_id: 'r1', ingredient_id: 'f-spinach', ingredient_name: 'baby spinach' },
    { recipe_id: 'r2', ingredient_id: 'other-id', ingredient_name: 'Baby Spinach' },
    { recipe_id: 'r2', ingredient_id: 'f-feta', ingredient_name: 'feta' },
    { recipe_id: 'r3', ingredient_id: 'f-cream', ingredient_name: 'heavy cream' },
  ]

  it('finds the line in each recipe, by food or by name', () => {
    expect(linesForListItem({ food_id: 'f-spinach', food_name: 'baby spinach' }, lines, [])).toEqual([
      { recipeId: 'r1', ingredientName: 'baby spinach' },
      { recipeId: 'r2', ingredientName: 'Baby Spinach' },
    ])
  })

  it('changes the original line when the item is itself a replacement, and skips lines already changed', () => {
    const swaps = [{ recipe_id: 'r3', ingredient_name: 'heavy cream', action: 'swap', with_name: 'Half and half' }]
    expect(linesForListItem({ food_id: null, food_name: 'half and half' }, lines, swaps)).toEqual([{ recipeId: 'r3', ingredientName: 'heavy cream' }])
    expect(linesForListItem({ food_id: 'f-cream', food_name: 'heavy cream' }, lines, swaps)).toEqual([])
  })

  it('finds every name on a line that stands for several', () => {
    const yogurts = [
      { recipe_id: 'r1', ingredient_id: 'y1', ingredient_name: 'Greek yogurt' },
      { recipe_id: 'r2', ingredient_id: 'y2', ingredient_name: 'Plain Greek Yogurt' },
      { recipe_id: 'r2', ingredient_id: 'y4', ingredient_name: 'Vanilla Greek Yogurt' },
      { recipe_id: 'r3', ingredient_id: 'y3', ingredient_name: 'Skyr' },
    ]
    const item = { food_id: 'y1', food_name: 'Greek yogurt' }
    expect(linesForListItem(item, yogurts, [])).toEqual([
      { recipeId: 'r1', ingredientName: 'Greek yogurt' },
      { recipeId: 'r2', ingredientName: 'Plain Greek Yogurt' },
    ])
    // Combined by hand, Skyr is on the line too
    expect(linesForListItem(item, yogurts, [], [{ name: 'Skyr', same_as: 'Greek Yogurt' }]).map(line => line.ingredientName)).toEqual(['Greek yogurt', 'Plain Greek Yogurt', 'Skyr'])
  })
})
