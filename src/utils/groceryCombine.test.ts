import { describe, it, expect } from 'vitest'
import { addAmounts, combineItems, namesOnLine, pairsAfterCombine, splitItem, whyNotCombined } from './groceryCombine'
import type { GroceryItem } from '../types/database'

function row(overrides: Partial<GroceryItem> = {}): GroceryItem {
  return {
    id: 'row-1',
    list_id: 'list-1',
    household_id: 'hh-1',
    food_name: 'Greek yogurt',
    food_id: 'food-1',
    quantity: 400,
    unit: 'g',
    category: 'Dairy',
    category_source: 'auto',
    is_checked: false,
    checked_by: null,
    checked_at: null,
    is_manual: false,
    is_staple_restock: false,
    estimated_cost: 6,
    notes: null,
    for_recipes: ['Overnight Oats'],
    created_at: '2026-12-20T14:16:00Z',
    updated_at: '2026-12-20T14:16:00Z',
    ...overrides,
  }
}

describe('addAmounts', () => {
  it('adds like units, giving a kilogram or a litre from 1000 up', () => {
    expect(addAmounts({ quantity: 400, unit: 'g' }, { quantity: 379, unit: 'g' })).toEqual({ quantity: 779, unit: 'g' })
    expect(addAmounts({ quantity: 600, unit: 'g' }, { quantity: 1.5, unit: 'kg' })).toEqual({ quantity: 2.1, unit: 'kg' })
    expect(addAmounts({ quantity: 250, unit: 'ml' }, { quantity: 1, unit: 'L' })).toEqual({ quantity: 1.25, unit: 'L' })
    expect(addAmounts({ quantity: 4, unit: 'units' }, { quantity: 2, unit: null })).toEqual({ quantity: 6, unit: 'units' })
    expect(addAmounts({ quantity: 1, unit: 'can (796 ml)' }, { quantity: 2, unit: 'can (796 ml)' })).toEqual({ quantity: 3, unit: 'can (796 ml)' })
  })

  it('refuses units that cannot be added', () => {
    expect(addAmounts({ quantity: 400, unit: 'g' }, { quantity: 250, unit: 'ml' })).toBeNull()
    expect(addAmounts({ quantity: 4, unit: 'units' }, { quantity: 200, unit: 'g' })).toBeNull()
    expect(addAmounts({ quantity: 1, unit: 'can (796 ml)' }, { quantity: 194, unit: 'g' })).toBeNull()
    expect(addAmounts({ quantity: 1, unit: 'can (796 ml)' }, { quantity: 1, unit: 'can (398 ml)' })).toBeNull()
  })

  it('takes the other amount when a line has none', () => {
    expect(addAmounts({ quantity: null, unit: null }, { quantity: 379, unit: 'g' })).toEqual({ quantity: 379, unit: 'g' })
    expect(addAmounts({ quantity: 4, unit: 'units' }, { quantity: 0, unit: 'g' })).toEqual({ quantity: 4, unit: 'units' })
  })
})

