import { describe, it, expect } from 'vitest'
import {
  aggregateIngredients,
  categorizeFoodName,
  ingredientSources,
  listLines,
  pricedAs,
  stockName,
  subtractInventory,
  assignCategories,
  formatDisplayQuantity,
  addRestockStaples,
  computeItemCost,
  estimateItemCost,
  estimateOwnItemCost,
  priceSource,
  slotBuyScales,
  extraBuySlots,
  sideBuySlots,
  type MealItemNode,
  type RecipeIngredientNode,
  type ResolvedSlot,
} from './groceryGeneration'
import type { InventoryItem, FoodPrice } from '../types/database'

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeInventoryItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'inv-1',
    household_id: 'hh-1',
    added_by: 'user-1',
    food_name: 'Chicken Breast',
    brand: null,
    food_id: 'food-chicken',
    quantity_remaining: 500,
    unit: 'g',
    storage_location: 'fridge',
    is_opened: false,
    is_staple: false,
    purchased_at: '2026-03-10',
    expires_at: null,
    purchase_price: null,
    removed_at: null,
    removed_reason: null,
    is_leftover: false,
    leftover_from_recipe_id: null,
    is_ready_meal: false,
    ready_meal_slots: null,
    serving_grams: null,
    servings_per_unit: null,
    serving_calories: null,
    serving_protein_g: null,
    serving_carbs_g: null,
    serving_fat_g: null,
    nutrition_source: null,
    created_at: '2026-03-10T12:00:00Z',
    updated_at: '2026-03-10T12:00:00Z',
    ...overrides,
  }
}

// Represents a "resolved slot" — the structure aggregateIngredients receives
function makeResolvedSlot(overrides: {
  meal_id?: string | null
  meal_items?: MealItemNode[]
  scale?: number
} = {}): ResolvedSlot {
  return {
    meal_id: 'meal_id' in overrides ? (overrides.meal_id ?? null) : 'meal-1',
    meal_items: overrides.meal_items ?? [],
    scale: overrides.scale,
  }
}

// ─── aggregateIngredients ────────────────────────────────────────────────────

describe('aggregateIngredients', () => {
  it('merges same food_id across two recipes with summed quantity', () => {
    const slots = [
      makeResolvedSlot({
        meal_items: [{
          id: 'mi-1', item_type: 'recipe', item_id: 'recipe-A', quantity_grams: 400,
          item_name: null,
          recipe_ingredients: [
            { id: 'ri-1', ingredient_type: 'food', ingredient_id: 'banana-id', quantity_grams: 500, ingredient_name: 'Banana' },
          ],
        }],
      }),
      makeResolvedSlot({
        meal_id: 'meal-2',
        meal_items: [{
          id: 'mi-2', item_type: 'recipe', item_id: 'recipe-B', quantity_grams: 400,
          item_name: null,
          recipe_ingredients: [
            { id: 'ri-2', ingredient_type: 'food', ingredient_id: 'banana-id', quantity_grams: 300, ingredient_name: 'Banana' },
          ],
        }],
      }),
    ]
    const result = aggregateIngredients(slots, new Set())
    expect(result).toHaveLength(1)
    expect(result[0].food_id).toBe('banana-id')
    expect(result[0].food_name).toBe('Banana')
    expect(result[0].total_grams).toBe(800)
  })

  it('skips slots where meal_id is null', () => {
    const slots = [
      makeResolvedSlot({ meal_id: null, meal_items: [
        { id: 'mi-1', item_type: 'food', item_id: 'apple-id', quantity_grams: 200, item_name: 'Apple' },
      ]}),
    ]
    const result = aggregateIngredients(slots, new Set())
    expect(result).toHaveLength(0)
  })

  it('handles nested recipe ingredients (ingredient_type=recipe) recursively', () => {
    // Top-level meal_item is a recipe, and one of its recipe_ingredients is also a recipe
    const slots = [
      makeResolvedSlot({
        meal_items: [{
          id: 'mi-1', item_type: 'recipe', item_id: 'outer-recipe', quantity_grams: 400,
          item_name: null,
          recipe_ingredients: [
            {
              id: 'ri-1', ingredient_type: 'recipe', ingredient_id: 'inner-recipe',
              quantity_grams: 200, ingredient_name: 'Sauce',
              recipe_ingredients: [
                { id: 'ri-2', ingredient_type: 'food', ingredient_id: 'tomato-id', quantity_grams: 150, ingredient_name: 'Tomato' },
              ],
            },
          ],
        }],
      }),
    ]
    const result = aggregateIngredients(slots, new Set())
    expect(result).toHaveLength(1)
    expect(result[0].food_id).toBe('tomato-id')
    expect(result[0].total_grams).toBe(150)
  })

  it('excludes recipe meal_items whose item_id is in cookedRecipeIds', () => {
    const cookedRecipeIds = new Set(['recipe-cooked'])
    const slots = [
      makeResolvedSlot({
        meal_items: [
          {
            id: 'mi-1', item_type: 'recipe', item_id: 'recipe-cooked', quantity_grams: 400,
            item_name: null,
            recipe_ingredients: [
              { id: 'ri-1', ingredient_type: 'food', ingredient_id: 'beef-id', quantity_grams: 300, ingredient_name: 'Beef' },
            ],
          },
          {
            id: 'mi-2', item_type: 'recipe', item_id: 'recipe-not-cooked', quantity_grams: 400,
            item_name: null,
            recipe_ingredients: [
              { id: 'ri-2', ingredient_type: 'food', ingredient_id: 'rice-id', quantity_grams: 200, ingredient_name: 'Rice' },
            ],
          },
        ],
      }),
    ]
    const result = aggregateIngredients(slots, cookedRecipeIds)
    expect(result).toHaveLength(1)
    expect(result[0].food_id).toBe('rice-id')
  })

  it('treats food-type meal_items as direct ingredients', () => {
    const slots = [
      makeResolvedSlot({
        meal_items: [{
          id: 'mi-1', item_type: 'food', item_id: 'egg-id', quantity_grams: 120, item_name: 'Egg',
        }],
      }),
    ]
    const result = aggregateIngredients(slots, new Set())
    expect(result).toHaveLength(1)
    expect(result[0].food_id).toBe('egg-id')
    expect(result[0].food_name).toBe('Egg')
    expect(result[0].total_grams).toBe(120)
  })
})

