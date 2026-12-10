import { describe, it, expect } from 'vitest'
import { buildStock, buyCost, fallbackCostPer100g, guessedBuyCost, isFreeIngredient, shortOf, stockAfter, typicalCostPer100g, type PricedIngredient, type StockItem } from '../supabase/functions/_shared/planBudget'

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

describe('a price for food with no known price', () => {
  it('is the lower quartile of the reference prices, to the cent', () => {
    expect(typicalCostPer100g([2.0, 0.4, 1.2, 0.8, 1.6])).toBe(0.8)
    expect(typicalCostPer100g([0.44, 0.5])).toBe(0.46)
    expect(typicalCostPer100g([])).toBe(0)
    expect(typicalCostPer100g([0, NaN, -1])).toBe(0)
  })

  it('leaves water and ice free and nothing else', () => {
    for (const name of ['water', 'Water', ' cold water ', 'boiling water', 'ice', 'ice cubes']) expect(isFreeIngredient(name)).toBe(true)
    for (const name of ['coconut water', 'watermelon', 'rice', 'water chestnuts', null]) expect(isFreeIngredient(name)).toBe(false)
    expect(fallbackCostPer100g('water', 0.44)).toBe(0)
    expect(fallbackCostPer100g('vegetable broth', 0.44)).toBe(0.44)
  })

  it('reports how much of a cost rests on guessed prices, after stock is used', () => {
    const meal = {
      scale: 1,
      ingredients: [
        ing('Chicken breast', 500, 1.4),
        { ...ing('Vegetable broth', 400, 0.44), guessed: true },
        { ...ing('Tortillas', 200, 0.44), guessed: true },
      ],
    }
    expect(buyCost([meal], buildStock([]))).toBeCloseTo(7 + 1.76 + 0.88)
    expect(guessedBuyCost([meal], buildStock([]))).toBeCloseTo(2.64)
    // broth already in the house is not a guess to buy
    expect(guessedBuyCost([meal], buildStock([stockItem('vegetable broth', 400)]))).toBeCloseTo(0.88)
  })
})

describe('what the planner counts as in the house', () => {
  it('matches the same food under another wording, as the grocery list does', () => {
    const stock = buildStock([stockItem('3.25% Homogenized Milk', 2, 'L'), stockItem('Chicken Breasts', 500)])
    const meal = [ing('whole milk', 250, 0.2), ing('chicken breast', 500, 1.4)]
    expect(buyCost([{ ingredients: meal, scale: 1 }], stock)).toBeCloseTo(0, 5)
  })

  it('weighs stock kept by count by the size of one', () => {
    const stock = buildStock([{ ...stockItem('Lean Ground Beef', 2, 'units'), unit_size: 454 }])
    expect(shortOf([{ ingredients: [ing('ground beef', 1000, 1)], scale: 1 }], stock)).toEqual([{ name: 'ground beef', grams: 92 }])
  })

  it('takes a jar with no size to cover what a recipe needs, but not meat', () => {
    const stock = buildStock([stockItem('Ground Cumin', 1, 'units'), stockItem('Italian Sausage', 5, 'units')])
    const meal = [ing('cumin', 5, 5), ing('italian sausage', 400, 1.2)]
    expect(shortOf([{ ingredients: meal, scale: 1 }], stock)).toEqual([{ name: 'italian sausage', grams: 400 }])
  })

  it('counts a switched-on basic as in the house whatever the stock says, and a switched-off one by the stock', () => {
    const meal = [ing('kosher salt', 6, 0.3), ing('olive oil', 30, 1.5)]
    const basics = [{ name: 'Salt', on_hand: true }, { name: 'Olive oil', on_hand: false }]
    expect(shortOf([{ ingredients: meal, scale: 1 }], buildStock([], basics))).toEqual([{ name: 'olive oil', grams: 30 }])
    expect(buyCost([{ ingredients: meal, scale: 1 }], buildStock([], basics))).toBeCloseTo(0.45, 5)
  })

  it('lists nothing short when everything is in the house, and never water', () => {
    const stock = buildStock([stockItem('White rice', 1, 'kg')])
    expect(shortOf([{ ingredients: [ing('white rice', 300, 0.3), ing('water', 450, null)], scale: 1 }], stock)).toEqual([])
  })
})
