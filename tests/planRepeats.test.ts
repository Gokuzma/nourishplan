import { describe, it, expect } from 'vitest'
import { capRepeats, recipePreference, type PlannedSlot } from '../supabase/functions/_shared/planRepeats'
import { fitToBudget } from '../supabase/functions/_shared/budgetFit'
import { fitToProtein } from '../supabase/functions/_shared/proteinFit'
import { fillEatSlots, slotKey } from '../supabase/functions/_shared/eatSlotFill'

const slot = (day_index: number, slot_name: string, recipe_id: string, extra: Partial<PlannedSlot> = {}): PlannedSlot =>
  ({ key: `${day_index}|${slot_name}`, day_index, slot_name, recipe_id, eatsLeftovers: false, keep: false, ...extra })
const cap = (slots: PlannedSlot[], pool: string[], usedElsewhere = new Map<string, number>()) =>
  capRepeats({ slots, usedElsewhere, poolFor: () => pool, preference: (id) => -pool.indexOf(id) })

describe('capRepeats', () => {
  it('cooks a dinner once a week and swaps the later one', () => {
    expect(cap([slot(5, 'Dinner', 'paneer'), slot(6, 'Dinner', 'paneer')], ['paneer', 'curry']))
      .toEqual([{ key: '6|Dinner', from: 'paneer', to: 'curry' }])
  })
  it('counts a locked meal of the same recipe', () => {
    expect(cap([slot(1, 'Dinner', 'sliders')], ['sliders', 'pasta'], new Map([['sliders', 1]])))
      .toEqual([{ key: '1|Dinner', from: 'sliders', to: 'pasta' }])
  })
  it('lets leftovers and a breakfast come back once', () => {
    expect(cap([slot(5, 'Dinner', 'paneer'), slot(6, 'Lunch', 'paneer', { eatsLeftovers: true })], ['x'])).toEqual([])
    expect(cap([slot(1, 'Breakfast', 'eggs'), slot(3, 'Breakfast', 'eggs')], ['x'])).toEqual([])
    expect(cap([slot(1, 'Breakfast', 'eggs'), slot(3, 'Breakfast', 'eggs'), slot(4, 'Breakfast', 'eggs')], ['x'])).toHaveLength(1)
  })
  it('never displaces a kept meal, brings in no second repeat, and keeps a repeat over an empty slot', () => {
    expect(cap([slot(1, 'Dinner', 'soup'), slot(4, 'Dinner', 'soup', { keep: true })], ['curry'])).toEqual([{ key: '1|Dinner', from: 'soup', to: 'curry' }])
    expect(cap([slot(1, 'Dinner', 'a'), slot(2, 'Dinner', 'a'), slot(3, 'Dinner', 'a')], ['b'])).toHaveLength(1)
  })
})

describe('recipePreference', () => {
  const of = (tier_hint: 'favorite' | 'liked' | 'novel', last_cooked_date: string | null) => recipePreference({ id: 'r', tier_hint, last_cooked_date }, '2026-12-28')
  it('puts a favourite ahead, but not one cooked in the last two weeks', () => {
    expect(of('favorite', '2026-10-01')).toBeGreaterThan(of('novel', null))
    expect(of('favorite', '2026-12-20')).toBeLessThan(of('novel', null))
  })
})

describe('fitToBudget with a preference', () => {
  const cost: Record<string, number> = { dear: 20, cheapest: 1, good: 3, used: 0 }
  const run = (budget: number, extra = {}) => fitToBudget({
    slots: [{ key: 'a', slot_name: 'Dinner', recipe_id: 'dear', swappable: true }, { key: 'b', slot_name: 'Dinner', recipe_id: 'used', swappable: false }],
    budget, maxUsesPerRecipe: 2, poolFor: () => ['cheapest', 'good', 'used'],
    costOf: (week) => [...week.values()].reduce((sum, id) => sum + cost[id ?? ''], 0),
    avoidRepeats: true, preference: (id) => (id === 'good' ? 1 : 0), ...extra,
  })
  it('takes the better meal among those that fit, not the cheapest', () => {
    expect(run(10).swaps.map((s) => s.to)).toEqual(['good'])
  })
  it('takes the cheaper one when only that fits', () => {
    expect(run(2).recipeIdByKey.get('a')).toBe('cheapest')
  })
  it('does not bring in a recipe the week or a locked meal already has', () => {
    expect(run(2).swaps.map((s) => s.to)).not.toContain('used')
    expect(run(10, { usedElsewhere: new Map([['good', 1]]) }).swaps.map((s) => s.to)).toEqual(['cheapest'])
  })
})

describe('leftovers at the table', () => {
  it('serves one dinner twice at most, unless it is a batch', () => {
    const week = (status: string) => [
      { day_index: 0, slot_name: 'Dinner', status, recipe_id: 'soup', eaters: 1 },
      { day_index: 1, slot_name: 'Lunch', status: 'consume', recipe_id: 'x', eaters: 1 },
      { day_index: 2, slot_name: 'Lunch', status: 'consume', recipe_id: 'y', eaters: 1 },
    ].map((s, i) => (i === 0 ? { ...s, eaters: 4 } : s))
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    const cooked = fillEatSlots(week('prep'), [], days, () => false).fills
    expect(cooked.get(slotKey(1, 'Lunch'))?.fill_source).toBe('leftover')
    expect(cooked.get(slotKey(2, 'Lunch'))?.fill_source).toBe('make_ahead')
    expect(fillEatSlots(week('batch'), [], days, () => false).fills.get(slotKey(2, 'Lunch'))?.fill_source).toBe('leftover')
  })
})

describe('fitToProtein with avoidRepeats', () => {
  it('never cooks a dinner a second time for its protein, but a breakfast may come back', () => {
    const run = (slot_name: string) => fitToProtein({
      slots: [{ key: 'a', slot_name, recipe_id: 'light', swappable: true }, { key: 'b', slot_name, recipe_id: 'rich', swappable: true }],
      shortfallOf: (week) => (week.get('a') === 'rich' ? 0 : 0.3),
      poolFor: () => ['light', 'rich'],
      proteinDensity: (id) => (id === 'rich' ? 1 : 0),
      maxUsesPerRecipe: 2,
      avoidRepeats: true,
    }).swaps
    expect(run('Dinner')).toEqual([])
    expect(run('Breakfast')).toHaveLength(1)
  })
})
