import { describe, it, expect } from 'vitest'
import { nutritionWithMilk, withMilk } from './drinkMilk'
import type { NormalizedFoodResult } from '../types/database'

const size = { description: 'Tall', grams: 354, calories: 150, protein: 10, fat: 6, carbs: 15, sugar: 14 }
const latte: NormalizedFoodResult = {
  id: 'l', name: 'Caffè Latte', source: 'custom', calories: 40, protein: 2.6, fat: 1.5, carbs: 4, liquid: true,
  milk: { base: '2%', ml: { Grande: 330, Tall: 270 } },
  portions: [{ description: 'Grande', grams: 473, size: true }, { description: 'Tall', grams: 354, size }],
}
const grande = { description: 'Grande', grams: 473, size: true as const }

describe('another milk in a drink', () => {
  it('keeps the chain figures for the standard milk', () => {
    expect(nutritionWithMilk(latte, grande, '2%').calories).toBeCloseTo(189.2)
    expect(withMilk(latte, '2%')).toBe('Caffè Latte')
  })
  it('changes by the milk in the size picked', () => {
    expect(nutritionWithMilk(latte, grande, 'skim').calories).toBeCloseTo(189.2 - 3.3 * 16)
    const tall = nutritionWithMilk(latte, { description: 'Tall', grams: 354, size }, 'whole')
    expect(tall.calories).toBeCloseTo(150 + 2.7 * 12)
    expect(tall.micronutrients.sugar).toBe(14)
    expect(withMilk(latte, 'whole')).toBe('Caffè Latte (whole milk)')
  })
  it('takes a share of the usual size by the millilitre', () => {
    const one = nutritionWithMilk(latte, { description: 'ml', grams: 236.5 }, 'skim')
    expect(one.calories).toBeCloseTo(94.6 - 1.65 * 16, 0)
  })
  it('never goes below nothing', () => {
    expect(nutritionWithMilk({ ...latte, fat: 0.1 }, grande, 'skim').fat).toBe(0)
  })
  it('works for a drink in one size', () => {
    const cortado = { ...latte, calories: 38, milk: { base: 'whole' as const, ml: { '': 130 } }, portions: [{ description: 'serving', grams: 236 }] }
    expect(nutritionWithMilk(cortado, { description: 'serving', grams: 236 }, 'oat').calories).toBeCloseTo(89.68 - 1.3 * 11, 0)
  })
})
