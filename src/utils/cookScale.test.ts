import { describe, it, expect } from 'vitest'
import { scaledIngredient } from './cookScale'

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
