import { describe, it, expect } from 'vitest'
import { missingForSavedFood, savedFoodPrice, sizeOfOne } from './savedFood'

const butter = { name: 'Butter', category: 'Dairy', quantity: 454, unit: 'g', cost: 5.79, store: 'Costco' }

describe('missingForSavedFood', () => {
  it('is empty when a food has its amount by weight, a cost and a store', () => {
    expect(missingForSavedFood(butter)).toEqual([])
  })

  it('names each thing a food still needs', () => {
    expect(missingForSavedFood({ ...butter, quantity: null, unit: null, cost: null, store: '' }))
      .toEqual(['the amount (g, kg, ml, L, or a count such as 30 units)', 'the cost', 'the store'])
    expect(missingForSavedFood({ ...butter, quantity: 30, unit: 'units' })).toEqual(['the size of one'])
    expect(missingForSavedFood({ ...butter, quantity: 30, unit: 'units', gramsEach: 50 })).toEqual([])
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

  it('saves a food bought by count with its count, the price of one and the weight of one', () => {
    expect(savedFoodPrice({ name: 'Eggs', category: 'Dairy', quantity: 30, unit: 'units', cost: 9.19, store: 'Costco', gramsEach: 50 }))
      .toEqual({ costPer100g: 0.6127, packSize: '30 ct', packCount: 30, costEach: 0.3063, gramsEach: 50, eachUnit: 'g' })
  })

  it('keeps the size of one as a volume when it was given in ml or L', () => {
    expect(sizeOfOne(945, 'ml')).toEqual({ gramsEach: 945, eachUnit: 'ml' })
    expect(sizeOfOne(1.5, 'L')).toEqual({ gramsEach: 1500, eachUnit: 'ml' })
    expect(sizeOfOne(2, 'kg')).toEqual({ gramsEach: 2000, eachUnit: 'g' })
    expect(savedFoodPrice({ name: 'Lemon juice', category: 'Other', quantity: 2, unit: 'units', cost: 5.99, store: 'Costco', gramsEach: 945, eachUnit: 'ml' })?.eachUnit).toBe('ml')
  })

  it('gives nothing for an incomplete food or a household item', () => {
    expect(savedFoodPrice({ ...butter, store: '' })).toBeNull()
    expect(savedFoodPrice({ ...butter, category: 'Household' })).toBeNull()
  })
})
