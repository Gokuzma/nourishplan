import { describe, it, expect } from 'vitest'
import { matchSuggestions } from '../../utils/savedFoods'

describe('matchSuggestions', () => {
  const saved = [
    { name: 'eggs', detail: 'Costco · Kirkland Free Run Large Eggs 24 ct · $0.77/100g' },
    { name: 'eggs', detail: 'Superstore · Large Eggs 12 ct · $0.80/100g' },
    { name: 'Eggs', detail: 'In the house: 6 units' },
    { name: 'Egg noodles' },
    { name: 'Scrambled egg mix' },
    { name: 'Milk' },
  ]

  it('keeps the same food from two stores as separate entries, each with its detail', () => {
    const names = matchSuggestions('eggs', saved).map(food => food.detail)
    expect(names).toEqual([
      'Costco · Kirkland Free Run Large Eggs 24 ct · $0.77/100g',
      'In the house: 6 units',
      'Superstore · Large Eggs 12 ct · $0.80/100g',
    ])
  })

  it('offers foods that start with what was typed, then those that contain it', () => {
    expect(matchSuggestions('egg', saved).map(food => food.name)).toEqual(['Egg noodles', 'eggs', 'Eggs', 'eggs', 'Scrambled egg mix'])
  })

  it('offers one product once, however many names it is saved under', () => {
    const aliases = ['egg', 'eggs', 'large egg', 'large eggs'].map(name => ({ name, detail: 'Costco · 30 ct for $9.19', group: 'Costco|Kirkland eggs' }))
    expect(matchSuggestions('egg', [...aliases, { name: 'eggs', detail: 'Superstore · 30 ct for $9.18', group: 'Superstore|No Name eggs' }]).map(food => `${food.name} ${food.detail}`))
      .toEqual(['egg Costco · 30 ct for $9.19', 'eggs Superstore · 30 ct for $9.18'])
  })

  it('offers nothing for an empty box, and leaves out a bare exact match', () => {
    expect(matchSuggestions('  ', saved)).toEqual([])
    expect(matchSuggestions('milk', saved)).toEqual([])
  })
})