describe('buying for who is at the table', () => {
  const chili: MealItemNode = {
    id: 'mi-chili', item_type: 'recipe', item_id: 'recipe-chili', quantity_grams: 100, item_name: null,
    recipe_ingredients: [
      { id: 'ri-beef', ingredient_type: 'food', ingredient_id: 'beef-id', quantity_grams: 500, ingredient_name: 'Ground beef' },
      { id: 'ri-can', ingredient_type: 'food', ingredient_id: 'tomato-id', quantity_grams: 796, ingredient_name: 'Canned tomatoes', display_amount: 1, display_unit: 'can (796 ml)' },
    ],
  }

  it('aggregateIngredients scales a slot by its share: grams and counted amounts alike', () => {
    const result = aggregateIngredients([makeResolvedSlot({ meal_items: [chili], scale: 1.25 })], new Set())
    expect(result.find(r => r.food_id === 'beef-id')!.total_grams).toBe(625)
    expect(result.find(r => r.food_id === 'tomato-id')!.shop_amount).toBe(1.25)
  })

  it('aggregateIngredients buys nothing for a slot scaled to 0, and as written when no scale is given', () => {
    expect(aggregateIngredients([makeResolvedSlot({ meal_items: [chili], scale: 0 })], new Set())).toEqual([])
    const asWritten = aggregateIngredients([makeResolvedSlot({ meal_items: [chili] })], new Set())
    expect(asWritten.find(r => r.food_id === 'beef-id')!.total_grams).toBe(500)
  })

  it('slotBuyScales: buys the servings to cook over the servings the recipe makes', () => {
    expect(slotBuyScales([
      { meal_id: 'm-serves-4', fill_source: null, extra_portions: 0, servings: 4, recipeServings: 4 },
      { meal_id: 'm-serves-2', fill_source: null, extra_portions: 0, servings: 4, recipeServings: 2 },
      { meal_id: 'm-serves-6', fill_source: null, extra_portions: 0, servings: 4.5, recipeServings: 6 },
      { meal_id: 'm-nobody', fill_source: null, extra_portions: 0, servings: 0, recipeServings: 4 },
    ], 4)).toEqual([1, 2, 0.75, 0])
  })

  it('slotBuyScales: a meal that is not a recipe feeds the whole household as written', () => {
    expect(slotBuyScales([
      { meal_id: 'm-foods', fill_source: null, extra_portions: 0, servings: 3, recipeServings: null },
    ], 4)).toEqual([0.75])
  })

  it('slotBuyScales: leftovers are bought once, at the meal cooked with extra portions', () => {
    // Tue dinner for 4 feeds Wed dinner for 4: the servings include the extra portions, bought at the cook
    expect(slotBuyScales([
      { meal_id: 'm-chili', fill_source: null, extra_portions: 4, servings: 8, recipeServings: 4 },
      { meal_id: 'm-chili', fill_source: 'leftover', extra_portions: 0, servings: 4, recipeServings: 4 },
    ], 4)).toEqual([2, 0])
  })

  it('slotBuyScales: leftovers whose source lost its extra portions are bought for their own eaters', () => {
    expect(slotBuyScales([
      { meal_id: 'm-other', fill_source: null, extra_portions: 0, servings: 4, recipeServings: 4 },
      { meal_id: 'm-chili', fill_source: 'leftover', extra_portions: 0, servings: 3, recipeServings: 4 },
    ], 4)).toEqual([1, 0.75])
  })

  it('slotBuyScales: an unknown household size leaves every recipe as written', () => {
    expect(slotBuyScales([{ meal_id: 'm', fill_source: 'leftover', extra_portions: 2, servings: 0, recipeServings: 4 }], 0)).toEqual([1])
  })

  it('buys the servings for the freezer, and still buys leftovers of the same meal for their eaters', () => {
    // 4 at the table plus 4 for the freezer; the freezer servings are not this week's leftovers
    expect(slotBuyScales([
      { meal_id: 'm-chili', fill_source: null, extra_portions: 0, servings: 8, recipeServings: 4 },
      { meal_id: 'm-chili', fill_source: 'leftover', extra_portions: 0, servings: 3, recipeServings: 4 },
    ], 4)).toEqual([2, 0.75])
  })

})

describe('"Also making" entries on the grocery list', () => {
  const ingredientsByRecipeId = new Map<string, RecipeIngredientNode[]>([
    ['recipe-sauce', [
      { id: 'ri-tomato', ingredient_type: 'food', ingredient_id: 'tomato-id', quantity_grams: 796, ingredient_name: 'Canned tomatoes', display_amount: 1, display_unit: 'can (796 ml)' },
      { id: 'ri-onion', ingredient_type: 'food', ingredient_id: 'onion-id', quantity_grams: 150, ingredient_name: 'Onion' },
    ]],
    ['recipe-chili', [
      { id: 'ri-chili-onion', ingredient_type: 'food', ingredient_id: 'onion-id', quantity_grams: 100, ingredient_name: 'Onion' },
    ]],
  ])

  it('extraBuySlots: the recipe as written times the batches, fractions included', () => {
    const slots = extraBuySlots([{ id: 'extra-1', recipe_id: 'recipe-sauce', batches: 1.5 }], ingredientsByRecipeId)
    const result = aggregateIngredients(slots, new Set())
    expect(result.find(r => r.food_id === 'tomato-id')!.total_grams).toBe(1194)
    expect(result.find(r => r.food_id === 'tomato-id')!.shop_amount).toBe(1.5)
    expect(result.find(r => r.food_id === 'onion-id')!.total_grams).toBe(225)
  })

  it('extraBuySlots: adds to what the meals need and takes the same inventory check', () => {
    const chiliMeal = makeResolvedSlot({
      meal_items: [{ id: 'mi-chili', item_type: 'recipe', item_id: 'recipe-chili', quantity_grams: 100, recipe_ingredients: ingredientsByRecipeId.get('recipe-chili') }],
    })
    const slots = [chiliMeal, ...extraBuySlots([{ id: 'extra-1', recipe_id: 'recipe-sauce', batches: 0.5 }], ingredientsByRecipeId)]
    const aggregated = aggregateIngredients(slots, new Set())
    expect(aggregated.find(r => r.food_id === 'onion-id')!.total_grams).toBe(175)
    const { needToBuy } = subtractInventory(aggregated, [makeInventoryItem({ food_id: 'onion-id', food_name: 'Onion', quantity_remaining: 100 })])
    expect(needToBuy.find(r => r.food_id === 'onion-id')!.quantity_grams).toBe(75)
  })

  it('extraBuySlots: a recipe with no ingredients loaded buys nothing', () => {
    const slots = extraBuySlots([{ id: 'extra-1', recipe_id: 'recipe-unknown', batches: 2 }], ingredientsByRecipeId)
    expect(aggregateIngredients(slots, new Set())).toEqual([])
  })

  it('extraBuySlots: an entry not yet made is still bought when its recipe was cooked as a meal that week', () => {
    const slots = extraBuySlots([{ id: 'extra-1', recipe_id: 'recipe-sauce', batches: 1 }], ingredientsByRecipeId)
    const result = aggregateIngredients(slots, new Set(['recipe-sauce']))
    expect(result.find(r => r.food_id === 'tomato-id')!.total_grams).toBe(796)
  })
})

