import { describe, it, expect } from 'vitest'
import { closeDayLines, type CloseDayItem } from './closeDay'

const item = (id: string, food_name: string, quantity_remaining: number, unit: string, over: Partial<CloseDayItem> = {}): CloseDayItem => ({
  id,
  food_id: null,
  food_name,
  quantity_remaining,
  unit,
  storage_location: 'pantry',
  removed_at: null,
  ...over,
})
const readySlot = (id: string, slot_name: string, name: string, itemId: string) => ({
  id, slot_name, meal_id: `meal-${id}`, fill_source: 'ready_meal', leftover_of_day: null,
  meals: { name, meal_items: [{ item_type: 'food', item_id: `ready:${itemId}` }] },
})
const recipeSlot = (id: string, name: string, recipeId: string, over: object = {}) => ({
  id, slot_name: 'Dinner', meal_id: `meal-${id}`, fill_source: null, leftover_of_day: null,
  meals: { name, meal_items: [{ item_type: 'recipe', item_id: recipeId }] },
  ...over,
})
const ingredient = (recipe_id: string, name: string, quantity_grams: number, over: object = {}) =>
  ({ recipe_id, ingredient_type: 'food', ingredient_id: null, ingredient_name: name, quantity_grams, ...over })

const base = { eatersBySlotId: new Map<string, number>(), cookScaleBySlotId: new Map<string, number>(), ingredients: [], logs: [], cookedRecipeIds: new Set<string>() }

