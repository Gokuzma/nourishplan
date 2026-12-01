import { describe, it, expect } from 'vitest'
import { typedMealName, groupRecipesForSlot, orderHouseFoodsForSlot, type PickerHouseFood, type PickerRecipe } from './recipePicker'

function recipe(id: string, name: string, meal_types: string[]): PickerRecipe {
  return { id, name, servings: 4, meal_types }
}

const RECIPES: PickerRecipe[] = [
  recipe('1', 'Avocado Toast', ['Breakfast']),
  recipe('2', 'Beef Stew', ['Dinner']),
  recipe('3', 'Cornbread', []),
  recipe('4', 'Frittata', ['Breakfast', 'Lunch']),
  recipe('5', 'Greek Salad', ['Lunch', 'Dinner']),
  recipe('6', 'Hummus', ['Snacks']),
]

describe('groupRecipesForSlot', () => {
  it('puts slot-tagged recipes first, untagged second, rest last', () => {
    const groups = groupRecipesForSlot(RECIPES, 'Breakfast', '')
    expect(groups.slotMatch.map((r) => r.id)).toEqual(['1', '4'])
    expect(groups.untagged.map((r) => r.id)).toEqual(['3'])
    expect(groups.rest.map((r) => r.id)).toEqual(['2', '5', '6'])
  })

  it('preserves incoming order within each group', () => {
    const groups = groupRecipesForSlot(RECIPES, 'Dinner', '')
    expect(groups.slotMatch.map((r) => r.id)).toEqual(['2', '5'])
  })

  it('filters by case-insensitive substring on name', () => {
    const groups = groupRecipesForSlot(RECIPES, 'Breakfast', 'TOAST')
    expect(groups.slotMatch.map((r) => r.id)).toEqual(['1'])
    expect(groups.untagged).toEqual([])
    expect(groups.rest).toEqual([])
  })

  it('matches query across all groups', () => {
    const groups = groupRecipesForSlot(RECIPES, 'Breakfast', 'e')
    expect(groups.slotMatch.map((r) => r.id)).toEqual([])
    expect(groups.untagged.map((r) => r.id)).toEqual(['3'])
    expect(groups.rest.map((r) => r.id)).toEqual(['2', '5'])
  })

  it("treats slot 'Snack' as 'Snacks'", () => {
    const groups = groupRecipesForSlot(RECIPES, 'Snack', '')
    expect(groups.slotMatch.map((r) => r.id)).toEqual(['6'])
  })

  it('handles null meal_types as untagged', () => {
    const groups = groupRecipesForSlot(
      [{ id: 'x', name: 'Mystery', servings: 2, meal_types: null as unknown as string[] }],
      'Lunch',
      '',
    )
    expect(groups.untagged.map((r) => r.id)).toEqual(['x'])
  })
})

describe('typedMealName', () => {
  it('capitalises each word and collapses spaces', () => {
    expect(typedMealName('  ham   sandwich ')).toBe('Ham Sandwich')
  })

  it('keeps capitals the user typed and cuts at 80 characters', () => {
    expect(typedMealName('PB&J on rye')).toBe('PB&J On Rye')
    expect(typedMealName('a'.repeat(120))).toHaveLength(80)
  })
})

describe('orderHouseFoodsForSlot', () => {
  const FOODS: PickerHouseFood[] = [
    { id: 'burrito', name: 'Breakfast Burritos', kind: 'ready meal', slots: ['Breakfast'] },
    { id: 'crackers', name: 'Rice Crackers', kind: 'snack', slots: ['Snacks'] },
    { id: 'pizza', name: 'Frozen Pizza', kind: 'ready meal', slots: ['Lunch', 'Dinner'] },
    { id: 'bar', name: 'Protein Bar', kind: 'snack', slots: ['Snacks'] },
  ]

  it('lists snacks first for a Snacks slot, then the rest', () => {
    expect(orderHouseFoodsForSlot(FOODS, 'Snacks', '').map((f) => f.id)).toEqual(['crackers', 'bar', 'burrito', 'pizza'])
    expect(orderHouseFoodsForSlot(FOODS, 'Snack', '').map((f) => f.id)).toEqual(['crackers', 'bar', 'burrito', 'pizza'])
  })

  it('lists a ready meal kept for snacks after the snacks and before the rest', () => {
    const hummus: PickerHouseFood = { id: 'hummus', name: 'Mini Hummus', kind: 'ready meal', slots: ['Snacks'] }
    expect(orderHouseFoodsForSlot([hummus, ...FOODS], 'Snacks', '').map((f) => f.id)).toEqual(['crackers', 'bar', 'hummus', 'burrito', 'pizza'])
  })

  it('lists ready meals for the slot first for any other slot, then the rest', () => {
    expect(orderHouseFoodsForSlot(FOODS, 'Dinner', '').map((f) => f.id)).toEqual(['pizza', 'burrito', 'crackers', 'bar'])
    expect(orderHouseFoodsForSlot(FOODS, 'Breakfast', '').map((f) => f.id)).toEqual(['burrito', 'crackers', 'pizza', 'bar'])
  })

  it('filters by case-insensitive substring', () => {
    expect(orderHouseFoodsForSlot(FOODS, 'Dinner', '  PRO ').map((f) => f.id)).toEqual(['bar'])
    expect(orderHouseFoodsForSlot(FOODS, 'Dinner', 'zzz')).toEqual([])
  })
})