describe('recipes added to go with a meal on the grocery list', () => {
  const ingredientsByRecipeId = new Map<string, RecipeIngredientNode[]>([
    ['recipe-rice', [
      { id: 'ri-rice', ingredient_type: 'food', ingredient_id: 'rice-id', quantity_grams: 400, ingredient_name: 'Rice' },
      { id: 'ri-beans', ingredient_type: 'food', ingredient_id: 'beans-id', quantity_grams: 540, ingredient_name: 'Black beans', display_amount: 1, display_unit: 'can (540 ml)' },
    ]],
  ])

  it('sideBuySlots: one serving for each person eating the meal, over the servings the recipe makes', () => {
    const slots = sideBuySlots([{ id: 'side-1', recipe_id: 'recipe-rice', eaters: 3, recipeServings: 4 }], ingredientsByRecipeId)
    expect(slots[0].scale).toBe(0.75)
    const result = aggregateIngredients(slots, new Set())
    expect(result.find(r => r.food_id === 'rice-id')!.total_grams).toBe(300)
    expect(result.find(r => r.food_id === 'beans-id')!.shop_amount).toBe(0.75)
  })

  it('sideBuySlots: more people than the recipe serves buys more than the recipe', () => {
    const slots = sideBuySlots([{ id: 'side-1', recipe_id: 'recipe-rice', eaters: 6, recipeServings: 4 }], ingredientsByRecipeId)
    expect(aggregateIngredients(slots, new Set()).find(r => r.food_id === 'rice-id')!.total_grams).toBe(600)
  })

  it('sideBuySlots: nobody eating the meal, or no meal in the slot, buys nothing', () => {
    const slots = sideBuySlots([{ id: 'side-1', recipe_id: 'recipe-rice', eaters: 0, recipeServings: 4 }], ingredientsByRecipeId)
    expect(aggregateIngredients(slots, new Set())).toEqual([])
  })

  it('sideBuySlots: a recipe with no servings set is bought once, as written', () => {
    const slots = sideBuySlots([
      { id: 'side-1', recipe_id: 'recipe-rice', eaters: 3, recipeServings: null },
      { id: 'side-2', recipe_id: 'recipe-rice', eaters: 0, recipeServings: 0 },
    ], ingredientsByRecipeId)
    expect(slots.map(slot => slot.scale)).toEqual([1, 0])
    expect(aggregateIngredients(slots, new Set()).find(r => r.food_id === 'rice-id')!.total_grams).toBe(400)
  })

  it('sideBuySlots: adds to what the meals need, takes the same inventory check, and is not dropped when the recipe was cooked as a meal', () => {
    const riceMeal: ResolvedSlot = {
      meal_id: 'meal-1',
      meal_items: [{ id: 'mi-rice', item_type: 'recipe', item_id: 'recipe-other', quantity_grams: 100, recipe_ingredients: [
        { id: 'ri-other-rice', ingredient_type: 'food', ingredient_id: 'rice-id', quantity_grams: 200, ingredient_name: 'Rice' },
      ] }],
    }
    const slots = [riceMeal, ...sideBuySlots([{ id: 'side-1', recipe_id: 'recipe-rice', eaters: 2, recipeServings: 4 }], ingredientsByRecipeId)]
    const aggregated = aggregateIngredients(slots, new Set(['recipe-rice']))
    expect(aggregated.find(r => r.food_id === 'rice-id')!.total_grams).toBe(400)
    const { needToBuy } = subtractInventory(aggregated, [makeInventoryItem({ food_id: 'rice-id', food_name: 'Rice', quantity_remaining: 150 })])
    expect(needToBuy.find(r => r.food_id === 'rice-id')!.quantity_grams).toBe(250)
  })
})

// ─── subtractInventory ───────────────────────────────────────────────────────

