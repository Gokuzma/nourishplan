import { describe, it, expect } from 'vitest'
import { ruleFor } from '../supabase/functions/_shared/foodSwaps'
import { basicsUsedBy, buildStock, swapsOf, buyCost, fallbackCostPer100g, guessedBuyCost, isFreeIngredient, shortOf, stockAfter, typicalCostPer100g, type PricedIngredient, type StockItem } from '../supabase/functions/_shared/planBudget'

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

describe('house swaps', () => {
  it('finds the same food under a brand name without calling it a swap', () => {
    const stock = buildStock([stockItem('ReaLemon Lemon Juice', 500)])
    const meals = [{ ingredients: [ing('lemon juice', 30, 1)], scale: 1, recipe_id: 'r1' }]
    expect(shortOf(meals, stock)).toEqual([])
    expect(swapsOf(meals, stock).swaps).toEqual([])
  })

  it('takes Ground Ginger for fresh ginger (the household\'s stand-in) but not Gram Flour for flour', () => {
    const stock = buildStock([stockItem('Ground Ginger', 50), stockItem('Gram Flour', 900)])
    const meals = [{ ingredients: [ing('fresh ginger', 10, 1), ing('all purpose flour', 200, 0.3)], scale: 1 }]
    expect(shortOf(meals, stock).map(s => s.name)).toEqual(['all purpose flour'])
  })

  it('uses black beans for kidney beans and records the swap on the recipe', () => {
    const stock = buildStock([stockItem('Black Beans', 800)])
    const meals = [{ ingredients: [ing('kidney beans', 400, 0.4)], scale: 1, recipe_id: 'chili' }]
    expect(shortOf(meals, stock)).toEqual([])
    expect(swapsOf(meals, stock).swaps).toEqual([{ from: 'kidney beans', to: 'Black Beans', recipeIds: ['chili'] }])
  })

  it('uses the real food first and a stand-in only for what is still short', () => {
    const stock = buildStock([stockItem('Kidney Beans', 400), stockItem('Black Beans', 800)])
    const meals = [{ ingredients: [ing('kidney beans', 400, 0.4)], scale: 1, recipe_id: 'chili' }]
    expect(swapsOf(meals, stock).swaps).toEqual([])
  })

  it('only suggests a bigger swap, and leaves the food short', () => {
    const stock = buildStock([stockItem('Chicken Thighs', 1000)])
    const meals = [{ ingredients: [ing('chicken breast', 500, 1.4)], scale: 1, recipe_id: 'r1' }]
    const result = swapsOf(meals, stock)
    expect(result.swaps).toEqual([])
    expect(result.suggested).toEqual([{ from: 'chicken breast', to: ['Chicken Thighs'], recipeIds: ['r1'] }])
    expect(shortOf(meals, stock).map(s => s.name)).toEqual(['chicken breast'])
  })

  it('lists the basics the meals use', () => {
    const stock = buildStock([], [{ name: 'Ground Cumin', on_hand: true }, { name: 'Table Salt', on_hand: true }])
    const meals = [{ ingredients: [ing('ground cumin', 3, 1), ing('chicken breast', 500, 1.4)], scale: 1, recipe_id: 'r1' }]
    expect(basicsUsedBy(meals, stock)).toEqual([{ name: 'Ground Cumin', recipeIds: ['r1'] }])
  })
})

describe('ruleFor', () => {
  const rules = [{ from_name: 'sour cream', to_name: 'Greek yogurt' }]
  it('finds the rule for the food and its kinds', () => {
    for (const name of ['sour cream', 'Sour Cream', 'light sour cream', 'sour cream, for serving', 'sour cream (14%)']) {
      expect(ruleFor(rules, name)?.to_name).toBe('Greek yogurt')
    }
  })
  it('leaves other foods alone', () => {
    for (const name of ['cream', 'sour cream and onion chips', 'Greek yogurt', 'heavy cream']) {
      expect(ruleFor(rules, name)).toBeUndefined()
    }
  })
})

