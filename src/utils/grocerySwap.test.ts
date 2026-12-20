import { describe, it, expect } from 'vitest'
import { handRowRecipesAfterSwap, linesForListItem, listAfterSwap } from './grocerySwap'

describe('linesForListItem', () => {
  const lines = [
    { recipe_id: 'r1', ingredient_id: 'f-spinach', ingredient_name: 'baby spinach' },
    { recipe_id: 'r2', ingredient_id: 'other-id', ingredient_name: 'Baby Spinach' },
    { recipe_id: 'r2', ingredient_id: 'f-feta', ingredient_name: 'feta' },
    { recipe_id: 'r3', ingredient_id: 'f-cream', ingredient_name: 'heavy cream' },
  ]

  it('finds the line in each recipe, by food or by name', () => {
    expect(linesForListItem({ food_id: 'f-spinach', food_name: 'baby spinach' }, lines, [])).toEqual([
      { recipeId: 'r1', ingredientName: 'baby spinach' },
      { recipeId: 'r2', ingredientName: 'Baby Spinach' },
    ])
  })

  it('changes the original line when the item is itself a replacement, and skips lines already changed', () => {
    const swaps = [{ recipe_id: 'r3', ingredient_name: 'heavy cream', action: 'swap', with_name: 'Half and half' }]
    expect(linesForListItem({ food_id: null, food_name: 'half and half' }, lines, swaps)).toEqual([{ recipeId: 'r3', ingredientName: 'heavy cream' }])
    expect(linesForListItem({ food_id: 'f-cream', food_name: 'heavy cream' }, lines, swaps)).toEqual([])
  })

  it('finds every name on a line that stands for several', () => {
    const yogurts = [
      { recipe_id: 'r1', ingredient_id: 'y1', ingredient_name: 'Greek yogurt' },
      { recipe_id: 'r2', ingredient_id: 'y2', ingredient_name: 'Plain Greek Yogurt' },
      { recipe_id: 'r2', ingredient_id: 'y4', ingredient_name: 'Vanilla Greek Yogurt' },
      { recipe_id: 'r3', ingredient_id: 'y3', ingredient_name: 'Skyr' },
    ]
    const item = { food_id: 'y1', food_name: 'Greek yogurt' }
    expect(linesForListItem(item, yogurts, [])).toEqual([
      { recipeId: 'r1', ingredientName: 'Greek yogurt' },
      { recipeId: 'r2', ingredientName: 'Plain Greek Yogurt' },
    ])
    // Combined by hand, Skyr is on the line too
    expect(linesForListItem(item, yogurts, [], [{ name: 'Skyr', same_as: 'Greek Yogurt' }]).map(line => line.ingredientName)).toEqual(['Greek yogurt', 'Plain Greek Yogurt', 'Skyr'])
  })
})

