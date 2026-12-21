import { describe, it, expect } from 'vitest'
import { thawAmount, thawNotices, thawSplit } from './thaw'
import { applyIngredientSwaps, swapsForCook } from './ingredientSwaps'

const slot = (day_index: number, recipeId: string, name: string, over: object = {}) => ({
  id: `slot-${day_index}-${recipeId}`,
  day_index,
  slot_name: 'Dinner',
  meal_id: `meal-${recipeId}`,
  fill_source: null,
  leftover_of_day: null,
  meals: { name, meal_items: [{ item_type: 'recipe', item_id: recipeId }] },
  ...over,
})
const ingredient = (recipe_id: string, name: string) => ({ recipe_id, ingredient_type: 'food', ingredient_id: `id-${name}`, ingredient_name: name, quantity_grams: 500 })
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

  it('asks for the meat by the day a meal is made on, when one was chosen', () => {
    // Salmon on Saturday made on Tuesday: asked for from Monday, two days before Saturday's would be Thursday
    const early = [slot(5, 'r3', 'Salmon Bowls', { make_day_before: true, make_on_day: 1 })]
    expect(thawNotices(early, ingredients, freezer, 0, '2026-11-30').map(notice => notice.item.id)).toEqual(['salmon'])
  })

  it('says nothing when some of it is already in the fridge, or none is left', () => {
    const thawed = [...freezer, stock('beef2', 'Ground Beef', 'fridge')]
    expect(thawNotices(slots, ingredients, thawed, 1, '2026-11-30').map(notice => notice.item.id)).toEqual(['drum'])
    const gone = freezer.map(item => (item.id === 'drum' ? { ...item, quantity_remaining: 0 } : item))
    expect(thawNotices(slots, ingredients, gone, 1, '2026-11-30').map(notice => notice.item.id)).toEqual(['beef'])
  })

  it('asks only for what the fridge is short of, the fridge used by the earlier meals first', () => {
    const someInFridge = [...freezer, { ...stock('beef2', 'Ground Beef', 'fridge', 300), unit: 'g' }]
    const [beef] = thawNotices(slots, ingredients, someInFridge, 1, '2026-11-30')
    expect(beef.item.id).toBe('beef')
    expect(beef.grams).toBe(200)
    const enough = [...freezer, { ...stock('beef2', 'Ground Beef', 'fridge', 0.5), unit: 'kg' }]
    expect(thawNotices(slots, ingredients, enough, 1, '2026-11-30').map(notice => notice.item.id)).toEqual(['drum'])
  })

  it("knows the store's longer name for the same meat", () => {
    const soup = [slot(1, 'r9', 'Chicken Noodle Soup')]
    const breasts = [ingredient('r9', 'boneless, skinless chicken breasts')]
    const club = [stock('club', 'Chicken Breast, Club Pack Boneless Skinless', 'freezer')]
    expect(thawNotices(soup, breasts, club, 1, '2026-11-30').map(notice => notice.item.id)).toEqual(['club'])
  })

  it("knows the recipe's longer name for the same meat, and takes the plain cut over a cooked one", () => {
    const pulled = [slot(1, 'r8', 'Pulled Pork')]
    const tenderloin = [ingredient('r8', 'uncooked lean trimmed pork tenderloin')]
    const frozen = [stock('shredded', 'Shredded Pork Tenderloin', 'freezer'), stock('raw', 'Pork Tenderloin', 'freezer')]
    expect(thawNotices(pulled, tenderloin, frozen, 1, '2026-11-30').map(notice => notice.item.id)).toEqual(['raw'])
    // A one-word stock name is not taken for every recipe that names it
    expect(thawNotices(pulled, tenderloin, [stock('pork', 'Pork', 'freezer')], 1, '2026-11-30')).toEqual([])
  })

  it('says how much: the recipe amount times how much is cooked, added up over the meals that need it', () => {
    const twice = [slot(1, 'r1', 'Tacos'), slot(2, 'r1', 'Tacos')]
    const [notice] = thawNotices(twice, ingredients, freezer, 1, '2026-11-30', new Map([['slot-1-r1', 1.5]]))
    expect(notice.grams).toBe(1250)
    expect(notice.moreMeals).toBe(1)
    expect(thawAmount(notice.grams)).toBe('1.3 kg')
    expect(thawAmount(455)).toBe('460 g')
    expect(thawAmount(0)).toBe('')
  })

  it('takes out a frozen pack of leftovers that a meal is, and not one already in the fridge', () => {
    const pack = { ...slot(5, 'x', 'Salsa Verde Chicken, frozen pack'), meals: { name: 'Salsa Verde Chicken, frozen pack', meal_items: [{ item_type: 'food', item_id: 'ready:pack' }] } }
    const packs = [{ ...stock('pack', 'Salsa Verde Chicken, frozen pack', 'freezer', 2), is_leftover: true }]
    const [notice] = thawNotices([pack], [], packs, 4, '2026-11-30')
    expect(notice.item.id).toBe('pack')
    expect(notice.dayIndex).toBe(5)
    expect(thawNotices([pack], [], [{ ...packs[0], storage_location: 'fridge' }], 4, '2026-11-30')).toEqual([])
    expect(thawNotices([pack], [], packs, 1, '2026-11-30')).toEqual([])
    // Store-bought frozen food (waffles) goes straight from the freezer
    expect(thawNotices([pack], [], [{ ...packs[0], is_leftover: false }], 4, '2026-11-30')).toEqual([])
  })

  it('skips a meal that is leftovers of another', () => {
    const leftovers = [slot(1, 'r1', 'Tacos', { fill_source: 'leftover' })]
    expect(thawNotices(leftovers, ingredients, freezer, 1, '2026-11-30')).toEqual([])
  })
})

