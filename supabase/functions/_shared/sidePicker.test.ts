import { describe, it, expect } from 'vitest'
import { pairsWith, pickSides, sideMacrosPerServing, type SideOption, type SideSlot } from './sidePicker'

const rice: SideOption = { id: 'rice', name: 'Steamed White Rice', kind: 'carb', buyCostPerServing: 0.3 }
const potatoes: SideOption = { id: 'potatoes', name: 'Baked Potatoes', kind: 'carb', buyCostPerServing: 0.4 }
const bread: SideOption = { id: 'bread', name: 'Garlic Bread', kind: 'carb', buyCostPerServing: 0.8 }
const broccoli: SideOption = { id: 'broccoli', name: 'Steamed Broccoli', kind: 'veggie', buyCostPerServing: 0.5 }
const salad: SideOption = { id: 'salad', name: 'Green Side Salad', kind: 'veggie', buyCostPerServing: 0.6 }
const options = [rice, potatoes, bread, broccoli, salad]

const slot = (dayIndex: number, mainName: string, need: SideSlot['need'], extra: Partial<SideSlot> = {}): SideSlot => ({
  key: `${dayIndex}|Dinner`, dayIndex, slotOrder: 2, mainName, need, ...extra,
})

describe('pairsWith', () => {
  it('pairs rice with curries and bread with soups', () => {
    expect(pairsWith('Steamed White Rice', 'Thai Red Curry Chicken')).toBe(true)
    expect(pairsWith('Garlic Bread', 'Beef and Barley Soup')).toBe(true)
    expect(pairsWith('Baked Potatoes', 'Grilled Steak')).toBe(true)
  })

  it('does not pair what does not go together', () => {
    expect(pairsWith('Steamed White Rice', 'Beef and Barley Soup')).toBe(false)
    expect(pairsWith('Garlic Bread', 'Chicken Stir Fry')).toBe(false)
  })
})

describe('pickSides', () => {
  it('gives each meal the kinds it needs and nothing to one that needs none', () => {
    const picked = pickSides([
      slot(0, 'Chicken Thighs', 'carb'),
      slot(1, 'Pork Tenderloin', 'veggie'),
      slot(2, 'Shepherd Pie', 'both'),
      slot(3, 'Lasagna', 'none'),
      slot(4, 'Tacos', null),
    ], options)
    expect(picked.get('0|Dinner')?.map((s) => s.kind)).toEqual(['carb'])
    expect(picked.get('1|Dinner')?.map((s) => s.kind)).toEqual(['veggie'])
    expect(picked.get('2|Dinner')?.map((s) => s.kind)).toEqual(['carb', 'veggie'])
    expect(picked.has('3|Dinner')).toBe(false)
    expect(picked.has('4|Dinner')).toBe(false)
  })

  it('pairs the side with the dish even when another costs less', () => {
    const picked = pickSides([slot(0, 'Split Pea Soup', 'carb')], options)
    expect(picked.get('0|Dinner')?.[0].id).toBe('bread')
  })

  it('takes what costs least to buy when nothing pairs', () => {
    const picked = pickSides([slot(0, 'Chicken Thighs', 'carb')], options)
    expect(picked.get('0|Dinner')?.[0].id).toBe('rice')
  })

  it('varies the sides through the week', () => {
    const picked = pickSides([0, 1, 2, 3].map((day) => slot(day, 'Chicken Thighs', 'carb')), options)
    const ids = [0, 1, 2, 3].map((day) => picked.get(`${day}|Dinner`)?.[0].id)
    for (let day = 1; day < ids.length; day++) expect(ids[day]).not.toBe(ids[day - 1])
    expect(new Set(ids).size).toBeGreaterThan(1)
  })

  it('gives leftovers the side the meal was cooked with', () => {
    const picked = pickSides([
      slot(0, 'Thai Red Curry Chicken', 'carb'),
      { key: '1|Lunch', dayIndex: 1, slotOrder: 1, mainName: 'Thai Red Curry Chicken', need: 'carb', leftoverOf: '0|Dinner' },
    ], options)
    expect(picked.get('1|Lunch')).toEqual(picked.get('0|Dinner'))
    expect(picked.get('0|Dinner')?.[0].id).toBe('rice')
  })

  it('adds nothing of a kind the household has no recipe for', () => {
    const picked = pickSides([slot(0, 'Shepherd Pie', 'both')], [broccoli])
    expect(picked.get('0|Dinner')?.map((s) => s.id)).toEqual(['broccoli'])
    expect(pickSides([slot(0, 'Chicken', 'carb')], []).size).toBe(0)
  })
})

describe('sideMacrosPerServing', () => {
  it('adds up the ingredients and divides by the servings', () => {
    const macros = sideMacrosPerServing([
      { quantity_grams: 400, calories_per_100g: 130, protein_per_100g: 2.7, fat_per_100g: 0.3, carbs_per_100g: 28 },
    ], 4)
    expect(macros).toEqual({ calories: 130, protein_g: 2.7, carbs_g: 28, fat_g: 0.3 })
  })
})
