import { describe, it, expect } from 'vitest'
import { checkChanges, type ChangeSlot, type OfferedHouseFood, type OfferedRecipe } from '../supabase/functions/_shared/planChatChanges'

const catalogue = new Map<string, OfferedRecipe>([
  ['r-soup', { id: 'r-soup', name: 'Lentil Soup', calories: 320, protein: 18 }],
])
const house = new Map<string, OfferedHouseFood>([
  ['inv-crackers', { id: 'inv-crackers', name: 'Rice Crackers', calories: null, protein: null }],
  ['inv-bar', { id: 'inv-bar', name: 'Protein Bar', calories: 200, protein: 20 }],
])

function slot(overrides: Partial<ChangeSlot>): ChangeSlot {
  return { is_locked: false, is_placeholder: false, leftover_of_day: null, meals: null, ...overrides }
}

const slotByKey = new Map<string, ChangeSlot>([
  ['0:Snacks', slot({ meals: { name: 'Mini Hummus' } })],
  ['1:Dinner', slot({ is_locked: true, meals: { name: 'Beef Curry' } })],
  ['2:Dinner', slot({ is_placeholder: true })],
  ['3:Dinner', slot({ leftover_of_day: 2 })],
])

function check(proposed: unknown, max = 6) {
  return checkChanges(proposed, catalogue, house, slotByKey, max)
}

describe('checkChanges', () => {
  it('keeps a recipe from the catalogue, with its name and nutrition', () => {
    expect(check([{ day_index: 4, slot_name: 'Dinner', recipe_id: 'r-soup', reason: 'Lighter.' }])).toEqual([
      { day_index: 4, slot_name: 'Dinner', recipe_id: 'r-soup', recipe_name: 'Lentil Soup', calories: 320, protein: 18, current_meal: null, reason: 'Lighter.' },
    ])
  })

  it('keeps a food from the house, with its name and what it replaces', () => {
    expect(check([{ day_index: 0, slot_name: 'Snacks', inventory_item_id: 'inv-bar', reason: 'More protein.' }])).toEqual([
      { day_index: 0, slot_name: 'Snacks', inventory_item_id: 'inv-bar', item_name: 'Protein Bar', calories: 200, protein: 20, current_meal: 'Mini Hummus', reason: 'More protein.' },
    ])
  })

  it('keeps a food with no nutrition recorded, with nothing made up', () => {
    const [change] = check([{ day_index: 0, slot_name: 'Snacks', inventory_item_id: 'inv-crackers', reason: '' }])
    expect(change).toMatchObject({ inventory_item_id: 'inv-crackers', item_name: 'Rice Crackers', calories: null, protein: null })
    expect(change.recipe_id).toBeUndefined()
  })

  it('drops a change that names something the household was not offered', () => {
    expect(check([
      { day_index: 0, slot_name: 'Snacks', inventory_item_id: 'inv-someone-else', reason: '' },
      { day_index: 4, slot_name: 'Dinner', recipe_id: 'r-invented', reason: '' },
    ])).toEqual([])
  })

  it('takes an offered id for what it is, whichever of the two fields it was written in', () => {
    const kept = check([
      { day_index: 5, slot_name: 'Dinner', inventory_item_id: 'r-soup', reason: '' },
      { day_index: 6, slot_name: 'Snacks', recipe_id: 'inv-bar', reason: '' },
    ])
    expect(kept.map(change => [change.recipe_id, change.inventory_item_id])).toEqual([['r-soup', undefined], [undefined, 'inv-bar']])
  })

  it('drops a change that names both a recipe and a food, or neither', () => {
    expect(check([
      { day_index: 0, slot_name: 'Snacks', recipe_id: 'r-soup', inventory_item_id: 'inv-bar', reason: '' },
      { day_index: 4, slot_name: 'Dinner', reason: '' },
      { day_index: 5, slot_name: 'Dinner', recipe_id: 7, reason: '' },
      null,
    ])).toEqual([])
  })

  it('drops a change to a locked, open or leftovers slot, and one to a slot that does not exist', () => {
    expect(check([
      { day_index: 1, slot_name: 'Dinner', inventory_item_id: 'inv-bar', reason: '' },
      { day_index: 2, slot_name: 'Dinner', inventory_item_id: 'inv-bar', reason: '' },
      { day_index: 3, slot_name: 'Dinner', recipe_id: 'r-soup', reason: '' },
      { day_index: 7, slot_name: 'Dinner', recipe_id: 'r-soup', reason: '' },
      { day_index: 0, slot_name: 'Brunch', recipe_id: 'r-soup', reason: '' },
      { day_index: 1.5, slot_name: 'Lunch', recipe_id: 'r-soup', reason: '' },
    ])).toEqual([])
  })

  it('keeps the first change for a slot and stops at the limit', () => {
    const changes = check([
      { day_index: 0, slot_name: 'Snacks', inventory_item_id: 'inv-bar', reason: '' },
      { day_index: 0, slot_name: 'Snacks', inventory_item_id: 'inv-crackers', reason: '' },
      { day_index: 4, slot_name: 'Snacks', inventory_item_id: 'inv-crackers', reason: '' },
      { day_index: 5, slot_name: 'Snacks', inventory_item_id: 'inv-crackers', reason: '' },
    ], 2)
    expect(changes.map(change => [change.day_index, change.inventory_item_id])).toEqual([[0, 'inv-bar'], [4, 'inv-crackers']])
  })

  it('treats a reply with no list of changes as no changes, and keeps the reason to one capped line', () => {
    expect(check(undefined)).toEqual([])
    expect(check('inv-bar')).toEqual([])
    const [change] = check([{ day_index: 4, slot_name: 'Dinner', recipe_id: 'r-soup', reason: `Line one\nline two${'x'.repeat(400)}` }])
    expect(change.reason.startsWith('Line one line two')).toBe(true)
    expect(change.reason.length).toBe(240)
  })
})