describe('subtractInventory', () => {
  // Recipes brought in from a food diary word their foods kind-last; the house words them kind-first
  const need = (food_name: string) => ({ food_id: null, food_name, total_grams: 20 })
  const have = (food_name: string) => makeInventoryItem({ food_id: null, food_name, quantity_remaining: 1, unit: 'units' })

  it.each([
    ['Oil - Sesame', '100% Pure Sesame Oil'],
    ['White Miso Paste', 'HIKARI MISO Organic Miso Paste, White'],
    ['Organic High Heat Canola Oil', 'Canola Oil'],
    ['Tortillas', '100% Whole Wheat Large Tortillas'],
    ['pancake mix', 'Buttermilk Protein Pancake Mix'],
    ['Trail Mix, Dark Chocolatey Cranberry', 'Trail Mix, Dark Chocolatey Cranberry (peanuts, almonds)'],
  ])('counts "%s" as the house\'s %s', (asked, inHouse) => {
    const { needToBuy, alreadyHave } = subtractInventory([need(asked)], [have(inHouse)])
    expect(needToBuy).toHaveLength(0)
    expect(alreadyHave).toHaveLength(1)
  })

  it.each([
    ['Oil - Sesame', 'Extra Virgin Olive Oil'],
    ['Oil - Sesame', 'Toasted Sesame Seeds'],
    ['Tortillas', 'Tortilla Chips'],
    ['White Miso Paste', 'Instant Miso Soup, Green Onion'],
    ['ginger', 'Ground Ginger'],
  ])('does not count "%s" as the house\'s %s', (asked, inHouse) => {
    const { needToBuy } = subtractInventory([need(asked)], [have(inHouse)])
    expect(needToBuy).toHaveLength(1)
  })

  it('goes on to the same food under a brand name when the one matched by name is not enough', () => {
    const inventory = [
      makeInventoryItem({ food_id: null, food_name: 'Eggs, Medium', quantity_remaining: 100, unit: 'g' }),
      makeInventoryItem({ food_id: null, food_name: 'Gray Ridge Egg Farms Large Eggs', quantity_remaining: 3000, unit: 'g' }),
    ]
    const { needToBuy, alreadyHave } = subtractInventory([{ food_id: null, food_name: 'Eggs', total_grams: 750 }], inventory)
    expect(needToBuy).toHaveLength(0)
    expect(alreadyHave[0].covered_grams).toBe(750)
  })

  it.each(['Rolled oats', 'old-fashioned oats', 'Large flake oats'])('takes "%s" from the bag of large flake oats', asked => {
    const oats = makeInventoryItem({ food_id: null, food_name: 'Large Flake 100% Whole Grain Oats Club Size', quantity_remaining: 2090, unit: 'g' })
    const { needToBuy } = subtractInventory([{ food_id: null, food_name: asked, total_grams: 200 }], [oats])
    expect(needToBuy).toHaveLength(0)
  })

  it.each([
    ['Rolled oats', 'Instant Oatmeal, Regular'],
    ['Rolled oats', 'Quick Oats'],
    ['Rolled oats', 'Oat Milk'],
    ['Steel cut oats', 'Large Flake 100% Whole Grain Oats Club Size'],
  ])('does not count "%s" as the house\'s %s', (asked, inHouse) => {
    const { needToBuy } = subtractInventory([need(asked)], [have(inHouse)])
    expect(needToBuy).toHaveLength(1)
  })

  describe('bouillon as broth', () => {
    // As the house keeps them: 6 sachets of 4.5 g (a cup of broth each) and 4 cubes of 11 g (two cups each)
    const sachets = () => makeInventoryItem({ food_id: null, food_name: 'Beef Bouillon, 25% Less Salt (OXO sachets)', quantity_remaining: 6, unit: 'units', unit_size: 4.5 })
    const cubes = () => makeInventoryItem({ food_id: null, food_name: 'Vegetable Bouillon (cubes)', quantity_remaining: 4, unit: 'units', unit_size: 11 })

    it('counts bouillon as the broth it makes with water: a sachet a cup, a cube two', () => {
      const asked = [
        { food_id: null, food_name: 'beef broth', total_grams: 1500 },
        { food_id: null, food_name: 'Seasoned Vegetable Broth', total_grams: 2000 },
      ]
      const { needToBuy, alreadyHave } = subtractInventory(asked, [sachets(), cubes()])
      expect(needToBuy).toHaveLength(0)
      expect(alreadyHave.map(item => item.covered_grams)).toEqual([1500, 2000])
    })

    it('leaves nothing for the next recipe once the cubes are used', () => {
      const asked = [
        { food_id: null, food_name: 'Seasoned Vegetable Broth', total_grams: 2000 },
        { food_id: null, food_name: 'vegetable stock', total_grams: 500 },
      ]
      const { needToBuy } = subtractInventory(asked, [cubes()])
      expect(needToBuy).toEqual([expect.objectContaining({ food_name: 'vegetable stock', quantity_grams: 500 })])
    })

    it('uses the broth in the house first, and bouillon for the rest', () => {
      const carton = makeInventoryItem({ food_id: null, food_name: 'Beef Broth', quantity_remaining: 400, unit: 'g' })
      const asked = [
        { food_id: null, food_name: 'beef broth', total_grams: 900 },
        { food_id: null, food_name: 'Beef stock', total_grams: 1500 },
      ]
      const { needToBuy } = subtractInventory(asked, [carton, sachets()])
      // 400 g from the carton and two sachets for the rest; the four left make a litre of the next 1.5
      expect(needToBuy).toEqual([expect.objectContaining({ food_name: 'Beef stock', quantity_grams: 500 })])
    })

    it('takes loose bouillon powder as 50 times its weight', () => {
      const powder = makeInventoryItem({ food_id: null, food_name: 'Chicken Bouillon Powder', quantity_remaining: 20, unit: 'g' })
      const { needToBuy } = subtractInventory([{ food_id: null, food_name: 'chicken broth', total_grams: 1500 }], [powder])
      expect(needToBuy).toEqual([expect.objectContaining({ quantity_grams: 500 })])
    })

    it('does not make chicken broth from beef bouillon, or bouillon from bouillon', () => {
      const { needToBuy } = subtractInventory([need('chicken broth'), need('beef stock cubes')], [sachets()])
      expect(needToBuy).toHaveLength(2)
    })
  })

  it.each(['Black Pepper, ground', 'Spices, pepper, black', 'black pepper'])('takes "%s" from the spice rack\'s Ground Black Pepper', asked => {
    const { needToBuy } = subtractInventory([need(asked)], [], undefined, [{ name: 'Ground Black Pepper', on_hand: true }])
    expect(needToBuy).toHaveLength(0)
  })

  it('takes "Spices, ginger, ground" from the spice rack\'s Ground Ginger, and fresh ginger from nowhere', () => {
    const basics = [{ name: 'Ground Ginger', on_hand: true }]
    expect(subtractInventory([need('Spices, ginger, ground')], [], undefined, basics).needToBuy).toHaveLength(0)
    expect(subtractInventory([need('fresh ginger')], [], undefined, basics).needToBuy).toHaveLength(1)
    expect(subtractInventory([need('ground beef')], [], undefined, [{ name: 'Beef Shawarma Seasoning', on_hand: true }]).needToBuy).toHaveLength(1)
  })

  it('sends item to alreadyHave when inventory fully covers need', () => {
    const ingredients = [{ food_id: 'banana-id', food_name: 'Banana', total_grams: 200 }]
    const inventory = [makeInventoryItem({ food_id: 'banana-id', quantity_remaining: 300, unit: 'g' })]

    const { needToBuy, alreadyHave } = subtractInventory(ingredients, inventory)

    expect(needToBuy).toHaveLength(0)
    expect(alreadyHave).toHaveLength(1)
    expect(alreadyHave[0].food_id).toBe('banana-id')
  })

  it('sends item to needToBuy when no inventory available', () => {
    const ingredients = [{ food_id: 'mango-id', food_name: 'Mango', total_grams: 500 }]
    const inventory: InventoryItem[] = []

    const { needToBuy, alreadyHave } = subtractInventory(ingredients, inventory)

    expect(needToBuy).toHaveLength(1)
    expect(needToBuy[0].quantity_grams).toBe(500)
    expect(alreadyHave).toHaveLength(0)
  })

  it('takes any bread in the house for a recipe that just says "bread"', () => {
    const ingredients = [{ food_id: 'bread-id', food_name: 'bread', total_grams: 300 }]
    const inventory = [
      makeInventoryItem({ food_id: 'flour-id', food_name: 'Best For Bread Homestyle White Flour', quantity_remaining: 4700, unit: 'g' }),
      makeInventoryItem({ food_id: 'italian-id', food_name: 'Italian Bread, Multi-grain Sliced', quantity_remaining: 200, unit: 'g' }),
      makeInventoryItem({ food_id: 'sourdough-id', food_name: 'Sliced Sourdough Bistro Bread', quantity_remaining: 50, unit: 'g' }),
    ]

    const { needToBuy, alreadyHave } = subtractInventory(ingredients, inventory)

    // The two breads give 250 g; the flour is not bread
    expect(alreadyHave.reduce((sum, item) => sum + item.quantity_grams, 0)).toBe(250)
    expect(needToBuy.reduce((sum, item) => sum + item.quantity_grams, 0)).toBe(50)
  })

  it('does not take a kind of bread for a recipe that names another', () => {
    const ingredients = [{ food_id: 'ww-id', food_name: 'whole wheat bread', total_grams: 100 }]
    const inventory = [makeInventoryItem({ food_id: 'sourdough-id', food_name: 'Sliced Sourdough Bistro Bread', quantity_remaining: 500, unit: 'g' })]

    expect(subtractInventory(ingredients, inventory).needToBuy).toHaveLength(1)
  })

  it('uses stock once: two recipes naming the same food cannot both be covered by it', () => {
    // AI recipes mint their own id for the same ingredient, so each arrives as a separate line
    const ingredients = [
      { food_id: 'ai-uuid-stirfry', food_name: 'Chicken breast', total_grams: 500 },
      { food_id: 'ai-uuid-curry', food_name: 'chicken breast', total_grams: 600 },
    ]
    const inventory = [makeInventoryItem({ food_id: 'usda-chicken', food_name: 'Chicken Breast', quantity_remaining: 600, unit: 'g' })]

    const { needToBuy, alreadyHave } = subtractInventory(ingredients, inventory)

    // 1,100 g needed, 600 g in the house: 500 g must be bought
    expect(needToBuy.reduce((sum, item) => sum + item.quantity_grams, 0)).toBe(500)
    expect(alreadyHave.reduce((sum, item) => sum + item.quantity_grams, 0)).toBe(600)
  })

  it('uses stock once across an id match and a name match of the same item', () => {
    const ingredients = [
      { food_id: 'rice-id', food_name: 'Rice', total_grams: 300 },
      { food_id: 'ai-uuid-rice', food_name: 'rice', total_grams: 300 },
    ]
    const inventory = [makeInventoryItem({ food_id: 'rice-id', food_name: 'Rice', quantity_remaining: 400, unit: 'g' })]

    const { needToBuy } = subtractInventory(ingredients, inventory)

    expect(needToBuy.reduce((sum, item) => sum + item.quantity_grams, 0)).toBe(200)
  })

  it('handles partial coverage: remainder goes to needToBuy, covered portion to alreadyHave', () => {
    const ingredients = [{ food_id: 'rice-id', food_name: 'Rice', total_grams: 500 }]
    const inventory = [makeInventoryItem({ food_id: 'rice-id', quantity_remaining: 200, unit: 'g' })]

    const { needToBuy, alreadyHave } = subtractInventory(ingredients, inventory)

    expect(needToBuy).toHaveLength(1)
    expect(needToBuy[0].quantity_grams).toBe(300)
    expect(alreadyHave).toHaveLength(1)
    expect(alreadyHave[0].covered_grams).toBe(200)
  })

  it('falls back to case-insensitive name matching when food_id finds nothing (AI recipes)', () => {
    // AI-generated recipe ingredients carry random UUIDs that never match
    // inventory food_ids — availability must fall back to the name.
    const ingredients = [{ food_id: 'random-uuid-xyz', food_name: 'Olive oil', total_grams: 60 }]
    const inventory = [makeInventoryItem({ food_id: null, food_name: 'olive oil', quantity_remaining: 750, unit: 'g' })]

    const { needToBuy, alreadyHave } = subtractInventory(ingredients, inventory)

    expect(needToBuy).toHaveLength(0)
    expect(alreadyHave).toHaveLength(1)
  })

  it('name fallback also applies when the ingredient has no food_id at all', () => {
    const ingredients = [{ food_id: null, food_name: 'Rolled Oats', total_grams: 100 }]
    const inventory = [makeInventoryItem({ food_id: null, food_name: 'rolled oats', quantity_remaining: 900, unit: 'g' })]

    const { needToBuy, alreadyHave } = subtractInventory(ingredients, inventory)

    expect(needToBuy).toHaveLength(0)
    expect(alreadyHave).toHaveLength(1)
  })
})

