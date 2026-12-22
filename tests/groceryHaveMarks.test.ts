import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { keepsHaveMark } from '../src/utils/groceryGeneration'

const ROOT = path.resolve(__dirname, '..')
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8')

const syrup = { food_id: 'usda-1', food_name: 'Maple Syrup, 100% Pure, Grade A Amber', quantity: 13, unit: 'g' }
const trailMix = { food_id: null, food_name: 'Trail Mix, Dark Chocolatey Cranberry', quantity: 40, unit: 'g' }

describe('keepsHaveMark: "We have it" when the list is made again', () => {
  it('keeps the mark for the same food and the same amount', () => {
    expect(keepsHaveMark(syrup, [syrup, trailMix])).toBe(true)
    expect(keepsHaveMark(trailMix, [syrup, trailMix])).toBe(true)
  })

  it('knows the food by its id or by its name, whatever the capitals', () => {
    expect(keepsHaveMark({ ...syrup, food_name: 'Maple syrup' }, [syrup])).toBe(true)
    expect(keepsHaveMark({ ...trailMix, food_name: ' trail mix, dark chocolatey cranberry ' }, [trailMix])).toBe(true)
    expect(keepsHaveMark({ food_id: 'usda-2', food_name: 'Honey', quantity: 13, unit: 'g' }, [syrup])).toBe(false)
  })

  it('keeps it when the week needs less, and lists it to buy again when the week needs more', () => {
    expect(keepsHaveMark({ ...syrup, quantity: 10 }, [syrup])).toBe(true)
    expect(keepsHaveMark({ ...syrup, quantity: 60 }, [syrup])).toBe(false)
  })

  it('compares grams with kilograms and millilitres with litres', () => {
    const yogurt = { food_id: null, food_name: 'Greek Yogurt', quantity: 1.2, unit: 'kg' }
    expect(keepsHaveMark({ ...yogurt, quantity: 950, unit: 'g' }, [yogurt])).toBe(true)
    expect(keepsHaveMark({ ...yogurt, quantity: 1.5, unit: 'kg' }, [yogurt])).toBe(false)
    expect(keepsHaveMark({ food_id: null, food_name: 'Milk', quantity: 500, unit: 'ml' }, [{ food_id: null, food_name: 'Milk', quantity: 1, unit: 'L' }])).toBe(true)
  })

  it('does not guess across units that cannot be compared', () => {
    const eggs = { food_id: null, food_name: 'Eggs', quantity: 6, unit: 'units' }
    expect(keepsHaveMark({ ...eggs, quantity: 300, unit: 'g' }, [eggs])).toBe(false)
    expect(keepsHaveMark({ ...eggs, quantity: 4 }, [eggs])).toBe(true)
  })

  it('marks nothing when nothing was marked', () => {
    expect(keepsHaveMark(syrup, [])).toBe(false)
  })
})

describe('"We have it" is wired through the list', () => {
  const hook = read('src/hooks/useGenerateGroceryList.ts')
  const page = read('src/pages/GroceryPage.tsx')

  it('reads the marks before the old rows are deleted', () => {
    const readMarks = hook.indexOf(".eq('marked_have', true)")
    const deleteRows = hook.indexOf(".or('is_manual.eq.false,is_checked.eq.true')")
    expect(readMarks).toBeGreaterThan(-1)
    expect(deleteRows).toBeGreaterThan(readMarks)
  })

  it('writes a marked line under "Already have", with its mark and its cost', () => {
    expect(hook).toContain("notes: markedHave ? 'inventory-covered' : inHouseNote(item),")
    expect(hook).toContain('marked_have: markedHave,')
  })

  it('sets the mark with "We have it" and clears it with "Need it"', () => {
    expect(page).toContain("notes: 'inventory-covered', marked_have: true })")
    expect(page).toContain('notes: null, marked_have: false })')
  })
})
