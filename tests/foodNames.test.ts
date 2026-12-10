import { describe, it, expect } from 'vitest'
import { basicCovering, isBasicFor, isSameProduct, stockName } from '../supabase/functions/_shared/foodNames'

const on = (name: string) => ({ name, on_hand: true })

describe('which always-on-hand basic a recipe ingredient is', () => {
  it('matches the same food under another wording', () => {
    expect(isBasicFor('Table Salt', 'kosher salt')).toBe(true)
    expect(isBasicFor('Kosher Salt, Coarse', 'salt')).toBe(true)
    expect(isBasicFor('Ground Black Pepper', 'black pepper')).toBe(true)
    expect(isBasicFor('Ground Black Pepper', 'pepper')).toBe(true)
    expect(isBasicFor('Ground Cumin', 'cumin')).toBe(true)
  })

  it('does not take a dried or ground jar for the fresh food, or one seasoning for another', () => {
    expect(isBasicFor('Ground Ginger', 'ginger')).toBe(false)
    expect(isBasicFor('Dried Parsley', 'parsley')).toBe(false)
    expect(isBasicFor('Ground Mustard', 'mustard')).toBe(false)
    expect(isBasicFor('Table Salt', 'seasoned salt')).toBe(false)
    expect(isBasicFor('Cumin Seeds', 'ground cumin')).toBe(false)
    expect(isBasicFor('Cayenne Pepper', 'red bell pepper')).toBe(false)
  })

  it('covers "salt and pepper" only when both are on hand, and only switched-on basics count', () => {
    expect(basicCovering([on('Salt'), on('Ground Black Pepper')], 'Salt and pepper')).toBeTruthy()
    expect(basicCovering([on('Salt')], 'salt & pepper')).toBeUndefined()
    expect(basicCovering([{ name: 'Salt', on_hand: false }], 'salt')).toBeUndefined()
  })
})

describe('one food under its plural or a describing word', () => {
  it('reads leaves, -ies and -oes plurals as one of the food', () => {
    expect(stockName('Bay Leaves')).toBe(stockName('bay leaf'))
    expect(stockName('Blueberries')).toBe(stockName('blueberry'))
    expect(stockName('Tomatoes')).toBe(stockName('tomato'))
    expect(stockName('Granulated Sugar')).toBe(stockName('sugar'))
  })
})

describe('isSameProduct', () => {
  it('finds a food under its brand or pack name', () => {
    expect(isSameProduct('lemon juice', 'ReaLemon Lemon Juice')).toBe(true)
    expect(isSameProduct('spinach', "Farmer's Market Spinach")).toBe(true)
  })

  it('never takes another food that shares a word', () => {
    expect(isSameProduct('butter', 'Natural Creamy Peanut Butter')).toBe(false)
    expect(isSameProduct('cheese', 'Cream Cheese')).toBe(false)
    expect(isSameProduct('milk', 'Coconut Milk')).toBe(false)
    expect(isSameProduct('ginger', 'Ground Ginger')).toBe(false)
    expect(isSameProduct('garlic', 'Garlic Powder')).toBe(false)
    expect(isSameProduct('oil', 'Toasted Sesame Oil')).toBe(false)
    expect(isSameProduct('flour', 'Gram Flour')).toBe(false)
  })
})