// ─── assignCategories ────────────────────────────────────────────────────────

describe('assignCategories', () => {
  it('assigns category from keyword matching', () => {
    const items = [{ food_id: 'apple-id', food_name: 'apple', quantity_grams: 200 }]
    const result = assignCategories(items, [])
    expect(result[0].category).toBe('Produce')
    expect(result[0].category_source).toBe('auto')
  })

  it('falls back to Other when no keyword matches', () => {
    const items = [{ food_id: 'xyz-id', food_name: 'zzz unknown ingredient xyz', quantity_grams: 100 }]
    const result = assignCategories(items, [])
    expect(result[0].category).toBe('Other')
    expect(result[0].category_source).toBe('auto')
  })

  it('applies user override from previousItems when category_source is user', () => {
    const items = [{ food_id: 'apple-id', food_name: 'Apple', quantity_grams: 200 }]
    const previousItems = [{
      food_id: 'apple-id', food_name: 'Apple', category: 'Snacks', category_source: 'user',
    }]
    const result = assignCategories(items, previousItems)
    expect(result[0].category).toBe('Snacks')
    expect(result[0].category_source).toBe('user')
  })

  it('does not apply previousItems override when category_source is auto', () => {
    const items = [{ food_id: 'apple-id', food_name: 'Apple', quantity_grams: 200 }]
    const previousItems = [{
      food_id: 'apple-id', food_name: 'Apple', category: 'Other', category_source: 'auto',
    }]
    const result = assignCategories(items, previousItems)
    // Should still use keyword matching, not the auto previous
    expect(result[0].category).toBe('Produce')
    expect(result[0].category_source).toBe('auto')
  })
})

// ─── formatDisplayQuantity ───────────────────────────────────────────────────

describe('formatDisplayQuantity', () => {
  it('converts 1500g to 1.5 kg', () => {
    const result = formatDisplayQuantity(1500, false)
    expect(result.display_quantity).toBe(1.5)
    expect(result.display_unit).toBe('kg')
  })

  it('converts 1500ml to 1.5 L for liquid', () => {
    const result = formatDisplayQuantity(1500, true)
    expect(result.display_quantity).toBe(1.5)
    expect(result.display_unit).toBe('L')
  })

  it('leaves quantities under 1000 in original unit (g)', () => {
    const result = formatDisplayQuantity(750, false)
    expect(result.display_quantity).toBe(750)
    expect(result.display_unit).toBe('g')
  })

  it('rounds a scaled quantity up to whole grams', () => {
    expect(formatDisplayQuantity(312.5, false).display_quantity).toBe(313)
    expect(formatDisplayQuantity(8.75, false).display_quantity).toBe(9)
  })

  it('leaves liquid quantities under 1000 in ml', () => {
    const result = formatDisplayQuantity(500, true)
    expect(result.display_quantity).toBe(500)
    expect(result.display_unit).toBe('ml')
  })

  it('rounds to 1 decimal place when converting', () => {
    const result = formatDisplayQuantity(1234, false)
    expect(result.display_quantity).toBe(1.2)
    expect(result.display_unit).toBe('kg')
  })
})

// ─── addRestockStaples ───────────────────────────────────────────────────────

describe('addRestockStaples', () => {
  it('includes low-stock staples not already in existingFoodIds', () => {
    const existingFoodIds = new Set<string>()
    const inventory = [
      makeInventoryItem({ food_id: 'salt-id', food_name: 'Salt', is_staple: true, quantity_remaining: 50, unit: 'g' }),
    ]
    const result = addRestockStaples(existingFoodIds, inventory)
    expect(result).toHaveLength(1)
    expect(result[0].food_name).toBe('Salt')
  })

  it('excludes low-stock staples already in existingFoodIds', () => {
    const existingFoodIds = new Set(['salt-id'])
    const inventory = [
      makeInventoryItem({ food_id: 'salt-id', food_name: 'Salt', is_staple: true, quantity_remaining: 50, unit: 'g' }),
    ]
    const result = addRestockStaples(existingFoodIds, inventory)
    expect(result).toHaveLength(0)
  })

  it('does not include staples that are above threshold', () => {
    const existingFoodIds = new Set<string>()
    const inventory = [
      makeInventoryItem({ food_id: 'flour-id', food_name: 'Flour', is_staple: true, quantity_remaining: 500, unit: 'g' }),
    ]
    const result = addRestockStaples(existingFoodIds, inventory)
    expect(result).toHaveLength(0)
  })
})

// ─── computeItemCost ─────────────────────────────────────────────────────────

describe('computeItemCost', () => {
  const prices: FoodPrice[] = [
    {
      id: 'price-1',
      household_id: 'hh-1',
      food_id: 'banana-id',
      food_name: 'Banana',
      store: 'Grocery Store',
      cost_per_100g: 0.50,
      cost_per_unit: null,
      grams_per_unit: null,
      created_by: 'user-1',
      created_at: '2026-03-01T00:00:00Z',
      updated_at: '2026-03-01T00:00:00Z',
    },
  ]

  it('returns (quantity_grams / 100) * cost_per_100g when price found', () => {
    const cost = computeItemCost(400, 'banana-id', prices)
    expect(cost).toBe(2.0) // (400/100) * 0.50
  })

  it('returns null when no matching price found', () => {
    const cost = computeItemCost(400, 'unknown-id', prices)
    expect(cost).toBeNull()
  })

  it('returns null when food_id is null', () => {
    const cost = computeItemCost(400, null, prices)
    expect(cost).toBeNull()
  })

  it('falls back to case-insensitive name match when food_id is unknown (AI recipes mint new ids)', () => {
    const cost = computeItemCost(400, 'freshly-minted-uuid', prices, 'banana')
    expect(cost).toBe(2.0)
  })

  it('prices items with null food_id by name', () => {
    const cost = computeItemCost(200, null, prices, 'Banana')
    expect(cost).toBe(1.0)
  })

  it('prefers the food_id match over a name match', () => {
    const twoPrices: FoodPrice[] = [
      ...prices,
      { ...prices[0], id: 'price-2', food_id: 'banana-organic-id', food_name: 'Banana', cost_per_100g: 0.80 },
    ]
    const cost = computeItemCost(100, 'banana-organic-id', twoPrices, 'Banana')
    expect(cost).toBe(0.80)
  })

  it('returns null when neither id nor name matches', () => {
    const cost = computeItemCost(400, 'unknown-id', prices, 'Dragonfruit')
    expect(cost).toBeNull()
  })
})

// ─── estimateOwnItemCost ─────────────────────────────────────────────────────

