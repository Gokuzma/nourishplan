import { describe, it, expect } from 'vitest'
import {
  normaliseToCostPer100g,
  computeRecipeCostPerServing,
  computeRecipeCostWithEstimates,
  formatFoodPriceDetail,
  formatCost,
  summariseWeeklySpend,
} from './cost'

describe('normaliseToCostPer100g', () => {
  it('converts $4.50 per kg to $0.45 per 100g', () => {
    expect(normaliseToCostPer100g(4.50, 1, 'kg')).toBeCloseTo(0.45)
  })

  it('converts $7.99 for 900g to ~$0.888 per 100g', () => {
    expect(normaliseToCostPer100g(7.99, 900, 'g')).toBeCloseTo(0.8878, 3)
  })

  it('converts $3.00 for 500g to $0.60 per 100g', () => {
    expect(normaliseToCostPer100g(3.00, 500, 'g')).toBeCloseTo(0.60)
  })

  it('converts $2.50 per litre to $0.25 per 100g', () => {
    expect(normaliseToCostPer100g(2.50, 1, 'l')).toBeCloseTo(0.25)
  })

  it('handles ml unit: $1.00 for 500ml = $0.20 per 100g', () => {
    expect(normaliseToCostPer100g(1.00, 500, 'ml')).toBeCloseTo(0.20)
  })

  it('returns 0 when quantity is 0 (avoid division by zero)', () => {
    expect(normaliseToCostPer100g(5.00, 0, 'g')).toBe(0)
  })
})

describe('computeRecipeCostPerServing', () => {
  it('returns correct cost when all ingredients are priced', () => {
    const ingredients = [
      { quantity_grams: 200, cost_per_100g: 0.50 }, // $1.00
      { quantity_grams: 100, cost_per_100g: 1.00 }, // $1.00
    ]
    const result = computeRecipeCostPerServing(ingredients, 4)
    expect(result.costPerServing).toBeCloseTo(0.50)
    expect(result.pricedCount).toBe(2)
    expect(result.totalCount).toBe(2)
  })

  it('sums only priced ingredients when partial pricing exists', () => {
    const ingredients = [
      { quantity_grams: 200, cost_per_100g: 0.50 }, // $1.00
      { quantity_grams: 100, cost_per_100g: null },  // unpriced
      { quantity_grams: 150, cost_per_100g: null },  // unpriced
    ]
    const result = computeRecipeCostPerServing(ingredients, 2)
    expect(result.costPerServing).toBeCloseTo(0.50)
    expect(result.pricedCount).toBe(1)
    expect(result.totalCount).toBe(3)
  })

  it('returns 0 cost and 0 pricedCount when no ingredients are priced', () => {
    const ingredients = [
      { quantity_grams: 200, cost_per_100g: null },
      { quantity_grams: 100, cost_per_100g: null },
    ]
    const result = computeRecipeCostPerServing(ingredients, 4)
    expect(result.costPerServing).toBe(0)
    expect(result.pricedCount).toBe(0)
    expect(result.totalCount).toBe(2)
  })

  it('returns 0 when servings is 0 (no division by zero)', () => {
    const ingredients = [{ quantity_grams: 200, cost_per_100g: 1.00 }]
    const result = computeRecipeCostPerServing(ingredients, 0)
    expect(result.costPerServing).toBe(0)
  })

  it('returns empty result for empty ingredient list', () => {
    const result = computeRecipeCostPerServing([], 4)
    expect(result.costPerServing).toBe(0)
    expect(result.pricedCount).toBe(0)
    expect(result.totalCount).toBe(0)
  })
})

describe('formatCost', () => {
  it('formats 2.45 as "$2.45"', () => {
    expect(formatCost(2.45)).toBe('$2.45')
  })

  it('formats 0 as "$0.00"', () => {
    expect(formatCost(0)).toBe('$0.00')
  })

  it('formats fractional amounts with 2 decimal places', () => {
    expect(formatCost(1.5)).toBe('$1.50')
  })

  it('formats large values correctly', () => {
    expect(formatCost(12.99)).toBe('$12.99')
  })
})

