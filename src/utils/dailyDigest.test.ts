import { describe, it, expect } from 'vitest'
import { eveningText, morningMessage, morningText, weekStartOf, type DigestSlot } from '../../supabase/functions/_shared/dailyDigest'

const slot = (slot_name: string, slot_order: number, meal_name: string | null, extra: Partial<DigestSlot> = {}): DigestSlot => ({
  slot_name, slot_order, meal_name, fill_source: null, leftover_of_day: null, is_placeholder: false, recipe_id: meal_name ? `r-${meal_name}` : null, ...extra,
})

describe('weekStartOf', () => {
  it('finds the Monday of a week that starts on Monday', () => {
    expect(weekStartOf('2026-12-02', 1)).toBe('2026-11-30')
    expect(weekStartOf('2026-11-30', 1)).toBe('2026-11-30')
    expect(weekStartOf('2026-12-06', 1)).toBe('2026-11-30')
  })
})

describe('morningText', () => {
  it('lists the day in order, with leftovers and open meals said as such', () => {
    expect(morningText([
      slot('Dinner', 3, null, { is_placeholder: true }),
      slot('Breakfast', 1, 'Oats'),
      slot('Lunch', 2, 'Curry', { fill_source: 'leftover' }),
    ])).toBe('Breakfast: Oats · Lunch: leftovers of Curry · Dinner: to decide')
  })

  it('says nothing for an empty day', () => {
    expect(morningText([slot('Breakfast', 1, null)])).toBeNull()
  })
})

describe('morningMessage', () => {
  it('says first that yesterday was never closed, on a day with nothing planned too', () => {
    expect(morningMessage('Dinner: Tacos', true)).toEqual({ title: "Today's plan", body: "Yesterday isn't closed yet.\nDinner: Tacos" })
    expect(morningMessage(null, true)?.title).toBe("Yesterday isn't closed yet")
  })

  it('is the plan alone, or nothing, when yesterday is closed', () => {
    expect(morningMessage('Dinner: Tacos', false)).toEqual({ title: "Today's plan", body: 'Dinner: Tacos' })
    expect(morningMessage(null, false)).toBeNull()
  })
})

describe('eveningText', () => {
  const base = { tomorrow: [], dayAfter: [], prepAheadRecipeIds: new Set<string>(), ingredients: [], inventory: [] }

  it('leaves out what is already made, or ticked off as done', () => {
    const input = {
      tomorrow: [slot('Breakfast', 1, 'Overnight Oats', { id: 's-oats', day_index: 4, week_start: '2026-11-30' })],
      dayAfter: [slot('Dinner', 3, 'Drumsticks', { id: 's-drum', day_index: 5, week_start: '2026-11-30' })],
      prepAheadRecipeIds: new Set(['r-Overnight Oats']),
      ingredients: [{ recipe_id: 'r-Drumsticks', ingredient_type: 'food', ingredient_id: null, ingredient_name: 'chicken drumsticks' }],
      inventory: [{ id: 'i-drum', food_id: null, food_name: 'Chicken Drumsticks', storage_location: 'freezer' }],
    }
    expect(eveningText(input)).toBe('Prep tonight: Overnight Oats. Take out of the freezer: Chicken Drumsticks.')
    expect(eveningText({ ...input, madeSlotIds: new Set(['s-oats']), doneKeys: new Set(['thaw:2026-11-30:i-drum:5']) })).toBeNull()
    // A tick for another day's meal does not count for this one
    expect(eveningText({ ...input, madeSlotIds: new Set(['s-oats']), doneKeys: new Set(['thaw:2026-11-30:i-drum:2']) })).toBe('Take out of the freezer: Chicken Drumsticks.')
  })

  it('names what to prep and what to take out of the freezer', () => {
    const text = eveningText({
      tomorrow: [slot('Breakfast', 1, 'Overnight Oats'), slot('Dinner', 3, 'Shrimp Curry')],
      dayAfter: [slot('Dinner', 3, 'Roast Chicken')],
      prepAheadRecipeIds: new Set(['r-Overnight Oats']),
      ingredients: [
        { recipe_id: 'r-Shrimp Curry', ingredient_type: 'food', ingredient_id: null, ingredient_name: 'shrimp' },
        { recipe_id: 'r-Shrimp Curry', ingredient_type: 'food', ingredient_id: null, ingredient_name: 'chicken broth' },
        { recipe_id: 'r-Roast Chicken', ingredient_type: 'food', ingredient_id: null, ingredient_name: 'chicken thighs' },
      ],
      inventory: [
        { food_id: null, food_name: 'Frozen Shrimp', storage_location: 'freezer' },
        { food_id: null, food_name: 'Chicken Thighs', storage_location: 'freezer' },
        { food_id: null, food_name: 'Chicken Nuggets', storage_location: 'freezer' },
      ],
    })
    expect(text).toBe('Prep tonight: Overnight Oats. Take out of the freezer: Frozen Shrimp, Chicken Thighs.')
  })

  it('takes out a frozen pack of leftovers that tomorrow\'s meal is', () => {
    const pack = slot('Dinner', 3, 'Salsa Verde Chicken, frozen pack', { recipe_id: null, ready_item_id: 'i-pack', id: 's-pack', day_index: 5, week_start: '2026-11-30' })
    const packs = [{ id: 'i-pack', food_id: null, food_name: 'Salsa Verde Chicken, frozen pack', storage_location: 'freezer' }]
    expect(eveningText({ ...base, tomorrow: [pack], packs })).toBe('Take out of the freezer: Salsa Verde Chicken, frozen pack.')
    expect(eveningText({ ...base, tomorrow: [pack], packs: [{ ...packs[0], storage_location: 'fridge' }] })).toBeNull()
    expect(eveningText({ ...base, tomorrow: [pack], packs, doneKeys: new Set(['thaw:2026-11-30:i-pack:5']) })).toBeNull()
  })

  it('leaves out a food that is also in the fridge, and says nothing when there is nothing to do', () => {
    expect(eveningText({
      ...base,
      tomorrow: [slot('Dinner', 3, 'Roast Chicken')],
      ingredients: [{ recipe_id: 'r-Roast Chicken', ingredient_type: 'food', ingredient_id: null, ingredient_name: 'chicken thighs' }],
      inventory: [
        { food_id: null, food_name: 'Chicken Thighs', storage_location: 'freezer' },
        { food_id: null, food_name: 'Chicken Thighs', storage_location: 'fridge' },
      ],
    })).toBeNull()
  })
})
