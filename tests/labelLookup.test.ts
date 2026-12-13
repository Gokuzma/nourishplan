import { describe, expect, it } from 'vitest'
import { isSameFood, labelAddsUp, labelColumns, parseLookupReply, type Label } from '../supabase/functions/_shared/labelLookup'

const trailMix: Label = {
  serving_amount: 50, serving_unit: 'g', serving_description: '1/3 cup (50 g)',
  calories: 260, fat_g: 17, carbs_g: 23, fiber_g: 4, sugar_g: 18, protein_g: 8, sodium_mg: 20,
  potassium_mg: 225, calcium_mg: 30, iron_mg: 1,
}

describe('parseLookupReply', () => {
  it('reads the last JSON object after the search text', () => {
    const text = 'I found the label on the Bassé site.\n{"kind": "label", "source": "https://bassenuts.com/x", "serving_amount": 50, "serving_unit": "g", "serving_description": "1/3 cup (50 g)", "calories": 260, "fat_g": 17, "carbs_g": 23, "fiber_g": 4, "sugar_g": 18, "protein_g": 8, "sodium_mg": 20, "potassium_mg": 225, "calcium_mg": 30, "iron_mg": 1}'
    const result = parseLookupReply(text)
    expect(result?.kind).toBe('label')
    expect(result?.source).toBe('https://bassenuts.com/x')
    expect(result?.label.calories).toBe(260)
    expect(result?.label.iron_mg).toBe(1)
  })

  it('refuses a reply whose calories do not match its macros', () => {
    // Ryvita read with its carbs missing: 80 kcal from 2 g of fat and protein
    const text = '{"kind": "label", "source": "x", "serving_amount": 22, "serving_unit": "g", "serving_description": "2 slices", "calories": 80, "fat_g": 0.5, "carbs_g": 0, "fiber_g": 4, "sugar_g": 0, "protein_g": 3, "sodium_mg": 100}'
    expect(parseLookupReply(text)).toBeNull()
  })

  it('refuses a reply without a serving or calories, or without JSON', () => {
    expect(parseLookupReply('{"kind": "label", "calories": 100}')).toBeNull()
    expect(parseLookupReply('No label found.')).toBeNull()
  })

  it('keeps an estimate marked as one', () => {
    const text = '{"kind": "estimate", "source": "typical homemade apple butter", "serving_amount": 15, "serving_unit": "g", "serving_description": "1 tbsp", "calories": 25, "fat_g": 0, "carbs_g": 6.5, "fiber_g": 0.3, "sugar_g": 5, "protein_g": 0, "sodium_mg": 0}'
    expect(parseLookupReply(text)?.kind).toBe('estimate')
  })
})

describe('labelAddsUp', () => {
  it('accepts a real label and near-zero foods', () => {
    expect(labelAddsUp(trailMix)).toBe(true)
    expect(labelAddsUp({ ...trailMix, calories: 0, fat_g: 0, carbs_g: 0, protein_g: 0 })).toBe(true)
  })
})

describe('labelColumns', () => {
  it('scales the label to the serving the household already counts', () => {
    const columns = labelColumns({ serving_grams: 100, serving_unit: 'g', serving_description: '2/3 cup' }, trailMix)
    expect(columns.serving_grams).toBe(100)
    expect(columns.serving_description).toBe('2/3 cup')
    expect(columns.serving_calories).toBe(520)
    expect(columns.serving_protein_g).toBe(16)
    expect(columns.micros).toEqual({ potassium: 450, calcium: 60, iron: 2 })
  })

  it("uses the label's own serving when the item has none", () => {
    const columns = labelColumns({ serving_grams: null, serving_unit: null, serving_description: null }, trailMix)
    expect(columns.serving_grams).toBe(50)
    expect(columns.serving_unit).toBe('g')
    expect(columns.serving_description).toBe('1/3 cup (50 g)')
    expect(columns.serving_calories).toBe(260)
  })
})

describe('isSameFood', () => {
  it('matches the same name and brand, ignoring case and punctuation', () => {
    expect(isSameFood({ food_name: "Toasted Oat O's", brand: null }, { food_name: 'toasted oat os', brand: '' })).toBe(true)
    expect(isSameFood({ food_name: 'Granola', brand: 'PC' }, { food_name: 'Granola', brand: 'Quaker' })).toBe(false)
  })
})
