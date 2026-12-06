import { describe, it, expect } from 'vitest'
import { isPlaceholder } from './groceryPlaceholder'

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
