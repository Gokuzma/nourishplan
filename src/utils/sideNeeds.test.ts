import { describe, it, expect } from 'vitest'
import { suggestSideNeed, type SideNeedInput } from './sideNeeds'

const recipe = (name: string, ingredients: [string, number][], extra: Partial<SideNeedInput> = {}): SideNeedInput => ({
  name,
  servings: 4,
  meal_types: ['Dinner'],
  ingredients: ingredients.map(([ingredient_name, quantity_grams]) => ({ ingredient_name, quantity_grams })),
  ...extra,
})

describe('suggestSideNeed', () => {
  it('needs nothing for a dish that is a meal on its own', () => {
    expect(suggestSideNeed(recipe('Beef and Barley Soup', [['beef', 500]])).need).toBe('none')
    expect(suggestSideNeed(recipe('Chicken Caesar Salad', [['chicken', 500]])).need).toBe('none')
    expect(suggestSideNeed(recipe('Teriyaki Chicken with Rice', [['chicken', 500]])).need).toBe('none')
  })

  it('needs nothing for a breakfast', () => {
    expect(suggestSideNeed(recipe('Pancakes', [['flour', 300]], { meal_types: ['Breakfast'] })).need).toBe('none')
  })

  it('needs both for a plain protein', () => {
    const suggestion = suggestSideNeed(recipe('Lemon Garlic Salmon', [['salmon fillet', 600], ['lemon', 50], ['black pepper', 2]]))
    expect(suggestion.need).toBe('both')
  })

  it('needs a veggie when it already has a carb', () => {
    expect(suggestSideNeed(recipe('Creamy Tuscan Chicken Pasta', [['chicken breast', 500], ['penne', 400], ['tomato paste', 30]])).need).toBe('veggie')
  })

  it('needs a carb when it already has vegetables', () => {
    expect(suggestSideNeed(recipe('Chicken and Broccoli Stir Fry', [['chicken', 500], ['broccoli', 400], ['red bell pepper', 150]])).need).toBe('carb')
  })

  it('needs nothing when it has both', () => {
    const suggestion = suggestSideNeed(recipe('Sheet Pan Sausage', [['sausage', 500], ['potatoes', 600], ['green beans', 300]]))
    expect(suggestion).toEqual({ need: 'none', reason: 'has potatoes and green beans' })
  })

  it('does not count a little of something, or the spice pepper', () => {
    expect(suggestSideNeed(recipe('Garlic Chicken', [['chicken', 600], ['spinach', 40], ['pepper', 5], ['rice vinegar', 15]])).need).toBe('both')
  })

  it('reads the name too, and never gives a keto dish a carb', () => {
    expect(suggestSideNeed(recipe('Sausage, Pepper and Spinach Rotini', [['sausage', 500]])).need).toBe('none')
    expect(suggestSideNeed(recipe('Spaghetti Squash And Meatballs', [['spaghetti squash', 1000], ['ground beef', 500]])).need).toBe('carb')
    expect(suggestSideNeed(recipe('Keto Cabbage Rolls', [['cabbage', 800]])).need).toBe('none')
    expect(suggestSideNeed(recipe('Keto Chicken Thighs', [['chicken', 800]])).need).toBe('veggie')
  })
})
