import { describe, it, expect } from 'vitest'
import { dishKind, overDishLimit } from './dishKind'

describe('dishKind', () => {
  it('reads the dish from the end of the name', () => {
    expect(dishKind('Keto Pancakes (Award Winning!)')?.kind).toBe('pancakes')
    expect(dishKind('Spaghetti Squash And Meatballs')?.kind).toBe('meatballs')
    expect(dishKind('Fluffy Pancakes with Strawberries')?.kind).toBe('pancakes')
    expect(dishKind('Thai Red Curry Chicken, Vegetables and Rice')?.kind).toBe('curry')
    expect(dishKind('Crispy Thai Basil Chicken Stir-Fry with Rice')?.kind).toBe('stir fry')
  })

  it('does not take a flavour for the dish', () => {
    expect(dishKind('Chili Roasted Chicken Thighs')).toBeNull()
    expect(dishKind('Grilled Peach Salad with Curry Pecans')?.kind).toBe('salad')
    expect(dishKind('Tofu Spicy Butter Chicken')).toBeNull()
  })
})

describe('overDishLimit', () => {
  it('keeps the first recipe of a dish and the first two of a broad kind', () => {
    const over = overDishLimit([
      { recipeId: 'a', name: 'Turkey Meatballs' },
      { recipeId: 'b', name: 'Swedish Meatballs' },
      { recipeId: 'a', name: 'Turkey Meatballs' },
      { recipeId: 'c', name: 'Lentil Soup' },
      { recipeId: 'd', name: 'Miso Soup' },
      { recipeId: 'e', name: 'Borscht' },
    ])
    expect(over.map(o => o.recipeId)).toEqual(['b', 'e'])
    expect(over[0].keptNames).toEqual(['Turkey Meatballs'])
  })
})
