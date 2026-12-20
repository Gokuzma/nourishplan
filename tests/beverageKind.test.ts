import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { RECIPE_TYPES, computeSlotSupply, isDrinkOnly, isNotAMeal } from '../src/utils/recipeSupply'
import { groupRecipesForSlot } from '../src/utils/recipePicker'
import { sanitizeSuggestedRecipes, VALID_MEAL_TYPES } from '../supabase/functions/_shared/recipeProposals'

const ROOT = path.resolve(__dirname, '..')
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8')

describe('the Beverage kind of recipe', () => {
  it('is one of the kinds a recipe can be, and is not a meal', () => {
    expect(RECIPE_TYPES).toContain('Beverage')
    expect(isNotAMeal(['Beverage'])).toBe(true)
    expect(isNotAMeal(['Dinner'])).toBe(false)
    expect(isNotAMeal([])).toBe(false)
  })

  it('does not count towards any meal\'s supply of recipes', () => {
    const supply = computeSlotSupply([{ meal_types: ['Beverage'] }, { meal_types: ['Beverage'] }, { meal_types: ['Dinner'] }])
    expect(supply.map(slot => slot.available)).toEqual([0, 0, 1, 0])
  })

  it('comes after the recipes that fit when a meal is picked by hand', () => {
    const recipes = [
      { id: 'wine', name: 'Mulled Wine', servings: 6, meal_types: ['Beverage'] },
      { id: 'stew', name: 'Beef Stew', servings: 4, meal_types: ['Dinner'] },
    ]
    const groups = groupRecipesForSlot(recipes, 'Dinner', '')
    expect(groups.slotMatch.map(recipe => recipe.id)).toEqual(['stew'])
    expect(groups.rest.map(recipe => recipe.id)).toEqual(['wine'])
  })

  it('is kept when the recipe helper or Discover drafts a drink', () => {
    expect(VALID_MEAL_TYPES).toContain('Beverage')
    const latte = {
      name: 'Gingerbread Latte', meal_types: ['Beverage'], servings: 2, instructions: '1. Steam the milk.',
      ingredients: [{ name: 'milk', quantity_grams: 480, calories_per_100g: 50, protein_per_100g: 3.4, fat_per_100g: 2, carbs_per_100g: 5 }],
    }
    expect(sanitizeSuggestedRecipes([latte], new Set(), null)[0]).toMatchObject({ name: 'Gingerbread Latte', slot: 'Beverage' })
  })
})

describe('beverages and the planner', () => {
  it('generate-plan drops beverages before anything is planned', () => {
    expect(read('supabase/functions/generate-plan/index.ts')).toContain(
      'return !types.includes("Beverage") || types.some((type) => ["Breakfast", "Lunch", "Dinner", "Snacks"].includes(type));',
    )
  })

  it('plan-chat never offers a beverage as a meal, unless a meal is picked as well', () => {
    expect(read('supabase/functions/plan-chat/index.ts')).toContain(
      'if (types.includes("Beverage") && !types.some((type) => ["Breakfast", "Lunch", "Dinner", "Snacks"].includes(type))) continue;',
    )
  })

  it('a drink with a meal picked as well (a breakfast smoothie) is still a meal', () => {
    expect(isDrinkOnly(['Beverage'])).toBe(true)
    expect(isDrinkOnly(['Breakfast', 'Beverage'])).toBe(false)
    expect(isNotAMeal(['Breakfast', 'Beverage'])).toBe(false)
    expect(isNotAMeal(['Dessert', 'Snacks'])).toBe(true)
    const supply = computeSlotSupply([{ meal_types: ['Breakfast', 'Beverage'] }])
    expect(supply.find(row => row.slot === 'Breakfast')?.available).toBe(1)
  })

  it('import and "make this" accept the kind', () => {
    expect(read('supabase/functions/import-recipe/index.ts')).toContain('"Dessert", "Side", "Beverage", "Ingredient"] as const')
    expect(read('supabase/functions/create-recipe-from-suggestion/index.ts')).toContain('"Dessert", "Side", "Beverage"]')
  })
})
