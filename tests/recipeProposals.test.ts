import { describe, it, expect } from 'vitest'
import { clamp, sanitizeIngredient, sanitizeSuggestedRecipes } from '../supabase/functions/_shared/recipeProposals'

const rice = { name: ' Rice ', quantity_grams: 200, display_amount: 1, display_unit: 'cups', calories_per_100g: 360, protein_per_100g: 7, fat_per_100g: 1, carbs_per_100g: 79 }

function draft(overrides: Record<string, unknown> = {}) {
  return { name: 'Fried Rice', description: ' Quick. ', meal_types: ['Dinner'], servings: 4, instructions: '1. Cook.', ingredients: [rice], ...overrides }
}

describe('clamp', () => {
  it('keeps a number inside 0 and the maximum, and turns anything else into 0', () => {
    expect(clamp(50, 100)).toBe(50)
    expect(clamp(250, 100)).toBe(100)
    expect(clamp(-3, 100)).toBe(0)
    expect(clamp('12', 100)).toBe(0)
    expect(clamp(NaN, 100)).toBe(0)
  })
})

describe('sanitizeIngredient', () => {
  it('trims the name, clamps the nutrition and tidies the display unit', () => {
    expect(sanitizeIngredient({ ...rice, calories_per_100g: 5000 })).toEqual({
      name: 'Rice', quantity_grams: 200, display_amount: 1, display_unit: 'cup',
      calories_per_100g: 900, protein_per_100g: 7, fat_per_100g: 1, carbs_per_100g: 79,
    })
  })

  it('rejects an ingredient with no name or no amount', () => {
    expect(sanitizeIngredient({ ...rice, name: '  ' })).toBeNull()
    expect(sanitizeIngredient({ ...rice, quantity_grams: 0 })).toBeNull()
    expect(sanitizeIngredient(null)).toBeNull()
    expect(sanitizeIngredient('rice')).toBeNull()
  })
})

describe('sanitizeSuggestedRecipes', () => {
  it('turns meal_types into one slot and keeps the rest of the recipe', () => {
    const [recipe] = sanitizeSuggestedRecipes([draft({ meal_types: ['Lunch', 'Dinner', 'Snacks'] })], new Set(), null)
    expect(recipe).toMatchObject({ name: 'Fried Rice', slot: 'Lunch', servings: 4, instructions: '1. Cook.', description: 'Quick.' })
    expect(recipe.ingredients).toHaveLength(1)
  })

  it('drops a recipe named like an existing one, whatever the case, and the same name twice', () => {
    const existing = new Set(['fried rice'])
    expect(sanitizeSuggestedRecipes([draft({ name: 'FRIED RICE' })], existing, null)).toEqual([])
    const kept = sanitizeSuggestedRecipes([draft({ name: 'Egg Rice' }), draft({ name: 'egg rice' })], existing, null)
    expect(kept.map(recipe => recipe.name)).toEqual(['Egg Rice'])
    expect(existing.has('egg rice')).toBe(true)
  })

  it('drops a recipe with no usable ingredient or no valid meal type', () => {
    expect(sanitizeSuggestedRecipes([draft({ ingredients: [{ name: 'x', quantity_grams: 0 }] })], new Set(), null)).toEqual([])
    expect(sanitizeSuggestedRecipes([draft({ meal_types: ['Brunch'] })], new Set(), null)).toEqual([])
    expect(sanitizeSuggestedRecipes([draft({ meal_types: undefined })], new Set(), null)).toEqual([])
    expect(sanitizeSuggestedRecipes([null, 'soup'], new Set(), null)).toEqual([])
  })

  it('accepts Dessert as a meal type', () => {
    expect(sanitizeSuggestedRecipes([draft({ meal_types: ['Dessert'] })], new Set(), null)[0].slot).toBe('Dessert')
  })

  it('forces the requested slot when there is one', () => {
    expect(sanitizeSuggestedRecipes([draft({ meal_types: [] })], new Set(), 'Breakfast')[0].slot).toBe('Breakfast')
  })

  it('falls back to 4 servings and caps them at 24', () => {
    expect(sanitizeSuggestedRecipes([draft({ servings: 'lots' })], new Set(), null)[0].servings).toBe(4)
    expect(sanitizeSuggestedRecipes([draft({ servings: 100 })], new Set(), null)[0].servings).toBe(24)
  })
})
