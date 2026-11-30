import { describe, it, expect } from 'vitest'
import { fitToBudget, keepingRecipes, type FitSlot } from '../supabase/functions/_shared/budgetFit'

const prices: Record<string, number> = { steak: 12, pasta: 4, beans: 2, soup: 3, toast: 1 }

const sumCost = (m: Map<string, string | null>) =>
  [...m.values()].reduce((total, id) => total + (id ? prices[id] : 0), 0)

const dinner = (key: string, recipe_id: string | null, swappable = true): FitSlot =>
  ({ key, slot_name: 'Dinner', recipe_id, swappable })

const allRecipes = () => ['steak', 'pasta', 'beans', 'soup']

describe('fitToBudget', () => {
  it('does nothing when the week is already under budget', () => {
    const result = fitToBudget({
      slots: [dinner('0|Dinner', 'pasta'), dinner('1|Dinner', 'beans')],
      budget: 10, costOf: sumCost, poolFor: allRecipes, maxUsesPerRecipe: Infinity,
    })
    expect(result.swaps).toEqual([])
    expect(result.fits).toBe(true)
    expect(result.cost).toBe(6)
  })

  it('makes the biggest saving first and stops as soon as the week fits', () => {
    const result = fitToBudget({
      slots: [dinner('0|Dinner', 'steak'), dinner('1|Dinner', 'pasta'), dinner('2|Dinner', 'soup')],
      budget: 12, costOf: sumCost, poolFor: allRecipes, maxUsesPerRecipe: Infinity,
    })
    expect(result.swaps).toHaveLength(1)
    expect(result.swaps[0]).toEqual({ key: '0|Dinner', from: 'steak', to: 'beans', saved: 10 })
    expect(result.cost).toBe(9)
    expect(result.fits).toBe(true)
  })

  it('never changes a slot that is not swappable, even the most expensive one', () => {
    const result = fitToBudget({
      slots: [dinner('0|Dinner', 'steak', false), dinner('1|Dinner', 'pasta')],
      budget: 10, costOf: sumCost, poolFor: allRecipes, maxUsesPerRecipe: Infinity,
    })
    expect(result.recipeIdByKey.get('0|Dinner')).toBe('steak')
    expect(result.recipeIdByKey.get('1|Dinner')).toBe('beans')
    expect(result.fits).toBe(false)
  })

  it('respects the cap on uses of a replacement recipe', () => {
    const result = fitToBudget({
      slots: [dinner('0|Dinner', 'steak'), dinner('1|Dinner', 'beans'), dinner('2|Dinner', 'beans')],
      budget: 5, costOf: sumCost, poolFor: () => ['beans', 'pasta'], maxUsesPerRecipe: 2,
    })
    expect(result.recipeIdByKey.get('0|Dinner')).toBe('pasta')
    expect(result.swaps[0].to).toBe('pasta')
  })

  it('makes no swaps and reports no fit when nothing cheaper exists', () => {
    const result = fitToBudget({
      slots: [dinner('0|Dinner', 'toast'), dinner('1|Dinner', 'toast')],
      budget: 1, costOf: sumCost, poolFor: allRecipes, maxUsesPerRecipe: Infinity,
    })
    expect(result.swaps).toEqual([])
    expect(result.fits).toBe(false)
    expect(result.cost).toBe(2)
  })

  it('makes only swaps that save at least minSaving, even with the target far below', () => {
    const result = fitToBudget({
      slots: [dinner('0|Dinner', 'steak'), dinner('1|Dinner', 'pasta')],
      budget: 0, costOf: sumCost, poolFor: allRecipes, maxUsesPerRecipe: Infinity, minSaving: 2.5,
    })
    // steak -> beans saves 10; pasta -> beans would save only 2
    expect(result.swaps.map(s => s.from)).toEqual(['steak'])
  })

  it('never takes a swap the cost function prices as out of reach', () => {
    const result = fitToBudget({
      slots: [dinner('0|Dinner', 'steak')],
      budget: 0,
      costOf: recipeIdByKey => ([...recipeIdByKey.values()].includes('beans') ? Number.POSITIVE_INFINITY : sumCost(recipeIdByKey)),
      poolFor: () => ['beans'], maxUsesPerRecipe: Infinity,
    })
    expect(result.swaps).toEqual([])
  })

  it('stops at maxSwaps', () => {
    const result = fitToBudget({
      slots: [dinner('0|Dinner', 'steak'), dinner('1|Dinner', 'steak'), dinner('2|Dinner', 'steak')],
      budget: 3, costOf: sumCost, poolFor: allRecipes, maxUsesPerRecipe: Infinity, maxSwaps: 2,
    })
    expect(result.swaps).toHaveLength(2)
    expect(result.fits).toBe(false)
  })

  it('never applies a swap that raises the cost', () => {
    const result = fitToBudget({
      slots: [dinner('0|Dinner', 'beans')],
      budget: 1, costOf: sumCost, poolFor: () => ['steak', 'pasta'], maxUsesPerRecipe: Infinity,
    })
    expect(result.swaps).toEqual([])
    expect(result.recipeIdByKey.get('0|Dinner')).toBe('beans')
  })

  it('tries only the cheapest candidatesPerSlot entries, ordered by standalone cost', () => {
    const result = fitToBudget({
      slots: [dinner('0|Dinner', 'steak')],
      budget: 1, costOf: sumCost, poolFor: () => ['pasta', 'soup', 'beans', 'toast'], maxUsesPerRecipe: Infinity,
      candidatesPerSlot: 1, standaloneCost: (id) => prices[id],
    })
    expect(result.swaps[0].to).toBe('toast')
  })

  it('does not change the slots it was given', () => {
    const slots = [dinner('0|Dinner', 'steak')]
    fitToBudget({ slots, budget: 1, costOf: sumCost, poolFor: allRecipes, maxUsesPerRecipe: Infinity })
    expect(slots[0].recipe_id).toBe('steak')
  })

  it('gives the same answer twice', () => {
    const run = () => fitToBudget({
      slots: [dinner('0|Dinner', 'steak'), dinner('1|Dinner', 'steak'), dinner('2|Dinner', 'pasta')],
      budget: 6, costOf: sumCost, poolFor: allRecipes, maxUsesPerRecipe: 2,
    })
    const first = run()
    const second = run()
    expect(second.swaps).toEqual(first.swaps)
    expect([...second.recipeIdByKey]).toEqual([...first.recipeIdByKey])
    expect(second.cost).toBe(first.cost)
  })
})

describe('keepingRecipes', () => {
  it('leaves a favourite where it is while cheaper swaps are made around it', () => {
    const slots = [dinner('0|Dinner', 'steak'), dinner('1|Dinner', 'pasta'), dinner('2|Dinner', 'soup')]
    const result = fitToBudget({
      slots: keepingRecipes(slots, new Set(['steak'])),
      budget: 0, costOf: sumCost, poolFor: allRecipes, maxUsesPerRecipe: Infinity, minSaving: 1.5,
    })
    expect(result.recipeIdByKey.get('0|Dinner')).toBe('steak')
    expect(result.swaps.map(swap => swap.from)).toEqual(['pasta'])
  })

  it('does not unlock a slot that was already fixed', () => {
    const kept = keepingRecipes([dinner('0|Dinner', 'pasta', false), dinner('1|Dinner', null)], new Set(['steak']))
    expect(kept.map(slot => slot.swappable)).toEqual([false, true])
  })
})
