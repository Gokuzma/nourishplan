import { describe, it, expect } from 'vitest'
import { fitToProtein } from '../supabase/functions/_shared/proteinFit'
import type { FitSlot } from '../supabase/functions/_shared/budgetFit'

// grams of protein and dollars per recipe; every recipe is the same calories,
// so protein per calorie follows the grams
const protein: Record<string, number> = { pasta: 10, soup: 15, chicken: 40, steak: 45, tofu: 30 }
const price: Record<string, number> = { pasta: 3, soup: 3, chicken: 8, steak: 20, tofu: 5 }

const TARGET = 60
// one member, short when the week's protein is under 90% of the target
const shortfallOf = (m: Map<string, string | null>) => {
  const total = [...m.values()].reduce((sum, id) => sum + (id ? protein[id] : 0), 0)
  return Math.max(0, 0.9 - total / TARGET)
}
const costOf = (m: Map<string, string | null>) =>
  [...m.values()].reduce((sum, id) => sum + (id ? price[id] : 0), 0)

const dinner = (key: string, recipe_id: string | null, swappable = true): FitSlot =>
  ({ key, slot_name: 'Dinner', recipe_id, swappable })

const base = {
  shortfallOf,
  poolFor: () => ['pasta', 'soup', 'chicken', 'steak', 'tofu'],
  proteinDensity: (id: string) => protein[id],
  maxUsesPerRecipe: 2,
}

describe('fitToProtein', () => {
  it('does nothing when nobody is short', () => {
    const result = fitToProtein({ ...base, slots: [dinner('0', 'chicken'), dinner('1', 'tofu')] })
    expect(result.swaps).toEqual([])
    expect(result.shortfall).toBe(0)
  })

  it('swaps in the recipe that closes the most of the gap and stops when nobody is short', () => {
    // 20 g of 60 g: one swap of pasta -> steak gives 55 g, which is over 90%
    const result = fitToProtein({ ...base, slots: [dinner('0', 'pasta'), dinner('1', 'pasta')] })
    expect(result.swaps).toEqual([{ key: '0', from: 'pasta', to: 'steak' }])
    expect(result.shortfall).toBe(0)
  })

  it('refuses a swap that takes the week over its cost limit', () => {
    // 25 g of 60 g. Steak would close the gap but takes the week to 23 dollars;
    // chicken (11 dollars) gives 55 g, which is enough
    const result = fitToProtein({
      ...base, slots: [dinner('0', 'pasta'), dinner('1', 'soup')], costOf, maxCost: 16,
    })
    expect(result.swaps).toEqual([{ key: '0', from: 'pasta', to: 'chicken' }])
    expect(costOf(result.recipeIdByKey)).toBe(11)
    expect(result.shortfall).toBe(0)
  })

  it('never touches a slot that is not swappable, and never uses a recipe more than allowed', () => {
    // 70 g of a 100 g target
    const result = fitToProtein({
      ...base,
      shortfallOf: m => Math.max(0, 0.9 - [...m.values()].reduce((sum, id) => sum + (id ? protein[id] : 0), 0) / 100),
      maxUsesPerRecipe: 1,
      slots: [dinner('0', 'pasta', false), dinner('1', 'soup'), dinner('2', 'steak')],
    })
    expect(result.recipeIdByKey.get('0')).toBe('pasta')
    // steak is already used once, so the swap takes the next richest
    expect(result.recipeIdByKey.get('1')).toBe('chicken')
  })

  it('stops, still short, when no richer recipe is left', () => {
    const result = fitToProtein({
      ...base, poolFor: () => ['pasta', 'soup'], slots: [dinner('0', 'soup'), dinner('1', 'soup')],
    })
    expect(result.swaps).toEqual([])
    expect(result.shortfall).toBeGreaterThan(0)
  })

  it('makes at most maxSwaps swaps', () => {
    const slots = Array.from({ length: 6 }, (_, i) => dinner(String(i), 'pasta'))
    const result = fitToProtein({ ...base, shortfallOf: () => 0.5, maxUsesPerRecipe: Infinity, slots, maxSwaps: 2 })
    expect(result.swaps.length).toBeLessThanOrEqual(2)
  })

  it('costs a week only for a swap it would make', () => {
    let costings = 0
    const fit = fitToProtein({
      ...base,
      slots: [dinner('0', 'pasta'), dinner('1', 'pasta')],
      costOf: m => { costings++; return costOf(m) },
      maxCost: 100,
    })
    expect(fit.shortfall).toBe(0)
    // The richest is tried first in each round; the poorer ones are never costed
    expect(costings).toBeLessThanOrEqual(fit.swaps.length * 2)
  })

  it('stops with what it has when it is out of time', () => {
    const fit = fitToProtein({ ...base, slots: [dinner('0', 'pasta')], outOfTime: () => true })
    expect(fit.swaps).toEqual([])
    expect(fit.recipeIdByKey.get('0')).toBe('pasta')
  })
})
