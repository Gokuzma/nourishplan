import { describe, it, expect } from 'vitest'
import { convertQuantity, mealUnits, unitsForFood, unitsForLog } from './portionUnits'

describe('unitsForFood', () => {
  it('gives a liquid its serving, then spoons, cups and millilitres', () => {
    const units = unitsForFood([{ description: 'serving', grams: 250 }], true)
    expect(units.map(unit => unit.description)).toEqual(['serving', 'tsp', 'tbsp', 'cup', 'fl oz', 'ml', 'L'])
    expect(units[0].label).toBe('serving (250 ml)')
  })

  it('gives a solid its serving, then weights, and no spoons', () => {
    expect(unitsForFood([{ description: 'egg', grams: 50 }], false).map(unit => unit.description)).toEqual(['egg', 'g', 'oz', 'lb', 'kg'])
  })

  it('falls back to 100 g for a food with no serving of its own', () => {
    expect(unitsForFood(undefined, false)[0]).toMatchObject({ description: '100g serving', grams: 100 })
  })
})

describe('unitsForLog', () => {
  it('knows an entry logged in a standard unit without a stored size', () => {
    expect(unitsForLog({ serving_unit: 'tbsp' })?.map(unit => unit.description)).toEqual(['tsp', 'tbsp', 'cup', 'fl oz', 'ml', 'L'])
    expect(unitsForLog({ serving_unit: 'grams' })?.[0]).toMatchObject({ description: 'grams', grams: 1 })
  })

  it('uses the stored size of a serving', () => {
    expect(unitsForLog({ serving_unit: 'serving', serving_grams: 85, serving_is_liquid: false })?.map(unit => unit.description)).toEqual(['serving', 'g', 'oz', 'lb', 'kg'])
  })

  it('cannot convert a serving of unknown size', () => {
    expect(unitsForLog({ serving_unit: 'serving' })).toBeNull()
    expect(unitsForLog({ serving_unit: null })).toBeNull()
  })
})

describe('convertQuantity', () => {
  it('keeps the amount of food the same', () => {
    expect(convertQuantity(1, { description: 'cup', grams: 250 }, { description: 'tbsp', grams: 15 })).toBe(16.67)
    expect(convertQuantity(2, { description: 'tbsp', grams: 15 }, { description: 'ml', grams: 1 })).toBe(30)
  })
})

describe('mealUnits', () => {
  it('counts a share of everything the cook makes', () => {
    // serves 2, made 3 times: 6 servings, so a third of the batch is 2 servings
    const percent = mealUnits(2, 3, null)[1]
    expect(percent.description).toBe('% of the batch')
    expect(33.33 * percent.grams).toBeCloseTo(2, 2)
  })

  it('offers grams of the finished dish only once a batch was weighed', () => {
    expect(mealUnits(4, 1, null).map(unit => unit.description)).toEqual(['servings', '% of the batch'])
    const grams = mealUnits(4, 1, 300)[2]
    expect(450 * grams.grams).toBeCloseTo(1.5, 5)
  })
})