describe('estimateOwnItemCost', () => {
  const prices: FoodPrice[] = [
    {
      id: 'price-eggs', household_id: 'hh-1', food_id: 'eggs-id', food_name: 'Eggs', store: '',
      cost_per_100g: 0.75, cost_per_unit: null, grams_per_unit: null, created_by: 'u', created_at: '', updated_at: '',
    },
  ]

  it('prices an amount by weight or volume from the saved price for that name', () => {
    expect(estimateOwnItemCost('eggs', 600, 'g', prices)).toBe(4.5)
    expect(estimateOwnItemCost('Eggs', 1.2, 'kg', prices)).toBe(9)
    expect(estimateOwnItemCost('eggs', 2, 'l', prices)).toBe(15)
  })

  it('gives no estimate for a count, a missing amount or a food with no price', () => {
    expect(estimateOwnItemCost('eggs', 12, 'ea', prices)).toBeNull()
    expect(estimateOwnItemCost('eggs', null, 'g', prices)).toBeNull()
    expect(estimateOwnItemCost('eggs', 600, null, prices)).toBeNull()
    expect(estimateOwnItemCost('dragon fruit', 600, 'g', prices)).toBeNull()
  })
})

// ─── priceSource ─────────────────────────────────────────────────────────────

describe('priceSource', () => {
  const base = { household_id: 'hh-1', cost_per_unit: null, grams_per_unit: null, created_by: 'u', created_at: '', updated_at: '' }
  const prices: FoodPrice[] = [
    { ...base, id: 'p1', food_id: 'name:parmesan cheese', food_name: 'parmesan cheese', store: 'Superstore', cost_per_100g: 3.2, source_note: 'Kraft Grated Parmesan 500 g ($15.99)', source_date: '2026-11-30' },
    { ...base, id: 'p2', food_id: 'banana-id', food_name: 'Bananas', store: '', cost_per_100g: 0.15 },
  ]
  const reference = [
    { id: 'r1', region: 'ontario', ingredient_name: 'ground beef', cost_per_100g: 1.2, quantity_label: null, statcan_product_id: 4, source: 'statcan', ref_period: '2026-09-01', updated_at: '' },
  ]

  it('names the store, the product and the day it was read for a saved store price', () => {
    expect(priceSource(null, 'Parmesan Cheese', prices, reference)).toEqual({
      kind: 'household',
      text: 'Superstore: Kraft Grated Parmesan 500 g ($15.99), read Nov 30',
    })
  })

  it('says a price with no store was entered by hand', () => {
    expect(priceSource('banana-id', 'anything', prices, reference).text).toBe('Your saved price, entered by hand')
  })

  it('falls back to the Statistics Canada average, with its month', () => {
    expect(priceSource(null, 'ground beef', prices, reference)).toEqual({
      kind: 'reference',
      text: 'Statistics Canada average for Ontario (Sep 2026), not a store price',
    })
  })

  it('says what an unpriced food is estimated at, and that water is free', () => {
    expect(priceSource(null, 'dragon fruit', prices, reference)).toEqual({
      kind: 'none',
      text: 'No price known. Estimated at $1.20 per 100 g, a typical grocery price.',
    })
    expect(priceSource(null, 'Water', prices, reference).text).toBe('From the tap. Not counted in the budget.')
  })
})

// ─── estimateItemCost ────────────────────────────────────────────────────────

describe('estimateItemCost', () => {
  const reference = [0.4, 0.8, 1.2, 1.6, 2.0].map((cost, i) => ({
    id: `r${i}`, region: 'ontario', ingredient_name: `food ${i}`, cost_per_100g: cost, quantity_label: null,
    statcan_product_id: i, source: 'statcan', ref_period: '2026-09-01', updated_at: '',
  }))

  it('uses the known price when there is one', () => {
    expect(estimateItemCost(500, null, [], 'food 4', reference)).toBe(10)
  })

  it('costs an unpriced food at the typical price: the lower quartile of the reference prices', () => {
    expect(estimateItemCost(500, null, [], 'dragon fruit', reference)).toBeCloseTo(4)
  })

  it('keeps water and ice free', () => {
    expect(estimateItemCost(500, null, [], 'water', reference)).toBe(0)
    expect(estimateItemCost(200, null, [], 'Ice cubes', reference)).toBe(0)
    expect(estimateItemCost(200, null, [], 'coconut water', reference)).toBeCloseTo(1.6)
  })
})

describe('household (non-food) items', () => {
  it('files pharmacy items under Pharmacy', () => {
    expect(categorizeFoodName('Toothpaste')).toBe('Pharmacy')
    expect(categorizeFoodName('DOG DELIGHTS CHEWY LAMB STICKS')).toBe('Household')
    expect(categorizeFoodName('Hot Dog Buns')).not.toBe('Household')
    expect(categorizeFoodName('Salicylic Acid Wart Remover Medicated Pads')).toBe('Pharmacy')
    expect(categorizeFoodName('Eggs')).not.toBe('Pharmacy')
  })

  it('files spices, dry goods and plant milks by what they are, not by a word inside the name', () => {
    for (const spice of ['Garlic Powder', 'Allspice', 'Ground Black Pepper', 'Bay Leaves', 'Steak Seasoning', 'Garam Masala', 'Peanut Butter', 'Sliced Ripe Olives']) {
      expect(categorizeFoodName(spice)).toBe('Condiments & Spices')
    }
    for (const dry of ['Black Beans', 'Egg Noodles', 'Spaghetti', 'Kraft Dinner', 'Evaporated Milk']) {
      expect(categorizeFoodName(dry)).toBe('Pantry/Dry Goods')
    }
    expect(categorizeFoodName('Almond Milk')).toBe('Beverages')
    expect(categorizeFoodName('Brussels Sprout')).toBe('Produce')
    expect(categorizeFoodName('French Fries')).toBe('Produce')
    expect(categorizeFoodName('Organic Dates')).toBe('Pantry/Dry Goods')
    expect(categorizeFoodName('red bell pepper')).toBe('Produce')
    expect(categorizeFoodName('garlic cloves')).toBe('Produce')
    expect(categorizeFoodName('Ground Beef')).toBe('Meat & Seafood')
  })

  it('files common non-food items under Household, before any food keyword', () => {
    expect(categorizeFoodName('Dawn dish soap')).toBe('Household')
    expect(categorizeFoodName('Paper towels')).toBe('Household')
    expect(categorizeFoodName('Toilet paper')).toBe('Household')
  })

  it('shelves eggs with the dairy, and not egg noodles or eggplant', () => {
    expect(['Eggs', 'egg', 'Large eggs', 'medium egg'].map(categorizeFoodName)).toEqual(['Dairy', 'Dairy', 'Dairy', 'Dairy'])
    expect(categorizeFoodName('Egg noodles')).not.toBe('Dairy')
    expect(categorizeFoodName('Eggplant')).toBe('Produce')
  })

  it('files snacks named after a food under Snacks', () => {
    expect(['Cheese strings', 'Granola bars', 'String cheese'].map(categorizeFoodName)).toEqual(['Snacks', 'Snacks', 'Snacks'])
    expect(['Saltines', 'Rice Crackers', 'Pickle Chips', 'Protein Bars', 'Crispy Minis Rice Cakes'].map(categorizeFoodName)).toEqual(['Snacks', 'Snacks', 'Snacks', 'Snacks', 'Snacks'])
    expect(categorizeFoodName('Cheddar cheese')).toBe('Dairy')
  })

  it('leaves food where it was', () => {
    expect(categorizeFoodName('Eggs')).not.toBe('Household')
    expect(categorizeFoodName('Chicken breast')).toBe('Meat & Seafood')
  })
})

