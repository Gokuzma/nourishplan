import { describe, it, expect } from 'vitest'
import { thawNotices } from './thaw'

const slot = (day_index: number, recipeId: string, name: string, over: object = {}) => ({
  day_index,
  slot_name: 'Dinner',
  meal_id: `meal-${recipeId}`,
  fill_source: null,
  leftover_of_day: null,
  meals: { name, meal_items: [{ item_type: 'recipe', item_id: recipeId }] },
  ...over,
})
const ingredient = (recipe_id: string, name: string) => ({ recipe_id, ingredient_type: 'food', ingredient_id: `id-${name}`, ingredient_name: name })
const stock = (id: string, food_name: string, storage_location: string, quantity_remaining = 1) =>
  ({ id, food_id: null, food_name, quantity_remaining, storage_location, removed_at: null })

// Week of Monday 2026-11-30: day 1 is Tuesday
const slots = [slot(1, 'r1', 'Tacos'), slot(3, 'r2', 'Roast Drumsticks'), slot(5, 'r3', 'Salmon Bowls')]
const ingredients = [ingredient('r1', 'lean ground beef'), ingredient('r1', 'frozen corn'), ingredient('r2', 'Chicken Drumstick'), ingredient('r3', 'Salmon Fillets')]
const freezer = [stock('beef', 'Ground Beef', 'freezer'), stock('corn', 'Frozen Corn', 'freezer'), stock('drum', 'Chicken Drumstick', 'freezer'), stock('salmon', 'Salmon Fillets', 'freezer')]

describe('thawNotices', () => {
  it('names the frozen meat for meals up to two days ahead, not vegetables, not later meals', () => {
    const notices = thawNotices(slots, ingredients, freezer, 1, '2026-11-30')
    expect(notices.map(notice => `${notice.item.food_name} for ${notice.meal} (${notice.when})`)).toEqual([
      'Ground Beef for Tacos (Tue dinner)',
      'Chicken Drumstick for Roast Drumsticks (Thu dinner)',
    ])
  })

  it('says nothing when some of it is already in the fridge, or none is left', () => {
    const thawed = [...freezer, stock('beef2', 'Ground Beef', 'fridge')]
    expect(thawNotices(slots, ingredients, thawed, 1, '2026-11-30').map(notice => notice.item.id)).toEqual(['drum'])
    const gone = freezer.map(item => (item.id === 'drum' ? { ...item, quantity_remaining: 0 } : item))
    expect(thawNotices(slots, ingredients, gone, 1, '2026-11-30').map(notice => notice.item.id)).toEqual(['beef'])
  })

  it('skips a meal that is leftovers of another', () => {
    const leftovers = [slot(1, 'r1', 'Tacos', { fill_source: 'leftover' })]
    expect(thawNotices(leftovers, ingredients, freezer, 1, '2026-11-30')).toEqual([])
  })
})
