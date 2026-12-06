import { describe, it, expect } from 'vitest'
import { isPlaceholder, matchPlaceholder } from './groceryPlaceholder'

const jotted = { is_manual: true, quantity: null, estimated_cost: null, notes: 'Added by you' }

describe('isPlaceholder', () => {
  it('is an item added by name only', () => {
    expect(isPlaceholder(jotted)).toBe(true)
  })

  it('is not once it has a store, an amount or a price', () => {
    expect(isPlaceholder({ ...jotted, notes: 'Added by you · Costco' })).toBe(false)
    expect(isPlaceholder({ ...jotted, quantity: 1 })).toBe(false)
    expect(isPlaceholder({ ...jotted, estimated_cost: 4.99 })).toBe(false)
  })

  it('is never an item the plan put on the list', () => {
    expect(isPlaceholder({ ...jotted, is_manual: false })).toBe(false)
  })
})

describe('matchPlaceholder', () => {
  const placeholders = [{ name: 'Mayo' }, { name: 'Kitty Litter' }, { name: 'Rolled oats' }, { name: 'Salsa' }]

  it('finds the placeholder a product stands for', () => {
    expect(matchPlaceholder("Hellmann's Real Mayonnaise", placeholders)?.name).toBe('Mayo')
    expect(matchPlaceholder('Tidy Cats Clumping Kitty Litter', placeholders)?.name).toBe('Kitty Litter')
    expect(matchPlaceholder('Quaker Large Flake Rolled Oats', placeholders)?.name).toBe('Rolled oats')
  })

  it('needs every word of the placeholder', () => {
    expect(matchPlaceholder('Tidy Cats Clumping Litter', placeholders)).toBeNull()
    expect(matchPlaceholder('Steel Cut Oats', placeholders)).toBeNull()
  })

  it('is nothing for an unrelated product', () => {
    expect(matchPlaceholder('PC Black Beans', placeholders)).toBeNull()
  })
})
