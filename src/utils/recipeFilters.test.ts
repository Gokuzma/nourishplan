import { describe, it, expect } from 'vitest'
import { NO_FILTERS, activeFilterCount, filterRecipes } from './recipeFilters'

const recipes = [
  { id: 'a', name: 'Chicken Stir-Fry', notes: null, meal_types: ['Dinner'], freezer_friendly: false, created_at: '2026-01-01' },
  { id: 'b', name: 'Overnight Oats', notes: 'make ahead', meal_types: ['Breakfast'], freezer_friendly: false, created_at: '2026-03-01' },
  { id: 'c', name: 'Beef Chili', notes: null, meal_types: ['Lunch', 'Dinner'], freezer_friendly: true, created_at: '2026-02-01' },
  { id: 'd', name: 'Anything Bowl', notes: null, meal_types: [], freezer_friendly: null, created_at: '2025-12-01' },
]
const facts = {
  ingredients: new Map([['a', ['chicken breast', 'broccoli']], ['c', ['ground beef', 'kidney beans']], ['d', ['rice', 'chicken thigh']]]),
  macros: new Map([['a', { calories: 420, protein: 45 }], ['b', { calories: 350, protein: 12 }], ['c', { calories: 510, protein: 32 }]]),
  ratings: new Map([['a', 4.5], ['c', 3]]),
}
const names = (list: { name: string }[]) => list.map(recipe => recipe.name)

describe('filterRecipes', () => {
  it('lists everything by name with no filters', () => {
    expect(names(filterRecipes(recipes, NO_FILTERS, facts))).toEqual(['Anything Bowl', 'Beef Chili', 'Chicken Stir-Fry', 'Overnight Oats'])
  })

  it('searches the name, the notes and the ingredients, needing every word', () => {
    // Named for it first, then the ones that only have it as an ingredient
    expect(names(filterRecipes(recipes, { ...NO_FILTERS, search: 'chicken' }, facts))).toEqual(['Chicken Stir-Fry', 'Anything Bowl'])
    // An order the person chose is kept as chosen
    expect(names(filterRecipes(recipes, { ...NO_FILTERS, search: 'chicken', sort: 'newest' }, facts))).toEqual(['Chicken Stir-Fry', 'Anything Bowl'])
    expect(names(filterRecipes(recipes, { ...NO_FILTERS, search: 'chicken', sort: 'calories' }, facts))).toEqual(['Chicken Stir-Fry', 'Anything Bowl'])
    expect(names(filterRecipes(recipes, { ...NO_FILTERS, search: 'make ahead' }, facts))).toEqual(['Overnight Oats'])
    expect(names(filterRecipes(recipes, { ...NO_FILTERS, search: 'chicken broccoli' }, facts))).toEqual(['Chicken Stir-Fry'])
  })

  it('filters by meal, counting a recipe with no meal types as fitting any', () => {
    expect(names(filterRecipes(recipes, { ...NO_FILTERS, mealType: 'Dinner' }, facts))).toEqual(['Anything Bowl', 'Beef Chili', 'Chicken Stir-Fry'])
  })

  it('filters by freezer-friendly, favourites and high protein', () => {
    expect(names(filterRecipes(recipes, { ...NO_FILTERS, freezerOnly: true }, facts))).toEqual(['Beef Chili'])
    expect(names(filterRecipes(recipes, { ...NO_FILTERS, favouritesOnly: true }, facts))).toEqual(['Chicken Stir-Fry'])
    expect(names(filterRecipes(recipes, { ...NO_FILTERS, highProteinOnly: true }, facts))).toEqual(['Beef Chili', 'Chicken Stir-Fry'])
  })

  it('sorts by newest, most protein and fewest calories (no data last)', () => {
    expect(names(filterRecipes(recipes, { ...NO_FILTERS, sort: 'newest' }, facts))[0]).toBe('Overnight Oats')
    expect(names(filterRecipes(recipes, { ...NO_FILTERS, sort: 'protein' }, facts))[0]).toBe('Chicken Stir-Fry')
    expect(names(filterRecipes(recipes, { ...NO_FILTERS, sort: 'calories' }, facts))).toEqual(['Overnight Oats', 'Chicken Stir-Fry', 'Beef Chili', 'Anything Bowl'])
  })

  it('counts the filters in use', () => {
    expect(activeFilterCount(NO_FILTERS)).toBe(0)
    expect(activeFilterCount({ ...NO_FILTERS, search: 'x', freezerOnly: true, sort: 'newest' })).toBe(2)
  })
})
