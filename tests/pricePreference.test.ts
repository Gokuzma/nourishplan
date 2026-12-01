import { describe, it, expect } from 'vitest'
import { inStoreFirst, isDeliveryPrice } from '../supabase/functions/_shared/pricePreference'

describe('pricePreference', () => {
  it('recognises a delivery-app price by its store name', () => {
    expect(isDeliveryPrice('Instacart Costco')).toBe(true)
    expect(isDeliveryPrice('Costco (Instacart)')).toBe(true)
    expect(isDeliveryPrice('Costco')).toBe(false)
    expect(isDeliveryPrice(null)).toBe(false)
  })

  it('puts in-person prices ahead of delivery ones and keeps the rest in order', () => {
    const rows = [
      { food_name: 'butter', store: 'Instacart Costco', cost_per_100g: 1.5 },
      { food_name: 'butter', store: 'Costco', cost_per_100g: 1.27 },
      { food_name: 'milk', store: 'Superstore', cost_per_100g: 0.18 },
    ]
    const ordered = inStoreFirst(rows)
    expect(ordered.map(row => row.store)).toEqual(['Costco', 'Superstore', 'Instacart Costco'])
    expect(ordered.find(row => row.food_name === 'butter')?.cost_per_100g).toBe(1.27)
  })
})
