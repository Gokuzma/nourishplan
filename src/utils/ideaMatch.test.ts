import { describe, expect, it } from 'vitest'
import { guessIdeaMeal, recipeForIdea } from './ideaMatch'

const cookbook = [
  { name: 'Trail Mix with Dates', ingredients: ['almonds', 'cashews', 'dates', 'dark chocolate chips'] },
  { name: 'Hummus and Vegetable Sticks', ingredients: ['hummus', 'carrots', 'cucumber'] },
  { name: 'Greek Yogurt with Berries and Granola', ingredients: ['plain Greek yogurt', 'blueberries', 'granola'] },
  { name: 'Turkey and Cheese Roll-Ups', ingredients: ['sliced turkey', 'cheddar cheese'] },
]

describe('recipeForIdea', () => {
  it('hides an idea the cookbook has under another name', () => {
    expect(recipeForIdea('Trail Mix', cookbook)?.name).toBe('Trail Mix with Dates')
    expect(recipeForIdea('Hummus & Veggie Sticks', cookbook)?.name).toBe('Hummus and Vegetable Sticks')
    expect(recipeForIdea('Hummus with Vegetables', cookbook)?.name).toBe('Hummus and Vegetable Sticks')
    expect(recipeForIdea('Turkey Roll-Ups', cookbook)?.name).toBe('Turkey and Cheese Roll-Ups')
  })

  it('counts one berry for another, as the planner swaps them', () => {
    expect(recipeForIdea('Greek Yogurt with Mixed Berries', cookbook)?.name).toBe('Greek Yogurt with Berries and Granola')
  })

  it('keeps a new version that adds something the recipe lacks', () => {
    expect(recipeForIdea('Greek Yogurt with Berries and Almonds', cookbook)).toBeUndefined()
    expect(recipeForIdea('Turkey Wraps', cookbook)).toBeUndefined()
    expect(recipeForIdea('Hummus & Pita', cookbook)).toBeUndefined()
  })
})

describe('guessIdeaMeal', () => {
  it('sorts by the name', () => {
    expect(guessIdeaMeal('Overnight Oats with Berries')).toBe('Breakfast')
    expect(guessIdeaMeal('Trail Mix')).toBe('Snacks')
    expect(guessIdeaMeal('Turkey Sandwich')).toBe('Lunch')
    expect(guessIdeaMeal('Big-Batch Chicken and Vegetable Soup')).toBe('Dinner')
    expect(guessIdeaMeal('Chickpea Curry')).toBe('Dinner')
  })
})
