import { describe, it, expect } from 'vitest'
import { scratchLinesFor, scratchRecipeFor } from './scratchRecipes'

const homemade = [
  { id: 'tortillas', name: 'Best Ever Homemade Flour Tortillas', meal_types: ['Ingredient'] },
  { id: 'dough', name: 'Homemade Pizza Dough', meal_types: ['Ingredient'] },
  { id: 'peanut', name: 'Peanut Sauce', meal_types: ['Ingredient'] },
  { id: 'pasta', name: 'Homemade Pasta', meal_types: ['Ingredient'] },
  { id: 'gravy', name: 'Gravy', meal_types: ['Ingredient'] },
  { id: 'chili', name: 'Slow Cooker Chili', meal_types: ['Dinner'] },
]

describe('scratchRecipeFor', () => {
  it('finds the homemade recipe an ingredient is made by', () => {
    expect(scratchRecipeFor('large flour tortillas', homemade)?.id).toBe('tortillas')
    expect(scratchRecipeFor('Tortillas', homemade)?.id).toBe('tortillas')
    expect(scratchRecipeFor('refrigerated pizza dough', homemade)?.id).toBe('dough')
    expect(scratchRecipeFor('spicy Thai peanut sauce', homemade)?.id).toBe('peanut')
    expect(scratchRecipeFor('penne pasta', homemade)?.id).toBe('pasta')
    expect(scratchRecipeFor('gravy', homemade)?.id).toBe('gravy')
  })

  it('does not offer one for a different thing that shares a word', () => {
    expect(scratchRecipeFor('whole wheat tortilla', homemade)).toBeUndefined()
    expect(scratchRecipeFor('roasted garlic pasta sauce', homemade)).toBeUndefined()
    expect(scratchRecipeFor('Hunter Gravy Mix', homemade)).toBeUndefined()
    expect(scratchRecipeFor('peanut butter', homemade)).toBeUndefined()
  })

  it('only offers recipes made as ingredients', () => {
    expect(scratchRecipeFor('chili', homemade)).toBeUndefined()
  })
})

describe('scratchLinesFor', () => {
  const lines = [
    { ingredient_type: 'food' as const, ingredient_id: 'flour', ingredient_name: 'all-purpose flour', quantity_grams: 180, display_amount: 1.5, display_unit: 'cup', calories_per_100g: 364, protein_per_100g: 12, fat_per_100g: 2.5, carbs_per_100g: 71 },
    { ingredient_type: 'food' as const, ingredient_id: 'oil', ingredient_name: 'vegetable oil', quantity_grams: 45, display_amount: 3, display_unit: 'tbsp', calories_per_100g: 885, protein_per_100g: 0, fat_per_100g: 100, carbs_per_100g: 0 },
    { ingredient_type: 'recipe' as const, ingredient_id: 'other', ingredient_name: 'Starter', quantity_grams: 50, display_amount: null, display_unit: null, calories_per_100g: null, protein_per_100g: null, fat_per_100g: null, carbs_per_100g: null },
  ]

  it('copies the food lines for the number of batches, amounts and all', () => {
    const copied = scratchLinesFor(lines, 2)
    expect(copied).toHaveLength(2)
    expect(copied[0]).toEqual({ ingredient_id: 'flour', ingredient_name: 'all-purpose flour', quantity_grams: 360, display_amount: 3, display_unit: 'cup', calories_per_100g: 364, protein_per_100g: 12, fat_per_100g: 2.5, carbs_per_100g: 71 })
    expect(copied[1].quantity_grams).toBe(90)
  })
})
