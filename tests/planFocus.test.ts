import { describe, it, expect } from 'vitest'
import {
  applyInventoryFocus,
  parseInventoryFocus,
  recipesMatchingIdeas,
  sanitizeWeekIdeas,
} from '../supabase/functions/_shared/planFocus'

const order = ['Nutrition', 'Preferences', 'Budget', 'Variety', 'Inventory']
const mix = { favorites: 50, liked: 30, novel: 20 }

describe('applyInventoryFocus', () => {
  it('balanced leaves the stored settings exactly as they are', () => {
    const result = applyInventoryFocus(1, order, mix)
    expect(result.priorityOrder).toBe(order)
    expect(result.recipeMix).toBe(mix)
    expect(result.sendPantry).toBe(true)
  })

  it('use what we have: Inventory moves to the top, nothing else changes', () => {
    expect(applyInventoryFocus(2, order, mix)).toEqual({
      priorityOrder: ['Inventory', 'Nutrition', 'Preferences', 'Budget', 'Variety'],
      recipeMix: mix,
      sendPantry: true,
    })
    expect(applyInventoryFocus(2, [], mix).priorityOrder).toEqual(['Inventory'])
  })

  it('new recipes: Inventory moves last, half the week is never-cooked recipes, the pantry is not sent', () => {
    expect(applyInventoryFocus(0, order, mix)).toEqual({
      priorityOrder: ['Nutrition', 'Preferences', 'Budget', 'Variety', 'Inventory'],
      recipeMix: { favorites: 31, liked: 19, novel: 50 },
      sendPantry: false,
    })
  })

  it('new recipes never lowers a novel share that is already higher, and the mix still sums to 100', () => {
    const result = applyInventoryFocus(0, ['Inventory', 'Budget'], { favorites: 10, liked: 20, novel: 70 })
    expect(result.recipeMix).toEqual({ favorites: 10, liked: 20, novel: 70 })
    expect(result.priorityOrder).toEqual(['Budget', 'Inventory'])
    const allNovel = applyInventoryFocus(0, [], { favorites: 0, liked: 0, novel: 100 })
    expect(allNovel.recipeMix).toEqual({ favorites: 0, liked: 0, novel: 100 })
    expect(allNovel.priorityOrder).toEqual([])
  })

  it('Budget keeps its place at every setting', () => {
    for (const focus of [0, 1, 2] as const) {
      expect(applyInventoryFocus(focus, order, mix).priorityOrder).toContain('Budget')
    }
  })

  it('anything that is not 0 or 2 is balanced (auto-draft and older clients send nothing)', () => {
    expect(parseInventoryFocus(undefined)).toBe(1)
    expect(parseInventoryFocus('2')).toBe(1)
    expect(parseInventoryFocus(0)).toBe(0)
    expect(parseInventoryFocus(2)).toBe(2)
  })
})

describe('week ideas', () => {
  it('sanitizeWeekIdeas keeps plain text, drops control characters and caps the length', () => {
    expect(sanitizeWeekIdeas('  tacos one night,\n something with\tsalmon ')).toBe('tacos one night, something with salmon')
    expect(sanitizeWeekIdeas('x'.repeat(500))).toHaveLength(300)
    expect(sanitizeWeekIdeas(undefined)).toBe('')
    expect(sanitizeWeekIdeas(42)).toBe('')
  })

  it('recipesMatchingIdeas finds cookbook recipes by the food words in the request', () => {
    const recipes = [
      { id: 'r1', name: 'Beef Tacos with Fresh Toppings' },
      { id: 'r2', name: 'Baked Salmon with Roasted Vegetables' },
      { id: 'r3', name: 'Greek Yogurt Parfait' },
      { id: 'r4', name: 'Shrimp Taco Bowls' },
    ]
    expect(recipesMatchingIdeas('Tacos one night, something with salmon', recipes)).toEqual(['r1', 'r2', 'r4'])
    // Filler words alone match nothing
    expect(recipesMatchingIdeas('something nice for dinner this week', recipes)).toEqual([])
    expect(recipesMatchingIdeas('', recipes)).toEqual([])
    expect(recipesMatchingIdeas('tacos', recipes, 1)).toEqual(['r1'])
  })
})
