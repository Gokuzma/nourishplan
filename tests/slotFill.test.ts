import { describe, it, expect } from 'vitest'
import { slotFillLabels } from '../src/utils/slotFill'
import { barcodeServingNutrition } from '../src/utils/barcodeLookup'
import { sanitizeReadyMealFields } from '../supabase/functions/_shared/readyMeal'

describe('slotFillLabels', () => {
  it('labels leftovers with where they came from', () => {
    expect(slotFillLabels({ fill_source: 'leftover', fill_note: 'from Mon dinner', extra_portions: 0 }))
      .toEqual([{ text: 'Leftovers · Mon dinner', tooltip: 'Leftovers from Mon dinner' }])
  })
  it('labels a ready meal with its storage place', () => {
    expect(slotFillLabels({ fill_source: 'ready_meal', fill_note: 'Freezer · uses 4 of 4', extra_portions: 0 })[0])
      .toEqual({ text: 'From freezer', tooltip: 'Ready meal from inventory — uses 4 of 4 servings' })
  })
  it('labels make-ahead and extra portions; nothing for an ordinary slot', () => {
    expect(slotFillLabels({ fill_source: 'make_ahead', fill_note: 'prep ahead', extra_portions: 0 })[0].text).toBe('Make ahead')
    expect(slotFillLabels({ fill_source: null, fill_note: null, extra_portions: 2 })).toEqual([
      { text: '+2 portions', tooltip: 'Cook 2 extra portions for leftovers later this week' },
    ])
    expect(slotFillLabels({ fill_source: null, fill_note: null, extra_portions: 0 })).toEqual([])
  })
  it('says how many servings a meal makes for the freezer', () => {
    const plain = { fill_source: null, fill_note: null, extra_portions: 0 }
    expect(slotFillLabels({ ...plain, freezer_portions: 4 })).toEqual([
      { text: '+4 servings for the freezer', tooltip: 'Cook 4 extra servings to put in the freezer. The grocery list buys for them.' },
    ])
    expect(slotFillLabels({ ...plain, freezer_portions: 1 })[0].text).toBe('+1 serving for the freezer')
    expect(slotFillLabels({ ...plain, freezer_portions: 0 })).toEqual([])
    // Next to the leftovers note, not in place of it
    expect(slotFillLabels({ ...plain, extra_portions: 2, freezer_portions: 4 }).map(l => l.text))
      .toEqual(['+2 portions', '+4 servings for the freezer'])
  })
  it('names the later meals that eat a meal as leftovers', () => {
    const plain = { fill_source: null, fill_note: null, extra_portions: 0 }
    expect(slotFillLabels({ ...plain, leftover_for: ['Tue lunch', 'Wed lunch'] })[0].text).toBe('Also Tue lunch, Wed lunch')
    expect(slotFillLabels({ ...plain, leftover_for: [] })).toEqual([])
  })
  it('says how many times to make the recipe when that is not once', () => {
    const plain = { fill_source: null, fill_note: null, extra_portions: 0 }
    expect(slotFillLabels({ ...plain, cook_scale: 2.04 })[0].text).toBe('Make ×2')
    expect(slotFillLabels({ ...plain, cook_scale: 0.62 })[0].text).toBe('Make ×0.6')
    expect(slotFillLabels({ ...plain, cook_scale: 1.04 })).toEqual([])
    // Nobody eats it
    expect(slotFillLabels({ ...plain, cook_scale: 0 })).toEqual([])
  })
  it('labels what someone eating away takes with them, next to the home meal', () => {
    const base = { fill_source: null, fill_note: null, extra_portions: 0 }
    expect(slotFillLabels({ ...base, packed_source: 'leftover', packed_for: 'Greg', packed_note: 'Beef Chili · from Tue dinner' }))
      .toEqual([{ text: 'Greg: Tue dinner leftovers', tooltip: 'Greg takes leftovers of Beef Chili from Tue dinner' }])
    expect(slotFillLabels({ ...base, packed_source: 'ready_meal', packed_for: 'Greg', packed_note: 'Mexican Beef Rice · Freezer' }))
      .toEqual([{ text: 'Greg: from freezer', tooltip: 'Greg takes Mexican Beef Rice from the freezer' }])
    expect(slotFillLabels({ ...base, packed_source: 'none', packed_for: 'Greg', packed_note: null })[0].text).toBe('Greg: nothing to pack')
    // No name stored: still says what to take
    expect(slotFillLabels({ ...base, packed_source: 'leftover', packed_for: null, packed_note: 'Beef Chili · from Tue dinner' })[0])
      .toEqual({ text: 'Packed: Tue dinner leftovers', tooltip: 'Take leftovers of Beef Chili from Tue dinner' })
  })
})

describe('barcodeServingNutrition', () => {
  const product = { food_name: 'Burrito', brand: '', calories: 200, protein: 8, fat: 7, carbs: 25, serving_size: '1 burrito (142 g)', barcode: '1' }
  it('scales per-100g values to the stated serving', () => {
    expect(barcodeServingNutrition(product)).toEqual({ serving_calories: 284, serving_protein_g: 11.4, serving_carbs_g: 35.5, serving_fat_g: 9.9 })
  })
  it('returns null without a gram serving size or calories', () => {
    expect(barcodeServingNutrition({ ...product, serving_size: '1 burrito' })).toBeNull()
    expect(barcodeServingNutrition({ ...product, calories: null })).toBeNull()
  })
})

describe('sanitizeReadyMealFields', () => {
  it('clears everything for a non-ready-meal', () => {
    expect(sanitizeReadyMealFields({ is_ready_meal: false, serving_calories: 500 })).toMatchObject({ is_ready_meal: false, serving_calories: null, ready_meal_slots: null })
  })
  it('keeps valid slots, defaults to Lunch/Dinner, and drops absurd numbers', () => {
    expect(sanitizeReadyMealFields({ is_ready_meal: true, ready_meal_slots: ['Breakfast', 'Brunch'], serving_calories: 420.44 }))
      .toMatchObject({ ready_meal_slots: ['Breakfast'], serving_calories: 420.4 })
    expect(sanitizeReadyMealFields({ is_ready_meal: true, serving_calories: -5, serving_grams: 0 }))
      .toMatchObject({ ready_meal_slots: ['Lunch', 'Dinner'], serving_calories: null, serving_grams: null })
  })

  it('shows servings set by hand in place of the plan\'s figure', () => {
    const labels = slotFillLabels({ fill_source: null, fill_note: null, extra_portions: 0, cook_scale: 1.1, cook_servings_set: 4 })
    expect(labels.map(label => label.text)).toEqual(['Make 4 servings (set)'])
  })
})
