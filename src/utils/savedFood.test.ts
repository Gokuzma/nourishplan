import { describe, it, expect } from 'vitest'
import { missingForSavedFood, savedFoodPrice } from './savedFood'

const butter = { name: 'Butter', category: 'Dairy', quantity: 454, unit: 'g', cost: 5.79, store: 'Costco' }

describe('missingForSavedFood', () => {
  it('is empty when a food has its amount by weight, a cost and a store', () => {
    expect(missingForSavedFood(butter)).toEqual([])
  })

  it('names each thing a food still needs', () => {
    expect(missingForSavedFood({ ...butter, quantity: null, unit: null, cost: null, store: '' }))
      .toEqual(['the amount in g, kg, ml or L', 'the cost', 'the store'])
    expect(missingForSavedFood({ ...butter, quantity: 2, unit: 'units' })).toEqual(['the amount in g, kg, ml or L'])
  })

  it('asks a household item only for a cost and a store', () => {
    const soap = { name: 'Dish soap', category: 'Household', quantity: null, unit: null, cost: 4.99, store: 'Costco' }
    expect(missingForSavedFood(soap)).toEqual([])
    expect(missingForSavedFood({ ...soap, store: ' ' })).toEqual(['the store'])
  })
})

describe('savedFoodPrice', () => {
  it('works out the price per 100 g and the pack', () => {
    expect(savedFoodPrice(butter)).toEqual({ costPer100g: 1.2753, packSize: '454 g' })
    expect(savedFoodPrice({ ...butter, quantity: 4, unit: 'L', cost: 7.09 })).toEqual({ costPer100g: 0.1773, packSize: '4 L' })
  })

  it('gives nothing for an incomplete food or a household item', () => {
    expect(savedFoodPrice({ ...butter, store: '' })).toBeNull()
    expect(savedFoodPrice({ ...butter, category: 'Household' })).toBeNull()
  })
})