describe('thawNotices across two plans', () => {
  it("applies each plan's own changes to its meals: bacon added to next week's eggs needs thawing, this week's eggs do not", () => {
    // Sunday is day 6; Monday's breakfast is next week's day 0, shown as day 7
    const eggs = [ingredient('eggs', 'Eggs')]
    const addBacon = { id: 's1', plan_id: 'next', recipe_id: 'eggs', ingredient_name: 'Bacon', action: 'add' as const, with_name: null, with_amount: 2.4, with_unit: 'each', with_grams: 79.2, at_scale: 1 }
    const adjusted = ['this', 'next'].flatMap(planId =>
      applyIngredientSwaps(eggs as never, swapsForCook(planId === 'next' ? [addBacon as never] : [], 1)).map(item => ({ ...item, ingredient_name: item.ingredient_name ?? null, recipe_id: 'eggs', plan_id: planId })))
    const twoWeeks = [
      slot(6, 'eggs', 'Scrambled Eggs', { id: 'sun', plan_id: 'this', slot_name: 'Breakfast' }),
      slot(7, 'eggs', 'Scrambled Eggs', { id: 'mon', plan_id: 'next', slot_name: 'Breakfast' }),
    ]
    const bacon = [{ ...stock('bacon', 'Bacon', 'freezer', 3), unit: 'units' }]
    const notices = thawNotices(twoWeeks, adjusted, bacon, 6, '2026-12-14')
    expect(notices.map(notice => `${notice.item.food_name} for ${notice.when}`)).toEqual(['Bacon for Mon breakfast'])
    expect(notices[0].grams).toBeCloseTo(79.2)
  })
})

describe('thawNotices across two plans', () => {
  it('counts a pack of known size in the fridge against what the meals need', () => {
    const eggs = [{ ...ingredient('eggs', 'Bacon'), quantity_grams: 200 }]
    const twoBreakfasts = [slot(7, 'eggs', 'Scrambled Eggs', { id: 'mon' }), slot(8, 'eggs', 'Scrambled Eggs', { id: 'tue' })]
    const pack = { unit: 'units', unit_size: 500, unit_size_unit: 'g' }
    const frozen = { ...stock('frozen', 'Bacon', 'freezer', 2), ...pack }
    expect(thawNotices(twoBreakfasts, eggs, [frozen, { ...stock('fridge', 'Bacon', 'fridge', 1), ...pack }], 6, '2026-12-14')).toEqual([])
    expect(thawNotices(twoBreakfasts, eggs, [frozen], 6, '2026-12-14').map(notice => notice.grams)).toEqual([400])
  })
})

describe('thawSplit', () => {
  it('moves whole packs of a known size: 400 g of bacon in 500 g packs is one pack', () => {
    const bacon = { quantity_remaining: 3, unit: 'units', unit_size: 500, unit_size_unit: 'g' }
    expect(thawSplit(bacon, 400)).toEqual({ move: 1, keep: 2 })
    expect(thawSplit(bacon, 501)).toEqual({ move: 2, keep: 1 })
    expect(thawSplit(bacon, 1400)).toBeNull()
  })

  it('moves part of a bag when the meals need less than 90% of it', () => {
    expect(thawSplit({ quantity_remaining: 700, unit: 'g' }, 350)).toEqual({ move: 350, keep: 350 })
    expect(thawSplit({ quantity_remaining: 0.7, unit: 'kg' }, 350)).toEqual({ move: 0.35, keep: 0.35 })
    expect(thawSplit({ quantity_remaining: 2, unit: 'units', unit_size: 500, unit_size_unit: 'g' }, 500)).toEqual({ move: 1, keep: 1 })
  })

  it('moves the whole item when the meals need nearly all of it or its weight is unknown', () => {
    expect(thawSplit({ quantity_remaining: 1, unit: 'units', unit_size: 582, unit_size_unit: 'g' }, 560)).toBeNull()
    expect(thawSplit({ quantity_remaining: 0.35, unit: 'kg' }, 400)).toBeNull()
    expect(thawSplit({ quantity_remaining: 3, unit: 'units' }, 300)).toBeNull()
    expect(thawSplit({ quantity_remaining: 700, unit: 'g' }, 0)).toBeNull()
  })
})
