import { describe, it, expect } from 'vitest'
import { sandwichSlices, scaledIngredient } from './cookScale'

describe('scaledIngredient', () => {
  it('multiplies a weight', () => {
    expect(scaledIngredient({ quantity_grams: 150, display_amount: 0.5, display_unit: 'cup' }, 2)).toEqual({ quantity_grams: 300, display_amount: 1, display_unit: 'cup' })
  })

  it('keeps eggs whole: 2 eggs made 2.67 times is 5, and their weight follows', () => {
    expect(scaledIngredient({ quantity_grams: 100, display_amount: 2, display_unit: '' }, 2.67)).toEqual({ quantity_grams: 250, display_amount: 5, display_unit: '' })
  })

  it('keeps slices of bread whole: 2 slices made 1.33 times is 3, not 2⅔', () => {
    expect(scaledIngredient({ quantity_grams: 60, display_amount: 2, display_unit: 'slices' }, 1.33)).toEqual({ quantity_grams: 90, display_amount: 3, display_unit: 'slices' })
  })

  it('never rounds a count down to nothing', () => {
    expect(scaledIngredient({ quantity_grams: 50, display_amount: 1, display_unit: '' }, 0.3).display_amount).toBe(1)
  })

  it('returns the ingredient untouched when made once', () => {
    const egg = { quantity_grams: 50, display_amount: 1, display_unit: '' }
    expect(scaledIngredient(egg, 1)).toBe(egg)
  })
})

describe('sandwichSlices', () => {
  it('gives two slices to an adult and one to a child, for a sandwich only', () => {
    const table = [{ isChild: false }, { isChild: false }, { isChild: true }]
    expect(sandwichSlices('Classic Deli Chicken Sandwich', table)).toBe(5)
    expect(sandwichSlices('Turkey Pesto Panini', table)).toBe(5)
    expect(sandwichSlices('Grilled Cheese and Tomato Soup', table)).toBe(5)
    expect(sandwichSlices('Scrambled Eggs with Toast', table)).toBeNull()
  })

  it('follows the servings set by hand: 6 for guests where the plan has 2½ is 12 slices', () => {
    const table = [{ isChild: false }, { isChild: false }, { isChild: true }]
    expect(sandwichSlices('Quick and Easy Grilled Cheese', table, { scale: 6, plannedScale: 2.5 })).toBe(12)
    expect(sandwichSlices('Quick and Easy Grilled Cheese', table, { scale: 1, plannedScale: 2.5 })).toBe(2)
    expect(sandwichSlices('Quick and Easy Grilled Cheese', table, { scale: 2.5, plannedScale: 2.5 })).toBe(5)
    expect(sandwichSlices('Quick and Easy Grilled Cheese', table, {})).toBe(5)
  })

  it('sets the bread of a sandwich to that many slices, whatever the scale, and leaves the rest', () => {
    const bread = { ingredient_name: 'White bread', quantity_grams: 90, display_amount: 2, display_unit: 'slice' }
    expect(scaledIngredient(bread, 1.4, 5)).toMatchObject({ display_amount: 5, quantity_grams: 225 })
    const tomato = { ingredient_name: 'Tomato', quantity_grams: 100, display_amount: 1, display_unit: '' }
    expect(scaledIngredient(tomato, 1.4, 5).display_amount).toBe(1)
  })
})

describe('sandwichSlices with guests', () => {
  it('counts two slices for each adult and one for each child', () => {
    const table = [{ isChild: false }, { isChild: false }, { isChild: true }, { guests: { adults: 3, children: 1 } }]
    expect(sandwichSlices('Quick and Easy Grilled Cheese', table)).toBe(12)
  })
})
