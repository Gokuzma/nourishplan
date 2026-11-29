import { describe, it, expect } from 'vitest'
import { buildStock, buyCost, stockAfter, type PricedIngredient, type StockItem } from '../supabase/functions/_shared/planBudget'

const stockItem = (food_name: string, quantity_remaining: number, unit = 'g', food_id: string | null = null): StockItem =>
  ({ food_id, food_name, quantity_remaining, unit })

const ing = (ingredient_name: string, quantity_grams: number, cost_per_100g: number | null, ingredient_id: string | null = null): PricedIngredient =>
  ({ ingredient_id, ingredient_name, quantity_grams, cost_per_100g })

// $1.40 per 100 g chicken, $0.30 per 100 g rice
const stirFry = [ing('Chicken breast', 500, 1.4, 'ai-uuid-1'), ing('White rice', 300, 0.3, 'ai-uuid-2')]
const curry = [ing('chicken breast', 600, 1.4, 'ai-uuid-3'), ing('Coconut milk', 400, 0.5, 'ai-uuid-4')]

describe('buyCost', () => {
  it('with nothing in the house, a meal costs its full ingredient price', () => {
    expect(buyCost([{ ingredients: stirFry, scale: 1 }], buildStock([]))).toBeCloseTo(7.9, 5)
  })

  it('only what still has to be bought is counted', () => {
    // 300 g of the 500 g chicken is in the house, and all the rice
    const stock = buildStock([stockItem('Chicken Breast', 300), stockItem('white rice', 2, 'kg')])
    expect(buyCost([{ ingredients: stirFry, scale: 1 }], stock)).toBeCloseTo(2.8, 5)
  })

  it('stock is used once: two meals naming the same food cannot both claim it', () => {
    // 600 g chicken on hand against 1,100 g needed across the two meals
    const stock = buildStock([stockItem('chicken breast', 600)])
    const together = buyCost([{ ingredients: stirFry, scale: 1 }, { ingredients: curry, scale: 1 }], stock)
    expect(together).toBeCloseTo(5 * 1.4 + 0.9 + 2.0, 5)
    // Judged alone, either meal's chicken is fully covered
    expect(buyCost([{ ingredients: curry, scale: 1 }], stock)).toBeCloseTo(2.0, 5)
  })

  it('follows the table: a part-table meal buys less, extra portions buy more, a skipped meal nothing', () => {
    const none = buildStock([])
    expect(buyCost([{ ingredients: stirFry, scale: 0.75 }], none)).toBeCloseTo(7.9 * 0.75, 5)
    expect(buyCost([{ ingredients: stirFry, scale: 1.25 }], none)).toBeCloseTo(7.9 * 1.25, 5)
    expect(buyCost([{ ingredients: stirFry, scale: 0 }], none)).toBe(0)
  })

  it('matches stock by food id as well as by name, and ignores stock counted in units', () => {
    const byId = buildStock([stockItem('Chicken (store brand)', 500, 'g', 'ai-uuid-1')])
    expect(buyCost([{ ingredients: stirFry, scale: 1 }], byId)).toBeCloseTo(0.9, 5)
    const inUnits = buildStock([stockItem('Chicken breast', 4, 'units')])
    expect(buyCost([{ ingredients: stirFry, scale: 1 }], inUnits)).toBeCloseTo(7.9, 5)
  })

  it('locked meals claim stock first: what is left is what the other meals are costed against', () => {
    // The locked curry takes all 600 g of chicken, so the stir-fry has to buy its own
    const stock = buildStock([stockItem('chicken breast', 600), stockItem('white rice', 300)])
    const left = stockAfter([{ ingredients: curry, scale: 1 }], stock)
    expect(buyCost([{ ingredients: stirFry, scale: 1 }], left)).toBeCloseTo(7.0, 5)
    // The original stock is not altered by the calculation
    expect(buyCost([{ ingredients: stirFry, scale: 1 }], stock)).toBeCloseTo(0, 5)
  })

  it('an ingredient with no known price adds nothing', () => {
    expect(buyCost([{ ingredients: [ing('Saffron', 2, null)], scale: 1 }], buildStock([]))).toBe(0)
  })
})