describe('combineItems', () => {
  const plain = row({ id: 'row-2', food_name: 'Greek Yogurt Plain', food_id: 'food-2', quantity: 379, estimated_cost: 1.7025, for_recipes: ['Vegetarian Borscht'] })
  const other = row({ id: 'row-3', food_name: 'Plain Greek Yogurt', food_id: 'food-3', quantity: 120, estimated_cost: 7.49, for_recipes: ['Tuna Wraps', 'Overnight Oats'] })

  it('adds the amounts and costs and merges the recipes onto the line that stays', () => {
    const combined = combineItems(row(), [plain, other])
    if ('problem' in combined) throw new Error(combined.problem)
    expect(combined.patch).toMatchObject({
      quantity: 899,
      unit: 'g',
      estimated_cost: 15.19,
      for_recipes: ['Overnight Oats', 'Vegetarian Borscht', 'Tuna Wraps'],
      is_manual: false,
      notes: null,
    })
    expect(combined.patch.combined_from.rows.map(added => added.food_name)).toEqual(['Greek Yogurt Plain', 'Plain Greek Yogurt'])
  })

  it('keeps a hand-added line hand-added, with its store, whichever line stays', () => {
    const byHand = row({ id: 'row-9', food_name: 'Kirkland Greek Yogurt', is_manual: true, quantity: null, unit: null, estimated_cost: 7.49, notes: 'Added by you · Costco', for_recipes: null })
    const ontoGenerated = combineItems(row(), [byHand])
    if ('problem' in ontoGenerated) throw new Error(ontoGenerated.problem)
    expect(ontoGenerated.patch).toMatchObject({ is_manual: true, notes: 'Added by you · Costco', quantity: 400, unit: 'g', estimated_cost: 13.49, for_recipes: ['Overnight Oats'] })
    const ontoHand = combineItems(byHand, [row()])
    if ('problem' in ontoHand) throw new Error(ontoHand.problem)
    expect(ontoHand.patch).toMatchObject({ is_manual: true, notes: 'Added by you · Costco', quantity: 400, unit: 'g' })
  })

  it('never loses a tick or gives one to something not bought', () => {
    expect(combineItems(row(), [{ ...plain, is_checked: true }])).toEqual({ problem: 'Greek Yogurt Plain: Already ticked.' })
    expect(whyNotCombined(row({ is_checked: true }), plain)).toBe('Not ticked yet.')
    expect('patch' in combineItems(row({ is_checked: true }), [{ ...plain, is_checked: true }])).toBe(true)
  })

  it('only combines things still to buy, in amounts that add up', () => {
    expect(whyNotCombined(row(), { ...plain, notes: 'inventory-covered' })).toBe('Only things still to buy can be combined.')
    expect(whyNotCombined(row(), { ...plain, notes: 'removed' })).toBe('Only things still to buy can be combined.')
    expect(whyNotCombined(row({ is_checked: true, notes: 'pantry-added' }), { ...plain, is_checked: true })).toBe('Already put away in the inventory.')
    expect(combineItems(row(), [{ ...plain, quantity: 1, unit: 'can (796 ml)' }])).toEqual({ problem: 'Greek Yogurt Plain: 1 can (796 ml) cannot be added to 400 g.' })
  })

  it('splits back into the lines it was made from', () => {
    const first = combineItems(row(), [plain])
    if ('problem' in first) throw new Error(first.problem)
    // Combined again, onto another line: every line is still remembered
    const second = combineItems(other, [{ ...row(), ...first.patch }])
    if ('problem' in second) throw new Error(second.problem)
    expect(second.patch.quantity).toBe(899)
    const split = splitItem({ ...other, ...second.patch })!
    expect(split.patch).toMatchObject({ quantity: 120, unit: 'g', estimated_cost: 7.49, for_recipes: ['Tuna Wraps', 'Overnight Oats'], combined_from: null })
    expect(split.rows.map(back => [back.food_name, back.quantity, back.estimated_cost])).toEqual([
      ['Greek yogurt', 400, 6],
      ['Greek Yogurt Plain', 379, 1.7025],
    ])
    expect(split.rows.every(back => !('id' in back) && !('combined_from' in back))).toBe(true)
    expect(splitItem(row())).toBeNull()
  })
})

describe('pairsAfterCombine', () => {
  it('remembers each added name as bought with the line that stays', () => {
    expect(pairsAfterCombine([], ['Mixed Sweet Peppers, diced', 'Orange Pepper'], 'Red Bell Pepper')).toEqual({
      add: [{ name: 'Mixed Sweet Peppers, diced', same_as: 'Red Bell Pepper' }, { name: 'Orange Pepper', same_as: 'Red Bell Pepper' }],
      repoint: [],
      remove: [],
    })
  })

  it('needs no pair for names that are already the same thing to buy', () => {
    expect(pairsAfterCombine([], ['Greek Yogurt Plain', 'Plain Greek Yogurt'], 'Greek yogurt').add).toEqual([])
  })

  it('moves what was bought with an added line, and lets the line that stays keep its name', () => {
    const existing = [
      { id: 'a', name: 'Orange Pepper', same_as: 'Mixed Sweet Peppers' },
      { id: 'b', name: 'Red Bell Pepper', same_as: 'Capsicum' },
      { id: 'c', name: 'mixed sweet peppers', same_as: 'Capsicum' },
    ]
    expect(pairsAfterCombine(existing, ['Mixed Sweet Peppers'], 'Red Bell Pepper')).toEqual({
      add: [],
      repoint: [{ id: 'c', same_as: 'Red Bell Pepper' }, { id: 'a', same_as: 'Red Bell Pepper' }],
      remove: ['b'],
    })
  })
})

describe('namesOnLine', () => {
  it('lists the other names on a line once each', () => {
    const combined = combineItems(row(), [row({ id: 'row-2', food_name: 'Skyr' })])
    if ('problem' in combined) throw new Error(combined.problem)
    const pairs = [{ id: 'a', name: 'skyr', same_as: 'Greek Yogurt' }, { id: 'b', name: 'Icelandic Yogurt', same_as: 'greek yogurt, plain' }, { id: 'c', name: 'Kefir', same_as: 'Milk' }]
    expect(namesOnLine({ ...row(), ...combined.patch }, pairs)).toEqual(['Skyr', 'Icelandic Yogurt'])
    expect(namesOnLine(row(), [])).toEqual([])
  })
})
