import { describe, it, expect } from 'vitest'
import { displayFitsGrams, sanitizeDisplayUnit } from './displayUnits'

describe('displayFitsGrams', () => {
  it('refuses a can far bigger than the grams it stands for', () => {
    expect(displayFitsGrams(1, 'can (796 ml)', 240)).toBe(false)
    expect(displayFitsGrams(1.42, 'can (796 ml)', 340)).toBe(false)
  })
  it('takes a can whose contents, whole or drained, are the grams', () => {
    expect(displayFitsGrams(1, 'can (398 ml)', 240)).toBe(true)
    expect(displayFitsGrams(1, 'can (796 ml)', 794)).toBe(true)
    expect(displayFitsGrams(2, 'can (156 ml)', 340)).toBe(true)
    expect(displayFitsGrams(0.5, 'can (540 ml)', 135)).toBe(true)
  })
  it('refuses kilograms written for pounds, and leaves cups and counts alone', () => {
    expect(displayFitsGrams(1.75, 'kg', 793)).toBe(false)
    expect(displayFitsGrams(1.5, 'kg', 1500)).toBe(true)
    expect(displayFitsGrams(2, 'cup', 480)).toBe(true)
    expect(displayFitsGrams(2, '', 300)).toBe(true)
  })
})

describe('sanitizeDisplayUnit', () => {
  it('drops a label that cannot be the grams, so the grams are shown', () => {
    expect(sanitizeDisplayUnit({ display_amount: 1, display_unit: 'can (796 ml)' }, 240)).toEqual({ display_amount: null, display_unit: null })
    expect(sanitizeDisplayUnit({ display_amount: 1, display_unit: 'Cans (398ml)' }, 240)).toEqual({ display_amount: 1, display_unit: 'can (398 ml)' })
    expect(sanitizeDisplayUnit({ display_amount: 1, display_unit: 'can (796 ml)' })).toEqual({ display_amount: 1, display_unit: 'can (796 ml)' })
  })
})
