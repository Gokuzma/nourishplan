import { describe, it, expect } from 'vitest'
import { loggedRecipeTotals } from './loggedRecipe'

const eggs = { ingredient_name: 'Eggs', quantity_grams: 200, calories_per_100g: 150, protein_per_100g: 12, carbs_per_100g: 1, fat_per_100g: 10 }
const bread = { ingredient_name: 'Whole wheat bread', quantity_grams: 60, calories_per_100g: 250, protein_per_100g: 10, carbs_per_100g: 45, fat_per_100g: 3 }

describe('loggedRecipeTotals', () => {
  it('gives each ingredient its share for the servings', () => {
    // half the recipe: 100 g eggs, 30 g bread
    expect(loggedRecipeTotals([eggs, bread], 0.5, {}).calories).toBeCloseTo(150 + 75, 5)
  })

  it('uses the amount typed for an ingredient instead of its share', () => {
    // the eggs as served, but 45 g of bread: someone else's toast too
    const total = loggedRecipeTotals([eggs, bread], 0.5, { 'whole wheat bread': 45 })
    expect(total.calories).toBeCloseTo(150 + 112.5, 5)
    expect(total.carbs).toBeCloseTo(1 + 20.25, 5)
  })
})