describe('ingredientSources', () => {
  const food = (id: string, name: string) => ({ id: `${id}-row`, ingredient_type: 'food' as const, ingredient_id: id, ingredient_name: name, quantity_grams: 100 })
  const recipeSlot = (recipeId: string, name: string, ingredients: ReturnType<typeof food>[], scale = 1) => ({
    meal_id: `meal-${recipeId}`,
    scale,
    meal_items: [{ id: `item-${recipeId}`, item_type: 'recipe' as const, item_id: recipeId, item_name: name, quantity_grams: 0, recipe_ingredients: ingredients }],
  })

  it('names each recipe an ingredient is for, once, and skips cooked recipes and slots that buy nothing', () => {
    const slots = [
      recipeSlot('r1', 'Chili', [food('beef', 'Ground Beef'), food('beans', 'Black Beans')]),
      recipeSlot('r2', 'Tacos', [food('beef', 'Ground Beef')]),
      recipeSlot('r1', 'Chili', [food('beef', 'Ground Beef')]),
      recipeSlot('r3', 'Cooked Already', [food('rice', 'Rice')]),
      recipeSlot('r4', 'Leftovers', [food('corn', 'Corn')], 0),
    ]
    const lines = listLines(slots, new Set(['r3']))
    const sources = ingredientSources(slots, new Set(['r3']), lines)
    expect(sources.get(lines.keyOf('beef', 'Ground Beef'))).toEqual(['Chili', 'Tacos'])
    expect(sources.get(lines.keyOf('beans', 'Black Beans'))).toEqual(['Chili'])
    expect(sources.has(lines.keyOf('rice', 'Rice'))).toBe(false)
    expect(sources.has(lines.keyOf('corn', 'Corn'))).toBe(false)
  })
})

describe('one line of the list for one thing to buy', () => {
  const food = (id: string, name: string, grams = 100) => ({ id: `${id}-row`, ingredient_type: 'food' as const, ingredient_id: id, ingredient_name: name, quantity_grams: grams })
  const recipeSlot = (recipeId: string, name: string, ingredients: ReturnType<typeof food>[]) => ({
    meal_id: `meal-${recipeId}`,
    meal_items: [{ id: `item-${recipeId}`, item_type: 'recipe' as const, item_id: recipeId, item_name: name, quantity_grams: 0, recipe_ingredients: ingredients }],
  })
  const namesOf = (slots: ResolvedSlot[], sameAs: { name: string; same_as: string }[] = []) =>
    aggregateIngredients(slots, new Set(), listLines(slots, new Set(), sameAs)).map(line => line.food_name)

  it('puts the same food on one line when recipes word it differently', () => {
    const slots = [
      recipeSlot('oats', 'Overnight Oats', [food('y1', 'Greek yogurt', 400)]),
      recipeSlot('borscht', 'Vegetarian Borscht', [food('y2', 'Greek Yogurt Plain', 379)]),
      recipeSlot('wraps', 'Tuna Wraps', [food('y3', 'Plain Greek Yogurt', 120)]),
    ]
    const lines = listLines(slots, new Set())
    const aggregated = aggregateIngredients(slots, new Set(), lines)
    expect(aggregated).toHaveLength(1)
    expect(aggregated[0]).toMatchObject({ food_id: 'y1', food_name: 'Greek yogurt', total_grams: 899 })
    expect(aggregated[0].also).toEqual([
      { food_id: 'y2', food_name: 'Greek Yogurt Plain' },
      { food_id: 'y3', food_name: 'Plain Greek Yogurt' },
    ])
    expect(ingredientSources(slots, new Set(), lines).get(lines.keyOf('y1', 'Greek yogurt'))).toEqual(['Overnight Oats', 'Vegetarian Borscht', 'Tuna Wraps'])
  })

  it('keeps the count when every recipe asks by the same count', () => {
    const eggs = (id: string, name: string, count: number) => ({ ...food(id, name, count * 50), display_amount: count, display_unit: '' })
    const [line] = aggregateIngredients([recipeSlot('a', 'Omelette', [eggs('e1', 'large eggs', 3)]), recipeSlot('b', 'Pancakes', [eggs('e2', 'Eggs', 2)])], new Set())
    expect(line).toMatchObject({ total_grams: 250, shop_unit: '', shop_amount: 5 })
  })

  it('keeps different foods on lines of their own', () => {
    const apart = [
      'Greek yogurt', 'Vanilla Greek Yogurt', 'Strawberry Flavoured Greek Yogurt', 'Greek yogurt dip', 'Yogurt Covered Raisins', 'yogurt',
      'spinach', 'frozen spinach', 'tomatoes', 'canned tomatoes', 'flour', 'whole wheat flour', 'milk', 'almond milk', 'garlic', 'garlic powder',
    ]
    const slots = [recipeSlot('all', 'Everything', apart.map((name, index) => food(`id-${index}`, name)))]
    expect(namesOf(slots)).toEqual(apart)
  })

  it('still puts one food record on one line under two names', () => {
    const slots = [recipeSlot('a', 'Curry', [food('thigh', 'Boneless Skinless Chicken Thighs', 500)]), recipeSlot('b', 'Stew', [food('thigh', 'skinless chicken thighs', 300)])]
    const aggregated = aggregateIngredients(slots, new Set())
    expect(aggregated).toHaveLength(1)
    expect(aggregated[0]).toMatchObject({ food_name: 'Boneless Skinless Chicken Thighs', total_grams: 800 })
  })

  it('keeps foods the household combined by hand on one line, under the name it chose', () => {
    const slots = [
      recipeSlot('a', 'Fajitas', [food('p1', 'Mixed Sweet Peppers, diced', 267)]),
      recipeSlot('b', 'Chili', [food('p2', 'Red Bell Pepper', 40), food('o', 'Onion', 100)]),
    ]
    expect(namesOf(slots)).toEqual(['Mixed Sweet Peppers, diced', 'Red Bell Pepper', 'Onion'])
    const sameAs = [{ name: 'Mixed Sweet Peppers, diced', same_as: 'Red Bell Pepper' }]
    const lines = listLines(slots, new Set(), sameAs)
    const aggregated = aggregateIngredients(slots, new Set(), lines)
    expect(aggregated.map(line => line.food_name)).toEqual(['Red Bell Pepper', 'Onion'])
    expect(aggregated[0]).toMatchObject({ total_grams: 307, also: [{ food_id: 'p1', food_name: 'Mixed Sweet Peppers, diced' }] })
    expect(ingredientSources(slots, new Set(), lines).get(lines.keyOf('p2', 'Red Bell Pepper'))).toEqual(['Fajitas', 'Chili'])
    // Worded another way, the name is still the one that was combined
    expect(namesOf([recipeSlot('c', 'Soup', [food('p3', 'diced mixed sweet peppers')])], sameAs)).toEqual(['Red Bell Pepper'])
  })

  it('follows a name combined twice to the last line, and survives a pair that points back', () => {
    const slots = [recipeSlot('a', 'Salad', [food('1', 'Romaine Hearts'), food('2', 'Lettuce'), food('3', 'Salad Greens')])]
    expect(namesOf(slots, [{ name: 'Romaine Hearts', same_as: 'Lettuce' }, { name: 'Lettuce', same_as: 'Salad Greens' }])).toEqual(['Salad Greens'])
    expect(namesOf(slots, [{ name: 'Romaine Hearts', same_as: 'Lettuce' }, { name: 'Lettuce', same_as: 'Romaine Hearts' }])).toHaveLength(2)
  })

  it('counts stock kept under any of the names on the line', () => {
    const slots = [
      recipeSlot('a', 'Fajitas', [food('p1', 'Mixed Sweet Peppers, diced', 200)]),
      recipeSlot('b', 'Chili', [food('p2', 'Red Bell Pepper', 100)]),
    ]
    const lines = listLines(slots, new Set(), [{ name: 'Red Bell Pepper', same_as: 'Mixed Sweet Peppers, diced' }])
    const { needToBuy, alreadyHave } = subtractInventory(
      aggregateIngredients(slots, new Set(), lines),
      [makeInventoryItem({ food_id: 'stock-pepper', food_name: 'Red Bell Pepper', quantity_remaining: 120, unit: 'g' })],
    )
    expect(needToBuy).toHaveLength(1)
    expect(needToBuy[0]).toMatchObject({ food_name: 'Mixed Sweet Peppers, diced', quantity_grams: 180 })
    expect(alreadyHave[0]).toMatchObject({ food_name: 'Mixed Sweet Peppers, diced', quantity_grams: 120 })
  })

  it('prices a line under the name the household has a saved price for', () => {
    const price = { food_id: 'costco-yogurt', food_name: 'Plain Greek Yogurt', cost_per_100g: 0.5 } as FoodPrice
    const line = { food_id: 'y1', food_name: 'Greek yogurt', also: [{ food_id: 'y2', food_name: 'Greek Yogurt Plain' }, { food_id: 'y3', food_name: 'plain greek yogurt' }] }
    expect(pricedAs(line, [price])).toEqual({ food_id: 'y3', food_name: 'plain greek yogurt' })
    expect(pricedAs(line, [])).toBe(line)
    expect(pricedAs(line, [price, { ...price, food_name: 'Greek Yogurt' }])).toBe(line)
  })
})