describe('summariseWeeklySpend', () => {
  it('tracks cook + takeout when no grocery spend is recorded (legacy weeks)', () => {
    const result = summariseWeeklySpend(
      [
        { amount: 12.5, source: 'cook' },
        { amount: 8.0, source: 'cook' },
      ],
      [15.0, null]
    )
    expect(result).toEqual({ totalSpend: 35.5, cookSpend: 20.5, grocerySpend: 0, foodLogSpend: 15.0 })
  })

  it('switches to grocery + takeout once grocery spend exists — cook is informational, never double-counted', () => {
    const result = summariseWeeklySpend(
      [
        { amount: 182.0, source: 'grocery' },
        { amount: 12.5, source: 'cook' },
        { amount: 8.0, source: 'cook' },
      ],
      [15.0]
    )
    expect(result.totalSpend).toBe(197.0)
    expect(result.grocerySpend).toBe(182.0)
    expect(result.cookSpend).toBe(20.5)
    expect(result.foodLogSpend).toBe(15.0)
  })

  it('sums multiple grocery trips in the same week', () => {
    const result = summariseWeeklySpend(
      [
        { amount: 120.0, source: 'grocery' },
        { amount: 62.0, source: 'grocery' },
      ],
      []
    )
    expect(result.totalSpend).toBe(182.0)
    expect(result.grocerySpend).toBe(182.0)
  })

  it('handles empty inputs and null amounts', () => {
    expect(summariseWeeklySpend([], [])).toEqual({
      totalSpend: 0, cookSpend: 0, grocerySpend: 0, foodLogSpend: 0,
    })
    expect(summariseWeeklySpend([{ amount: null, source: 'grocery' }], [null]).totalSpend).toBe(0)
  })
})

describe('computeRecipeCostWithEstimates', () => {
  const ingredients = [
    { quantity_grams: 200, cost_per_100g: 1.5, name: 'chicken' },
    { quantity_grams: 100, cost_per_100g: null, name: 'saffron rice mix' },
    { quantity_grams: 500, cost_per_100g: null, name: 'water' },
  ]

  it('costs an unpriced ingredient at the typical price and says how much is a guess', () => {
    const result = computeRecipeCostWithEstimates(ingredients, 2, 0.44)
    expect(result.costPerServing).toBeCloseTo((3 + 0.44) / 2)
    expect(result.estimatedPerServing).toBeCloseTo(0.22)
    expect(result.unpricedCount).toBe(1)
    expect(result.totalCount).toBe(3)
  })

  it('has no estimate when every price is known, and water stays free', () => {
    const result = computeRecipeCostWithEstimates([ingredients[0], ingredients[2]], 2, 0.44)
    expect(result.estimatedPerServing).toBe(0)
    expect(result.costPerServing).toBeCloseTo(1.5)
  })
})

describe('formatFoodPriceDetail', () => {
  it('shows the pack, the price and weight of one item, and the price by weight for a counted food', () => {
    expect(formatFoodPriceDetail({ cost_per_100g: 0.61, cost_per_unit: 0.3063, grams_per_unit: 50, pack_size: '30 ct', pack_price: 9.19 }))
      .toBe('30 ct for $9.19 · $0.31 each · 50 g/ml each · $0.61/100g')
  })

  it('shows a weighed pack, a per-kilo price and a price with no pack', () => {
    expect(formatFoodPriceDetail({ cost_per_100g: 1.275, pack_size: '454 g', pack_price: 5.79 })).toBe('454 g for $5.79 · $1.27/100g')
    expect(formatFoodPriceDetail({ cost_per_100g: 0.152, pack_size: 'per kg', pack_price: 1.52 })).toBe('$1.52/kg')
    expect(formatFoodPriceDetail({ cost_per_100g: 0.5 })).toBe('$0.50/100g')
  })
})
