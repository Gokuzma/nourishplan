import { describe, expect, it } from 'vitest'
import { isFlavouring } from '../supabase/functions/_shared/pantryPick'

describe('isFlavouring, soup base', () => {
  it('takes a jar of chicken base as a flavouring, and chicken as a food', () => {
    expect(isFlavouring('Organic Roasted Chicken Base, Reduced Sodium')).toBe(true)
    expect(isFlavouring('Chicken Breast')).toBe(false)
  })
})