describe('stockName', () => {
  it('gives the same name to the same food worded differently', () => {
    expect(stockName('large egg')).toBe(stockName('Eggs, Medium'))
    expect(stockName('unsalted butter')).toBe(stockName('Salted Butter'))
    expect(stockName('whole milk')).toBe(stockName('3.25% Homogenized Milk'))
    expect(stockName('black pepper')).toBe(stockName('Ground Black Pepper'))
    expect(stockName('lean ground beef')).toBe(stockName('Ground Beef'))
    expect(stockName('all-purpose flour')).toBe(stockName('Flour'))
    expect(stockName('salt')).toBe(stockName('Kosher Salt'))
  })

  it('keeps different foods apart', () => {
    expect(stockName('garlic')).not.toBe(stockName('Garlic Powder'))
    expect(stockName('beef')).not.toBe(stockName('Ground Beef'))
    expect(stockName('milk')).not.toBe(stockName('Almond Milk'))
    expect(stockName('rice')).not.toBe(stockName('Rice Crackers'))
    expect(stockName('fresh ginger')).not.toBe(stockName('Ground Ginger'))
    expect(stockName('mustard')).not.toBe(stockName('Ground Mustard'))
  })
})

describe('subtractInventory: what is in the house under another name or without a weight', () => {
  it('counts a food worded differently in the inventory', () => {
    const { needToBuy, alreadyHave } = subtractInventory(
      [{ food_id: null, food_name: 'whole milk', total_grams: 500 }],
      [makeInventoryItem({ food_id: null, food_name: '3.25% Homogenized Milk', quantity_remaining: 4, unit: 'L' })],
    )
    expect(needToBuy).toHaveLength(0)
    expect(alreadyHave).toHaveLength(1)
  })

  it('takes a jar kept by count with no weight to cover what recipes need', () => {
    const { needToBuy, alreadyHave } = subtractInventory(
      [{ food_id: null, food_name: 'Cinnamon', total_grams: 19 }],
      [makeInventoryItem({ food_id: null, food_name: 'Cinnamon', quantity_remaining: 1, unit: 'units' })],
    )
    expect(needToBuy).toHaveLength(0)
    expect(alreadyHave).toHaveLength(1)
  })

  it('compares counts when the recipes ask by count: 2 cans in the house do not cover 4', () => {
    const { needToBuy, alreadyHave } = subtractInventory(
      [{ food_id: null, food_name: 'Condensed Cream Of Mushroom Soup', total_grams: 1136, shop_unit: 'can (284 ml)', shop_amount: 4 }],
      [makeInventoryItem({ food_id: null, food_name: 'Condensed Cream Of Mushroom Soup', quantity_remaining: 2, unit: 'units' })],
    )
    expect(needToBuy).toHaveLength(1)
    expect(needToBuy[0].shop_amount).toBe(2)
    expect(alreadyHave).toHaveLength(1)
  })

  it('does not take a count of meat with no weight to cover a weight of it', () => {
    const { needToBuy } = subtractInventory(
      [{ food_id: null, food_name: 'Italian Sausage', total_grams: 900 }],
      [makeInventoryItem({ food_id: null, food_name: 'Italian Sausage', quantity_remaining: 5, unit: 'units' })],
    )
    expect(needToBuy).toHaveLength(1)
  })

  it('still buys what is not in the house', () => {
    const { needToBuy } = subtractInventory(
      [{ food_id: null, food_name: 'garlic', total_grams: 30 }],
      [makeInventoryItem({ food_id: null, food_name: 'Garlic Powder', quantity_remaining: 1, unit: 'units' })],
    )
    expect(needToBuy).toHaveLength(1)
  })
})

describe('isListedProductOf', () => {
  it('matches a product put on the list by hand to the food a recipe names', async () => {
    const { isListedProductOf } = await import('./groceryGeneration')
    expect(isListedProductOf('Greek yogurt', 'Kirkland Signature Plain Greek Yogurt')).toBe(true)
    expect(isListedProductOf('Natural Greek Yogurt', 'Kirkland Signature Plain Greek Yogurt')).toBe(true)
    expect(isListedProductOf('Rolled oats', 'Kirkland Signature Whole Grain Rolled Oats')).toBe(true)
    expect(isListedProductOf('Quick Oats', 'Kirkland Signature Whole Grain Rolled Oats')).toBe(false)
    expect(isListedProductOf('chicken', 'Chicken Broth')).toBe(false)
    expect(isListedProductOf('salsa', 'Tostitos Medium Salsa')).toBe(true)
    expect(isListedProductOf('mayonnaise', "Hellmann's Real Mayonnaise")).toBe(true)
  })
})

describe('isTapWater', () => {
  it('leaves tap water off the list, but not water that is bought', async () => {
    const { isTapWater } = await import('./groceryGeneration')
    expect(isTapWater('water')).toBe(true)
    expect(isTapWater('Warm water')).toBe(true)
    expect(isTapWater('ice-cold water')).toBe(true)
    expect(isTapWater('coconut water')).toBe(false)
    expect(isTapWater('sparkling water')).toBe(false)
    expect(isTapWater('watermelon')).toBe(false)
  })
})

describe('wholePacksCost', () => {
  it('costs whole packs: a bag for part of a bag, a lemon for part of a lemon', async () => {
    const { wholePacksCost } = await import('./groceryGeneration')
    expect(wholePacksCost(210, { cost_per_100g: 1.92, pack_price: 6, pack_size: '312 g' })).toBe(6)
    expect(wholePacksCost(400, { cost_per_100g: 1.92, pack_price: 6, pack_size: '312 g' })).toBe(12)
    expect(wholePacksCost(22, { cost_per_100g: 0.83, pack_price: 1, pack_size: 'each' })).toBe(1)
  })

  it('costs by the gram for food sold by weight or with no pack', async () => {
    const { wholePacksCost } = await import('./groceryGeneration')
    expect(wholePacksCost(500, { cost_per_100g: 1.828, pack_price: 18.28, pack_size: 'per kg' })).toBeCloseTo(9.14)
    expect(wholePacksCost(400, { cost_per_100g: 0.5, pack_price: null, pack_size: null })).toBe(2)
  })
})
