import { describe, it, expect } from 'vitest'
import { NO_SERVING, typedLabel, applyReadLabel, labelOf, servingTextFrom, labelPreviewRows, labelTyped } from './labelFields'

describe('typedLabel', () => {
  it('keeps a serving typed in another unit as g or ml', () => {
    const fields = typedLabel({ ...NO_SERVING, size: '2', sizeUnit: 'fl oz', calories: '120' }, {}, { counted: false, packSize: null })
    expect(fields.serving_grams).toBe(59.14)
    expect(fields.serving_unit).toBe('ml')
    expect(fields.servings_per_unit).toBeNull()
  })

  it('works out the servings in a package from the package and serving sizes', () => {
    const fields = typedLabel({ ...NO_SERVING, size: '85', calories: '310' }, {}, { counted: true, packSize: 2000 })
    expect(fields.servings_per_unit).toBe(23.53)
  })

  it('keeps only the minerals that were typed', () => {
    const fields = typedLabel({ ...NO_SERVING, calories: '15' }, { potassium: '225', iron: '' }, { counted: false, packSize: null })
    expect(fields.serving_micronutrients).toEqual({ potassium: 225 })
  })
})

describe('applyReadLabel', () => {
  it('fills what the picture showed and leaves the rest as it was', () => {
    const { serving, micros } = applyReadLabel({ ...NO_SERVING, fiber: '3' }, {}, {
      serving_description: '1 tbsp', serving_size: 5, serving_unit: 'g', calories: 15, fat_g: 0.5, fiber_g: null, iron_mg: 1.5,
    })
    expect(serving.label).toBe('1 tbsp')
    expect(serving.size).toBe('5')
    expect(serving.calories).toBe('15')
    expect(serving.fiber).toBe('3')
    expect(micros).toEqual({ iron: '1.5' })
  })
})

describe('labelOf', () => {
  it('carries nothing from a row with no calories', () => {
    expect(labelOf({ serving_grams: 85 })).toBeNull()
  })

  it('reads numbers stored as text', () => {
    const label = labelOf({ serving_calories: '310', serving_grams: '85', serving_unit: 'g', serving_micronutrients: { iron: 1.25 } })
    expect(label?.serving_calories).toBe(310)
    expect(label?.serving_grams).toBe(85)
    expect(label?.serving_micronutrients).toEqual({ iron: 1.25 })
  })
})

describe('the form round trip', () => {
  it('fills the boxes from a saved label and gives the same label back', () => {
    const saved = { serving_description: '2 tbsp', serving_unit: 'ml' as const, serving_grams: 30, servings_per_unit: null, serving_calories: 120, serving_protein_g: 1, serving_carbs_g: 2, serving_fat_g: 12, serving_fiber_g: 0, serving_sugar_g: 1, serving_sodium_mg: 230 }
    const serving = servingTextFrom(saved, 'g', false)
    expect(labelTyped(serving, {})).toBe(true)
    const back = typedLabel(serving, {}, { counted: false, packSize: null })
    expect(back.serving_grams).toBe(30)
    expect(back.serving_unit).toBe('ml')
    expect(back.serving_sodium_mg).toBe(230)
    expect(labelPreviewRows(back, 'g')?.[1][0]).toBe('Per 100 ml')
  })
})