describe('listAfterSwap', () => {
  const lineOf = (food: { food_name: string }) => food.food_name.trim().toLowerCase()
  const onList = (id: string, food_name: string, quantity: number | null, unit: string | null, more: Partial<{ estimated_cost: number | null; notes: string | null; is_checked: boolean; is_manual: boolean }> = {}) => ({
    id, food_id: null, food_name, quantity, unit, estimated_cost: 1 as number | null, notes: null as string | null, is_checked: false, is_manual: false, ...more,
  })
  const made = (food_name: string, quantity: number, unit: string, more: Partial<{ estimated_cost: number | null; notes: string | null }> = {}) => ({
    food_id: null, food_name, quantity, unit, estimated_cost: 2 as number | null, notes: null as string | null, ...more,
  })
  const covered = { notes: 'inventory-covered', estimated_cost: null }

  it('counts what the house has of the replacement: a covered row and the rest to buy', () => {
    const existing = [onList('beets', 'Cooked Beets', 757, 'g'), onList('rice', 'Rice', 300, 'g')]
    const fresh = [made('Red Beets, frozen', 500, 'g', covered), made('Red Beets, frozen', 257, 'g'), made('Rice', 300, 'g')]
    const changes = listAfterSwap(existing, fresh, [{ food_id: null, food_name: 'Cooked Beets' }, { food_id: null, food_name: 'Red Beets, frozen' }], lineOf)
    expect(changes.remove).toEqual(['beets'])
    expect(changes.add).toEqual([fresh[0], fresh[1]])
  })

  it('takes off every row of the food taken out, the covered one too', () => {
    const existing = [
      onList('milk-have', 'Lactose Free 2% Milk', 250, 'g', covered),
      onList('milk-buy', 'Lactose Free 2% Milk', 125, 'g'),
      onList('yogurt', 'Plain Greek Yogurt', 899, 'g', { estimated_cost: 0.56 }),
    ]
    const fresh = [made('Plain Greek Yogurt', 1.3, 'kg', { estimated_cost: 8.4 })]
    const changes = listAfterSwap(existing, fresh, [{ food_id: null, food_name: 'Lactose Free 2% Milk' }, { food_id: null, food_name: 'Plain Greek Yogurt' }], lineOf)
    expect(changes.remove.sort()).toEqual(['milk-buy', 'milk-have', 'yogurt'])
    expect(changes.add).toEqual([fresh[0]])
  })

  it('gives a line already on the list the whole amount and its cost, whatever unit the row taken out was in', () => {
    const existing = [onList('cans', 'canned diced tomatoes with green chilies', 1, 'can (796 ml)'), onList('diced', 'Diced Tomatoes', 328, 'g', { estimated_cost: 0.9 })]
    const fresh = [made('Diced Tomatoes', 703, 'g', { estimated_cost: 1.93 })]
    const changes = listAfterSwap(existing, fresh, [{ food_id: null, food_name: 'canned diced tomatoes with green chilies' }, { food_id: null, food_name: 'Diced Tomatoes' }], lineOf)
    expect(changes.remove.sort()).toEqual(['cans', 'diced'])
    expect(changes.add).toEqual([fresh[0]])
  })

  it('keeps a ticked row and asks only for the rest', () => {
    const existing = [onList('bought', 'Plain Greek Yogurt', 500, 'g', { is_checked: true })]
    const fresh = [made('Plain Greek Yogurt', 1.3, 'kg', { estimated_cost: 8 })]
    const changes = listAfterSwap(existing, fresh, [{ food_id: null, food_name: 'Plain Greek Yogurt' }], lineOf)
    expect(changes.remove).toEqual([])
    expect(changes.add).toEqual([{ ...fresh[0], quantity: 800, unit: 'g', estimated_cost: 4.92 }])
    // Bought enough already: nothing more to buy
    const plenty = [onList('bought', 'Plain Greek Yogurt', 1.5, 'kg', { is_checked: true })]
    expect(listAfterSwap(plenty, fresh, [{ food_id: null, food_name: 'Plain Greek Yogurt' }], lineOf).add).toEqual([])
  })

  it('does not count a bought row twice once it is put away: it is in the stock already', () => {
    const existing = [onList('put-away', 'Plain Greek Yogurt', 500, 'g', { is_checked: true, notes: 'pantry-added' })]
    const fresh = [made('Plain Greek Yogurt', 500, 'g', covered), made('Plain Greek Yogurt', 800, 'g')]
    const changes = listAfterSwap(existing, fresh, [{ food_id: null, food_name: 'Plain Greek Yogurt' }], lineOf)
    expect(changes.remove).toEqual([])
    expect(changes.add).toEqual(fresh)
  })

  it('keeps a row marked "We have it" while the line is needed, and drops it with the line', () => {
    const marked = onList('marked', 'Maple Syrup', 13, 'g', { notes: 'inventory-covered', estimated_cost: 0.2 })
    const needed = listAfterSwap([marked], [made('Maple Syrup', 40, 'g', { estimated_cost: 0.6 })], [{ food_id: null, food_name: 'Maple Syrup' }], lineOf)
    expect(needed.remove).toEqual([])
    expect(needed.add).toEqual([expect.objectContaining({ quantity: 27, unit: 'g', estimated_cost: 0.41 })])
    expect(listAfterSwap([marked], [], [{ food_id: null, food_name: 'Maple Syrup' }], lineOf).remove).toEqual(['marked'])
  })

  it('leaves alone what was added by hand, what was taken off the list, and every other line', () => {
    const existing = [
      onList('hand', 'Plain Greek Yogurt', 1.2, 'kg', { is_manual: true }),
      onList('removed', 'Plain Greek Yogurt', 200, 'g', { notes: 'removed' }),
      onList('rice', 'Rice', 300, 'g'),
    ]
    const fresh = [made('Rice', 900, 'g')]
    const changes = listAfterSwap(existing, fresh, [{ food_id: null, food_name: 'Plain Greek Yogurt' }], lineOf)
    expect(changes).toEqual({ remove: [], add: [] })
  })

  it('leaves a count as generation made it when a kept row is counted another way', () => {
    const existing = [onList('bought', 'Eggs', 6, 'units', { is_checked: true })]
    const fresh = [made('Eggs', 12, 'units')]
    expect(listAfterSwap(existing, fresh, [{ food_id: null, food_name: 'Eggs' }], lineOf).add).toEqual(fresh)
  })
})

describe('handRowRecipesAfterSwap', () => {
  it('says the swapped recipes use the row only when they still do', () => {
    expect(handRowRecipesAfterSwap(['Tzatziki', 'Parfait'], ['Parfait'], ['Tzatziki'])).toEqual(['Parfait'])
    expect(handRowRecipesAfterSwap(['Parfait'], ['Parfait', 'Tzatziki'], ['Tzatziki'])).toEqual(['Parfait', 'Tzatziki'])
    expect(handRowRecipesAfterSwap(null, [], ['Tzatziki'])).toEqual([])
  })

  it('leaves what it says about other recipes alone', () => {
    expect(handRowRecipesAfterSwap(['Old Recipe'], ['Curry'], ['Tzatziki'])).toEqual(['Old Recipe'])
  })
})
