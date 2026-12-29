import { describe, it, expect } from 'vitest'
import { houseItemsFor } from './houseItem'
import { ingredientsAsCooked } from './cookedIngredients'
import type { InventoryItem, RecipeIngredient } from '../types/database'

const house = (...names: string[]) => names.map(food_name => ({ food_name }))
const found = (name: string, ...names: string[]) => houseItemsFor(name, house(...names)).map(item => item.food_name)

describe('the food in the house a recipe means', () => {
  it('finds it under a longer name, whatever the recipe adds in brackets', () => {
    expect(found('Cod fillets (or haddock)', 'Blue Cod Fillet', 'Fish Sauce')).toEqual(['Blue Cod Fillet'])
    expect(found('Lemon juice (for sauce)', 'ReaLemon Lemon Juice')).toEqual(['ReaLemon Lemon Juice'])
    expect(found('White Onion, chopped', 'Yellow Onions, 3 lb Bag')).toEqual([])
    expect(found('onion', 'Yellow Onions, 3 lb Bag', 'Onion Powder')).toEqual(['Yellow Onions, 3 lb Bag'])
  })
  it('takes two packages of one food, and none of two different foods', () => {
    expect(found('peanut butter', 'Natural Creamy Peanut Butter', 'Natural Creamy Peanut Butter')).toHaveLength(2)
    expect(found('noodles', 'Ramen Noodles', 'Udon Noodles')).toEqual([])
  })
  it('takes what the household uses in its place when there is none', () => {
    const maple = 'Maple Syrup, 100% Pure, Grade A Amber', bottle = 'Homestyle Ranch Dressing & Dip', pouch = 'Ranch Dip pouch (from wings)'
    expect(found('maple syrup', 'Sugar Free Syrup', maple)).toEqual([maple])
    expect(found('pure maple syrup', 'Sugar Free Syrup', 'Chocolate Syrup')).toEqual(['Sugar Free Syrup'])
    expect(found('ranch dressing', pouch, bottle)).toEqual([bottle])
    expect(found('ranch dressing', pouch, 'Thousand Island Dressing')).toEqual([pouch])
    expect(found('honey garlic sauce', 'Honey Garlic Sauce pouch (from wings)', 'Soy Sauce')).toEqual(['Honey Garlic Sauce pouch (from wings)'])
  })
  it('does not take a dish made from it', () => {
    expect(found('tomato sauce', 'Pasta with Homemade Tomato Sauce')).toEqual([])
    expect(found('potatoes', 'Mashed Potatoes, Instant (Original flakes)')).toEqual([])
    expect(found('fresh greens', 'Cabbage, Green')).toEqual([])
  })
  it('is what a cook takes out', () => {
    const cod = { id: 'c', food_name: 'Blue Cod Fillet', food_id: null, removed_at: null, quantity_remaining: 907, unit: 'g', is_leftover: false } as unknown as InventoryItem
    const line = { recipe_id: 'r', ingredient_type: 'food', ingredient_id: 'x', ingredient_name: 'Cod fillets (or haddock)', quantity_grams: 600 } as unknown as RecipeIngredient
    const [asCooked] = ingredientsAsCooked({ recipeId: 'r', ingredients: [line], swaps: [], inventory: [cod], times: 1.5 })
    expect(asCooked).toMatchObject({ ingredient_name: 'Blue Cod Fillet', quantity_grams: 600 })
  })
})