describe('closeDayLines', () => {
  it('takes out food from the house added to a meal, for each person having it', () => {
    const inventory = [item('nuggets', 'Chicken Nuggets', 1, 'kg', { serving_grams: 100 }), item('fries', 'Shoestring Fries', 0.3, 'kg', { serving_grams: 85 })]
    const lines = closeDayLines({
      ...base,
      slots: [readySlot('s1', 'Dinner', 'Chicken Nuggets', 'nuggets')],
      eatersBySlotId: new Map([['s1', 3]]),
      inventory,
      sides: [{ slotId: 's1', inventoryItemId: 'fries', servingsEach: 1, notForCount: 1 }],
    })
    const fries = lines.find(line => line.itemId === 'fries')
    expect(fries).toMatchObject({ amount: 0.17, ticked: true, why: ['Dinner, with Chicken Nuggets: 2 servings'] })
  })

  it('takes out the amount set on a ready meal, ticked, logged or not', () => {
    const slot = { ...readySlot('s1', 'Dinner', 'Chicken Nuggets', 'nuggets'), cook_servings: 6, cook_servings_meal_id: 'meal-s1' }
    const lines = closeDayLines({
      ...base,
      slots: [slot],
      eatersBySlotId: new Map([['s1', 3]]),
      inventory: [item('nuggets', 'Chicken Nuggets', 1, 'kg', { serving_grams: 54 })],
    })
    expect(lines[0]).toMatchObject({ itemId: 'nuggets', amount: 0.32, ticked: true, why: ['Dinner: 6 servings, set on the meal'] })
  })

  it('takes out a leftover pack planned as a meal', () => {
    const slot = { ...readySlot('s1', 'Dinner', 'Salsa Verde Chicken', 'pack'), cook_servings: 2, cook_servings_meal_id: 'meal-s1' }
    const lines = closeDayLines({
      ...base,
      slots: [slot],
      eatersBySlotId: new Map([['s1', 3]]),
      inventory: [item('pack', 'Salsa Verde Chicken, frozen pack', 2, 'units', { is_leftover: true })],
    })
    expect(lines[0]).toMatchObject({ itemId: 'pack', amount: 2, ticked: true })
  })

  it('takes all of it when less than a serving would be left', () => {
    const lines = closeDayLines({
      ...base,
      slots: [readySlot('s1', 'Dinner', 'Chicken Nuggets', 'nuggets')],
      eatersBySlotId: new Map([['s1', 3]]),
      inventory: [item('nuggets', 'Chicken Nuggets', 1, 'kg', { serving_grams: 100 }), item('fries', 'Shoestring Fries', 0.3, 'kg', { serving_grams: 85 })],
      sides: [{ slotId: 's1', inventoryItemId: 'fries', servingsEach: 1, notForCount: 0 }],
    })
    expect(lines.find(line => line.itemId === 'fries')).toMatchObject({ amount: 0.3, ticked: true })
  })

  it('takes out a side cooked for tomorrow too in one line, and lists tomorrow’s leftovers unticked', () => {
    const inventory = [item('perogies', 'Perogies', 2, 'kg', { serving_grams: 100 })]
    const side = { slotId: 's1', inventoryItemId: 'perogies', servingsEach: 1, notForCount: 0, people: 3 }
    const tonight = closeDayLines({
      ...base, slots: [readySlot('s1', 'Dinner', 'Borscht', 'none')], inventory,
      sides: [side, { ...side, people: 2, forMeal: 'cooked for Wednesday dinner too' }],
    })
    expect(tonight.filter(line => line.itemId === 'perogies')).toMatchObject([{ amount: 0.5, ticked: true, why: ['Dinner, with Borscht: 3 servings', 'cooked for Wednesday dinner too: 2 servings'] }])
    const tomorrow = closeDayLines({
      ...base, slots: [readySlot('s1', 'Dinner', 'Borscht', 'none')], inventory,
      sides: [{ ...side, forMeal: 'Dinner, leftovers cooked Tuesday', outAlready: true }],
    })
    expect(tomorrow.find(line => line.itemId === 'perogies')).toMatchObject({ ticked: false })
  })

  it('takes a side that goes by share for the shares of the people having it', () => {
    // Two parents and a child at a half: 2.5 servings of 85 g
    const lines = closeDayLines({
      ...base,
      slots: [readySlot('s1', 'Dinner', 'Chicken Nuggets', 'nuggets')],
      eatersBySlotId: new Map([['s1', 3]]),
      inventory: [item('nuggets', 'Chicken Nuggets', 1, 'kg', { serving_grams: 100 }), item('fries', 'Shoestring Fries', 2, 'kg', { serving_grams: 85 })],
      sides: [{ slotId: 's1', inventoryItemId: 'fries', servingsEach: 1, notForCount: 0, people: 2.5 }],
    })
    expect(lines.find(line => line.itemId === 'fries')!.amount).toBeCloseTo(0.21, 2)
  })

  it('takes what was logged of a planned ready meal, and lists one nobody logged unticked', () => {
    const inventory = [item('kd', 'Kraft Dinner', 1400, 'g', { serving_grams: 85 }), item('waffles', 'Eggo Waffles', 50, 'units', { servings_per_unit: 0.5 })]
    const lines = closeDayLines({
      ...base,
      slots: [readySlot('s1', 'Dinner', 'Kraft Dinner', 'kd'), readySlot('s2', 'Breakfast', 'Eggo Waffles', 'waffles')],
      eatersBySlotId: new Map([['s1', 3], ['s2', 2]]),
      inventory,
      logs: [{ meal_id: 'meal-s1', item_name: 'Kraft Dinner', servings_logged: 1 }, { meal_id: 'meal-s1', item_name: 'Kraft Dinner', servings_logged: 0.5 }],
    })
    expect(lines).toMatchObject([
      { itemId: 'waffles', itemName: 'Eggo Waffles', unit: 'units', have: 50, amount: 4, why: ['Breakfast: 2 servings planned, not logged'], ticked: false },
      { itemId: 'kd', itemName: 'Kraft Dinner', unit: 'g', have: 1400, amount: 128, why: ['Dinner: 1.5 servings'], ticked: true },
    ])
  })

  it('takes a cooked recipe by its ingredients and the amount cooked, under whatever the house calls them', () => {
    const inventory = [item('milk', '3.25% Homogenized Milk', 4, 'L'), item('eggs', 'Eggs, Medium', 30, 'units', { unit_size: 44 }), item('cumin', 'Ground Cumin', 1, 'units')]
    const lines = closeDayLines({
      ...base,
      slots: [recipeSlot('s1', 'Pancakes', 'r1')],
      cookScaleBySlotId: new Map([['s1', 2]]),
      ingredients: [ingredient('r1', 'whole milk', 250), ingredient('r1', 'large egg', 88), ingredient('r1', 'cumin', 2), ingredient('r1', 'saffron', 1)],
      inventory,
    })
    expect(lines.map(line => `${line.itemName}: ${line.amount} ${line.unit}`)).toEqual(['3.25% Homogenized Milk: 0.5 L', 'Eggs, Medium: 4 units'])
    expect(lines.every(line => line.ticked && line.group === 'Pancakes')).toBe(true)
  })

  it('takes out each course of a meal by its own recipe, under the course, and none cooked through cook mode', () => {
    const inventory = [item('beef', 'Ground Beef', 2, 'kg'), item('potato', 'Yellow Potatoes', 5, 'kg'), item('cream', 'Whipping Cream', 1, 'L')]
    const lines = closeDayLines({
      ...base,
      slots: [recipeSlot('s1', 'Borscht', 'r1')],
      ingredients: [ingredient('r1', 'ground beef', 500), ingredient('r2', 'yellow potatoes', 1000), ingredient('r3', 'whipping cream', 200)],
      inventory,
      courses: [
        { slotId: 's1', recipeId: 'r2', name: 'Mashed Potatoes', scale: 0.5 },
        { slotId: 's1', recipeId: 'r3', name: 'Trifle', scale: 1 },
      ],
      cookedRecipeIds: new Set(['r3']),
    })
    const of = (name: string) => lines.find(line => line.group === name)!
    expect(of('Borscht').amount).toBe(0.5)
    expect([of('Mashed Potatoes').itemName, of('Mashed Potatoes').amount, of('Mashed Potatoes').ticked]).toEqual(['Yellow Potatoes', 0.5, true])
    expect(of('Mashed Potatoes').why[0]).toContain('a course with Borscht')
    // Cooked through cook mode: shown with its amount, unticked, as a main dish is
    expect([of('Trifle').amount, of('Trifle').ticked]).toEqual([0.2, false])
  })

  it('takes out whole eggs for a recipe made more than once over', () => {
    const lines = closeDayLines({
      ...base,
      slots: [recipeSlot('s1', 'Scrambled Eggs', 'r1')],
      cookScaleBySlotId: new Map([['s1', 2.67]]),
      ingredients: [ingredient('r1', 'Eggs', 100, { display_amount: 2, display_unit: '' })],
      inventory: [item('eggs', 'Eggs, Medium', 30, 'units', { unit_size: 44 })],
    })
    expect(lines).toMatchObject([{ itemName: 'Eggs, Medium', amount: 5, unit: 'units' }])
  })

  it('takes slices off a loaf as a share of the loaf, not as that many loaves', () => {
    const lines = closeDayLines({
      ...base,
      slots: [recipeSlot('s1', 'Toast', 'r1')],
      // 3 slices, swapped in by count, 171 g in all
      ingredients: [ingredient('r1', 'Sourdough', 171, { display_amount: 3, display_unit: '' })],
      inventory: [item('loaf', 'Sourdough', 0.75, 'units', { unit_size: 1150, piece_grams: 57 })],
    })
    expect(lines).toMatchObject([{ itemName: 'Sourdough', group: 'Toast', amount: 0.15, why: ['Dinner', '3 pieces, 171 g'], ticked: true }])
  })

  it('leaves a meal cooked through cook mode unticked, and skips leftovers of another meal', () => {
    const inventory = [item('rice', 'Basmati Rice', 1, 'kg')]
    const cooked = closeDayLines({ ...base, slots: [recipeSlot('s1', 'Curry', 'r1')], ingredients: [ingredient('r1', 'Basmati Rice', 300)], inventory, cookedRecipeIds: new Set(['r1']) })
    expect(cooked).toMatchObject([{ amount: 0.3, ticked: false }])
    const leftovers = closeDayLines({ ...base, slots: [recipeSlot('s1', 'Curry', 'r1', { fill_source: 'leftover' })], ingredients: [ingredient('r1', 'Basmati Rice', 300)], inventory })
    expect(leftovers).toEqual([])
  })

  it('takes nothing out for food marked as eaten away from the house', () => {
    const inventory = [item('plum', 'Apriplum', 8, 'units')]
    const lines = closeDayLines({ ...base, slots: [], inventory, logs: [{ meal_id: null, item_name: 'Apriplum', servings_logged: 2, ate_out: true }] })
    expect(lines).toEqual([])
  })

  it('adds food logged by hand that is in the house, but not the log of a planned meal', () => {
    const inventory = [item('plum', 'Apriplum', 8, 'units'), item('kd', 'Kraft Dinner', 1400, 'g', { serving_grams: 85 })]
    const lines = closeDayLines({
      ...base,
      slots: [readySlot('s1', 'Dinner', 'Kraft Dinner', 'kd')],
      inventory,
      logs: [{ meal_id: null, item_name: 'Apriplum', servings_logged: 1 }, { meal_id: 'meal-s1', item_name: 'Kraft Dinner', servings_logged: 1 }, { meal_id: null, item_name: 'Restaurant burger', servings_logged: 1 }],
    })
    expect(lines.map(line => `${line.itemName}: ${line.amount} ${line.unit} (${line.why.join(', ')})`)).toEqual([
      'Apriplum: 1 units (logged by hand)',
      'Kraft Dinner: 85 g (Dinner: 1 serving)',
    ])
  })

  it('takes a swapped food out of the package the swap chose', () => {
    const inventory = [item('nn', 'Spaghetti', 1500, 'g'), item('aa', 'Spaghetti', 1000, 'g')]
    const lines = closeDayLines({ ...base, slots: [recipeSlot('s1', 'Pasta', 'r1')], ingredients: [{ ...ingredient('r1', 'Spaghetti', 300), inventory_item_id: 'aa' }], inventory })
    expect(lines.map(line => line.itemId)).toEqual(['aa'])
  })

  it('does not take a side logged with its meal a second time', () => {
    const inventory = [item('plum', 'Apriplum', 8, 'units')]
    const lines = closeDayLines({ ...base, slots: [], inventory, logs: [{ meal_id: null, item_type: 'side', item_name: 'Apriplum', servings_logged: 1 }] })
    expect(lines).toEqual([])
  })

  it('takes out the amount of a food logged by the spoon or the gram, not that many servings', () => {
    const inventory = [item('milk', 'Milk', 2, 'L', { serving_grams: 250 }), item('oats', 'Rolled Oats', 900, 'g', { serving_grams: 40 })]
    const lines = closeDayLines({
      ...base,
      slots: [],
      inventory,
      logs: [{ meal_id: null, item_name: 'Milk', servings_logged: 2, serving_unit: 'tbsp', serving_grams: 15 }, { meal_id: null, item_name: 'Rolled Oats', servings_logged: 60, serving_unit: 'grams' }],
    })
    expect(lines.map(line => `${line.itemName}: ${line.amount} ${line.unit}`)).toEqual(['Milk: 0.03 L', 'Rolled Oats: 60 g'])
  })

  it('offers what was eaten of an ingredient beyond the plan, netted over everyone at the meal', () => {
    const inventory = [item('bread', 'Bread', 600, 'g')]
    const input = {
      ...base,
      slots: [recipeSlot('s1', 'Toast', 'r1')],
      ingredients: [ingredient('r1', 'Bread', 60)],
      inventory,
      cookedRecipeIds: new Set(['r1']),
      recipeServings: new Map([['r1', 2]]),
    }
    // one person had 75 g where a serving is 30 g: 45 g more than the cook took out
    const more = closeDayLines({ ...input, logs: [{ meal_id: 'meal-s1', item_name: 'Toast', servings_logged: 1, ingredient_grams: { bread: 75 } }] })
    expect(more.filter(line => line.ticked)).toMatchObject([{ itemName: 'Bread', group: 'Eaten beyond the plan', amount: 45 }])
    // the cook's own bread is listed under the meal, unticked: it is out already
    expect(more.filter(line => !line.ticked)).toMatchObject([{ itemName: 'Bread', group: 'Toast', amount: 60 }])
    // a slice moved from one plate to the other: nothing more
    const moved = closeDayLines({ ...input, logs: [
      { meal_id: 'meal-s1', item_name: 'Toast', servings_logged: 1, ingredient_grams: { bread: 45 } },
      { meal_id: 'meal-s1', item_name: 'Toast', servings_logged: 1, ingredient_grams: { bread: 15 } },
    ] })
    expect(moved.filter(line => line.ticked)).toEqual([])
  })

  it('lists an item used by two meals under each, each in its own amount', () => {
    const lines = closeDayLines({
      ...base,
      slots: [recipeSlot('s1', 'Omelette', 'r1', { slot_name: 'Breakfast' }), recipeSlot('s2', 'Cake', 'r2')],
      ingredients: [ingredient('r1', 'Eggs', 150), ingredient('r2', 'Eggs', 100)],
      inventory: [item('eggs', 'Eggs', 600, 'g')],
    })
    expect(lines.map(line => `${line.group}: ${line.itemName} ${line.amount}`).sort()).toEqual(['Cake: Eggs 100', 'Omelette: Eggs 150'])
  })

  it('takes out only what was eaten since an earlier closing of the same day', () => {
    const inventory = [item('plum', 'Apriplum', 7, 'units'), item('kd', 'Kraft Dinner', 1145, 'g', { serving_grams: 85 })]
    const lines = closeDayLines({
      ...base,
      slots: [readySlot('s1', 'Dinner', 'Kraft Dinner', 'kd')],
      eatersBySlotId: new Map([['s1', 3]]),
      inventory,
      logs: [{ meal_id: null, item_name: 'Apriplum', servings_logged: 1 }, { meal_id: null, item_name: 'Apriplum', servings_logged: 2 }],
      alreadyTaken: new Map([['kd', 255], ['plum', 1]]),
    })
    expect(lines.map(line => `${line.itemName}: ${line.amount} ticked ${line.ticked}`)).toEqual(['Apriplum: 2 ticked true', 'Kraft Dinner: 0 ticked false'])
    expect(lines[1].why).toContain('255 g already taken out')
  })

  it('never takes out more than the house holds', () => {
    const lines = closeDayLines({ ...base, slots: [readySlot('s1', 'Dinner', 'Soup', 'soup')], eatersBySlotId: new Map([['s1', 4]]), inventory: [item('soup', 'Soup', 2, 'units')] })
    expect(lines[0].amount).toBe(2)
  })
})

describe('closeDayLines with guests', () => {
  it('takes out what the guests ate as well as what the family logged', () => {
    const lines = (guests?: Map<string, number>) => closeDayLines({
      ...base,
      slots: [readySlot('s1', 'Dinner', 'Chicken Nuggets', 'nuggets')],
      eatersBySlotId: new Map([['s1', 5]]),
      guestServingsBySlotId: guests,
      inventory: [item('nuggets', 'Chicken Nuggets', 2, 'kg', { serving_grams: 100 })],
      logs: [{ slot_name: 'Dinner', meal_id: 'meal-s1', item_type: 'meal', item_id: 'meal-s1', item_name: 'Chicken Nuggets', servings_logged: 2 }] as never,
    })
    const alone = lines()[0].amount
    expect(lines(new Map([['s1', 2]]))[0].amount).toBeCloseTo(alone + 0.2)
  })
})