describe('buildStock bracketed pack words', () => {
  it('counts Frozen Bananas (peeled) as bananas', () => {
    const stock = buildStock([
      { food_name: 'Banana', quantity_remaining: 4, unit: 'units', unit_size: 118, food_id: null },
      { food_name: 'Frozen Bananas (peeled)', quantity_remaining: 10, unit: 'units', unit_size: 118, food_id: null },
    ] as never)
    expect(stock.byName.get('banana')).toBe(14 * 118)
  })
})

describe('buildStock bouillon', () => {
  it('counts bouillon cubes as the broth they make', () => {
    const stock = buildStock([
      { food_name: 'Vegetable Bouillon (cubes)', quantity_remaining: 4, unit: 'units', unit_size: 11, food_id: null },
    ] as never)
    const meal = { scale: 1, ingredients: [{ ingredient_id: null, ingredient_name: 'vegetable broth', quantity_grams: 500, cost_per_100g: 0.5 }] }
    expect(shortOf([meal], stock)).toEqual([])
  })

  it('counts a jar of chicken base as the broth it makes', () => {
    const stock = buildStock([
      { food_name: 'Organic Roasted Chicken Base, Reduced Sodium', quantity_remaining: 0.5, unit: 'units', unit_size: 597, food_id: null },
    ] as never)
    const meal = { scale: 1, ingredients: [{ ingredient_id: null, ingredient_name: 'chicken broth', quantity_grams: 2000, cost_per_100g: 0.5 }] }
    expect(shortOf([meal], stock)).toEqual([])
  })
})

describe('sugar free syrup', () => {
  it('does for maple syrup, and maple syrup not for it', () => {
    const meal = (ingredient_name: string) => ({ scale: 1, ingredients: [{ ingredient_id: null, ingredient_name, quantity_grams: 40, cost_per_100g: 1 }] })
    const stock = (food_name: string) => buildStock([{ food_name, quantity_remaining: 0.55, unit: 'units', unit_size: 250, food_id: null }] as never)
    expect(shortOf([meal('maple syrup')], stock('Sugar Free Syrup'))).toEqual([])
    expect(shortOf([meal('sugar free syrup')], stock('Maple Syrup, 100% Pure, Grade A Amber'))).toHaveLength(1)
  })
})

describe('besan', () => {
  it('does for chickpea flour, and not for all-purpose', () => {
    const meal = (ingredient_name: string) => ({ scale: 1, ingredients: [{ ingredient_id: null, ingredient_name, quantity_grams: 200, cost_per_100g: 1 }] })
    const stock = () => buildStock([{ food_name: 'Besan (Gram Flour)', quantity_remaining: 1.75, unit: 'kg', unit_size: null, food_id: null }] as never)
    expect(shortOf([meal('chickpea flour')], stock())).toEqual([])
    expect(shortOf([meal('all-purpose flour')], stock())).toHaveLength(1)
  })
})

describe('house stand-ins', () => {
  const need = (name: string, grams = 10) => ({ scale: 1, ingredients: [{ ingredient_id: null, ingredient_name: name, quantity_grams: grams, cost_per_100g: 1 }] })
  it('uses garlic powder for fresh garlic, Corn Starch for cornstarch, onion powder for red onion, ground ginger for fresh, lemon juice for lime', () => {
    const stock = buildStock([
      { food_name: 'Garlic Powder', quantity_remaining: 1, unit: 'units', unit_size: null, food_id: null },
      { food_name: 'Corn Starch', quantity_remaining: 0.8, unit: 'units', unit_size: 1000, food_id: null },
      { food_name: 'Onion Powder', quantity_remaining: 1, unit: 'units', unit_size: null, food_id: null },
      { food_name: 'Ground Ginger', quantity_remaining: 1, unit: 'units', unit_size: null, food_id: null },
      { food_name: 'ReaLemon Lemon Juice', quantity_remaining: 1, unit: 'units', unit_size: 945, food_id: null },
    ] as never)
    for (const name of ['garlic cloves', 'cornstarch', 'red onion', 'fresh ginger', 'lime juice']) {
      expect(shortOf([need(name)], stock)).toEqual([])
    }
  })
  it('never counts green onions as short', () => {
    const stock = buildStock([] as never)
    expect(shortOf([need('green onions'), need('Scallions, sliced')], stock)).toEqual([])
    expect(shortOf([need('onion')], stock)).not.toEqual([])
  })
})
