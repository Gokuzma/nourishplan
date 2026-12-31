// "Close the day": what the household ate today that should come out of the
// inventory, as one list to confirm. Three sources: ready meals and snacks on
// the plan, the ingredients of the meals cooked from a recipe, and food logged
// by hand. Each line is one inventory item with an amount in that item's own
// unit; nothing is changed until the list is confirmed.

import { houseItemsFor } from './houseItem'
import { isCookedSlot, slotRecipeId } from './slotStates'
import { isWholeCount } from './cookScale'
import { cookedIngredient, dishTable, type Eater } from './portionShares'
import { unitsForLog } from './portionUnits'

export interface CloseDayItem {
  id: string
  food_id: string | null
  food_name: string
  quantity_remaining: number
  unit: string
  unit_size?: number | null
  storage_location: string
  purchased_at?: string | null
  removed_at: string | null
  is_leftover?: boolean | null
  serving_grams?: number | null
  servings_per_unit?: number | null
  /** Grams in one piece of it (a slice of the loaf); unit_size is then the whole unit. */
  piece_grams?: number | null
}

export interface CloseDaySlot {
  id: string
  slot_name: string
  meal_id: string | null
  fill_source: string | null
  leftover_of_day: number | null
  meals: { name: string; meal_items: { item_type: string; item_id: string }[] } | null
  /** Servings set by hand on the meal's card, kept while the slot has the meal it was set for. */
  cook_servings?: number | null
  cook_servings_meal_id?: string | null
}

export interface CloseDayIngredient {
  recipe_id: string
  ingredient_type: string
  ingredient_id: string | null
  /** The package a swap chose (the Antonio Amato spaghetti): taken out before any other by the name. */
  inventory_item_id?: string | null
  ingredient_name: string | null
  quantity_grams: number
  display_amount?: number | null
  display_unit?: string | null
}

export interface CloseDayLog {
  meal_id: string | null
  /** 'side' for a side logged with its meal: the planned side already comes out, so it is not taken again. */
  item_type?: string | null
  item_name: string
  servings_logged: number
  /** The unit it was logged in ("tbsp", "g", "serving") and what one of it weighs, when known. */
  serving_unit?: string | null
  serving_grams?: number | null
  /** Grams eaten of a recipe meal's ingredients typed over by hand, by ingredient name. */
  ingredient_grams?: Record<string, number> | null
  /** Eaten away from the house: nothing is taken out for it. */
  ate_out?: boolean | null
}

export interface CloseDayLine {
  /** The item under one heading: an item used by two meals has a line under each. */
  key: string
  /** The heading it is listed under: the meal's name, or one of the fixed headings. */
  group: string
  itemId: string
  itemName: string
  /** The inventory item's unit: g, kg, ml, L or units. */
  unit: string
  /** What the house holds of it, in that unit. */
  have: number
  /** What to take out, in that unit; 0 when it could not be worked out. */
  amount: number
  /** What it was for: "Dinner: 3 servings", "Pasta Bake", "logged by hand". */
  why: string[]
  /** Ticked to start with. A meal already cooked through cook mode starts unticked. */
  ticked: boolean
}

/** Grams one serving of a ready meal weighs when the item does not say. */
const DEFAULT_SERVING_GRAMS = 350

function inStock(item: CloseDayItem): boolean {
  return item.removed_at === null && item.quantity_remaining > 0 && !item.is_leftover
}

/** Still in the house, a leftover pack included: for a food planned or added by its own item. */
function heldItem(item: CloseDayItem): boolean {
  return item.removed_at === null && item.quantity_remaining > 0
}

/** The inventory item a food is taken from: by id, by name, then by the same food under another wording; the oldest first. */
function itemFor(food: { id: string | null; name: string; itemId?: string | null }, inventory: CloseDayItem[]): CloseDayItem | null {
  const held = inventory.filter(inStock)
  const picked = food.itemId ? held.find(item => item.id === food.itemId) : undefined
  if (picked) return picked
  const name = food.name.trim().toLowerCase()
  const matches =
    (food.id ? held.filter(item => item.food_id === food.id) : []).length > 0
      ? held.filter(item => item.food_id === food.id)
      : held.filter(item => item.food_name.trim().toLowerCase() === name).length > 0
        ? held.filter(item => item.food_name.trim().toLowerCase() === name)
        : houseItemsFor(food.name, held)
  if (matches.length === 0) return null
  return [...matches].sort((a, b) => (a.purchased_at ?? '').localeCompare(b.purchased_at ?? ''))[0]
}

/** Grams as an amount in the item's unit; null for an item kept by count whose weight of one is not known. */
function inItemUnit(item: CloseDayItem, grams: number): number | null {
  if (item.unit === 'g' || item.unit === 'ml') return grams
  if (item.unit === 'kg' || item.unit === 'L') return grams / 1000
  const each = item.unit_size != null && item.unit_size > 0 ? Number(item.unit_size) : null
  return each ? grams / each : null
}

/** A serving's amount in the item's unit; null when it cannot be told. */
function servingAmount(item: CloseDayItem): number | null {
  if (item.unit === 'units') return 1 / (item.servings_per_unit != null && item.servings_per_unit > 0 ? Number(item.servings_per_unit) : 1)
  return item.serving_grams != null && item.serving_grams > 0 ? inItemUnit(item, Number(item.serving_grams)) : null
}

/** All of it when less than a serving would be left: nobody keeps a few fries in the bag. */
function allIfScrapLeft(item: CloseDayItem, amount: number | null): number | null {
  const serving = servingAmount(item)
  if (amount == null || serving == null) return amount
  return Number(item.quantity_remaining) - amount < serving ? Number(item.quantity_remaining) : amount
}

function round(amount: number, unit: string): number {
  const places = unit === 'g' || unit === 'ml' ? 0 : 2
  const factor = 10 ** places
  return Math.round(amount * factor) / factor
}

export interface CloseDayInput {
  /** The day's slots. */
  slots: CloseDaySlot[]
  /** How many people eat each slot, by slot id. */
  eatersBySlotId: Map<string, number>
  /** The servings each slot's guests have between them, by slot id: eaten, and in nobody's log. */
  guestServingsBySlotId?: Map<string, number>
  /** How many times each slot's recipe is cooked, by slot id. */
  cookScaleBySlotId: Map<string, number>
  /** The ingredients of the day's recipes, with this week's swaps made. */
  ingredients: CloseDayIngredient[]
  inventory: CloseDayItem[]
  /** Everything logged that day, by anyone. */
  logs: CloseDayLog[]
  /** Recipes already cooked through cook mode this week: their ingredients are out already. */
  cookedRecipeIds: Set<string>
  /** What earlier closings of this day already took out, by inventory item id, in the item's unit. */
  alreadyTaken?: Map<string, number>
  /** How many servings each of the day's recipes makes as written, by recipe id. */
  recipeServings?: Map<string, number>
  /** Slices of bread for the day's sandwich meals (two each, one for a child), by slot id. */
  breadSlicesBySlotId?: Map<string, number>
  /** Everyone each slot's cook feeds, by slot id: eggs and slices are as many as they get between them. */
  tableBySlotId?: Map<string, Eater[]>
  /** Food from the house added to the day's meals (fries with the nuggets), by the slot they go with. */
  /** Courses cooked from a recipe with a meal (a second dish at a family dinner): each one's recipe, and how many times it is made. */
  courses?: { slotId: string; recipeId: string; name: string; scale: number }[]
  sides?: { slotId: string; inventoryItemId: string; servingsEach: number; notForCount: number; /** Full servings its eaters have between them, when it goes by share (two parents and a child at 1/2: 2.5). */ people?: number; /** What it is for, when not the slot's own meal ("Wednesday dinner, cooked together"). */ forMeal?: string; /** Listed but not ticked: it came out with the day it was cooked on. */ outAlready?: boolean }[]
}

/** The fixed headings of the list, after the meals. */
export const CLOSE_DAY_GROUPS = { ready: 'Snacks and ready meals', beyond: 'Eaten beyond the plan', hand: 'Logged by hand', alsoUsed: 'Also used' } as const

/** Servings of an item from the house, as an amount in the item's own unit. */
export function servingsInItemUnit(item: CloseDayItem, servings: number): number | null {
  const perUnit = item.servings_per_unit != null && item.servings_per_unit > 0 ? Number(item.servings_per_unit) : 1
  return item.unit === 'units'
    ? servings / perUnit
    : inItemUnit(item, servings * (item.serving_grams != null && item.serving_grams > 0 ? Number(item.serving_grams) : DEFAULT_SERVING_GRAMS))
}

/** The list to confirm: under each meal its own ingredients in its own amounts, then the snacks, the extras and what was logged by hand. */
export function closeDayLines({ slots, eatersBySlotId, guestServingsBySlotId, cookScaleBySlotId, ingredients, inventory, logs, cookedRecipeIds, alreadyTaken, recipeServings, breadSlicesBySlotId, tableBySlotId, sides = [], courses = [] }: CloseDayInput): CloseDayLine[] {
  const lines = new Map<string, CloseDayLine>()
  const keyOf = (item: CloseDayItem, group: string) => `${item.id}|${group}`
  const add = (item: CloseDayItem, amount: number | null, why: string, ticked: boolean, group: string) => {
    const key = keyOf(item, group)
    const line = lines.get(key) ?? { key, group, itemId: item.id, itemName: item.food_name, unit: item.unit, have: Number(item.quantity_remaining), amount: 0, why: [], ticked: false }
    line.amount += amount ?? 0
    if (!line.why.includes(why)) line.why.push(why)
    line.ticked = line.ticked || (ticked && (amount ?? 0) > 0)
    lines.set(key, line)
  }

  const outAlready = new Map<string, number>()
  const plannedMealIds = new Set<string>()

  // A recipe cooked for a meal: its ingredients, for the amount cooked, under the meal's (or course's) heading
  const takeRecipe = (recipeId: string, scale: number, slot: CloseDaySlot, group: string, label: string) => {
    const alreadyOut = cookedRecipeIds.has(recipeId)
    // A course goes by its own servings, not the meal's
    const table = slotRecipeId(slot) === recipeId ? dishTable(group, ingredients.filter(ingredient => ingredient.recipe_id === recipeId), tableBySlotId?.get(slot.id), (recipeServings?.get(recipeId) ?? 0) * scale) : null
    for (const ingredient of ingredients) {
      if (ingredient.recipe_id !== recipeId || ingredient.ingredient_type !== 'food' || !ingredient.ingredient_name) continue
      const item = itemFor({ id: ingredient.ingredient_id, name: ingredient.ingredient_name, itemId: ingredient.inventory_item_id }, inventory)
      if (!item) continue
      // Eggs and the like are cooked whole: 2 eggs made 2.67 times is 5, not 5⅓
      const cooked = cookedIngredient(ingredient, scale, breadSlicesBySlotId?.get(slot.id), table)
      // A count in the recipe is a count of the item (6 eggs), unless the item is kept
      // whole and used by the piece (slices of a loaf): then it is the pieces' weight, as a share of the whole
      const byPiece = item.unit === 'units' && item.piece_grams != null && item.piece_grams > 0
      const amount = item.unit === 'units' && isWholeCount(ingredient) && !byPiece ? cooked.display_amount! : inItemUnit(item, cooked.quantity_grams)
      // A jar with no weight and a recipe that gives grams: nothing to take out by number
      if (amount === null) continue
      if (alreadyOut) {
        // Out of the inventory already: shown, unticked, but never added to what something else takes from the same item
        outAlready.set(keyOf(item, group), (outAlready.get(keyOf(item, group)) ?? 0) + amount)
        add(item, 0, 'already taken out when it was cooked', false, group)
      } else {
        add(item, amount, label, true, group)
      }
      if (byPiece) add(item, 0, `${Math.round((cooked.quantity_grams / Number(item.piece_grams)) * 10) / 10} pieces, ${Math.round(cooked.quantity_grams)} g`, false, group)
    }
  }

  // Food from the house added to a meal: its servings for each person having it, ticked,
  // since it was chosen for that meal by hand
  for (const side of sides) {
    const slot = slots.find(candidate => candidate.id === side.slotId)
    const item = inventory.find(candidate => candidate.id === side.inventoryItemId && heldItem(candidate))
    if (!slot || !item || !(side.servingsEach > 0)) continue
    const people = side.people != null && side.people > 0 ? side.people : Math.max(1, (eatersBySlotId.get(slot.id) ?? 1) - side.notForCount)
    const servings = side.servingsEach * people
    const amount = servingsInItemUnit(item, servings)
    const count = Math.round(servings * 100) / 100
    add(item, allIfScrapLeft(item, amount), `${side.forMeal ?? `${slot.slot_name}, with ${slot.meals?.name ?? 'the meal'}`}: ${count} serving${count === 1 ? '' : 's'}`, !side.outAlready, CLOSE_DAY_GROUPS.ready)
  }
  for (const slot of slots) {
    if (!slot.meal_id || !slot.meals) continue
    plannedMealIds.add(slot.meal_id)
    const eaters = Math.max(1, eatersBySlotId.get(slot.id) ?? 1)

    // A ready meal or snack from the house: a serving for each person eating
    const ready = slot.meals.meal_items.find(item => item.item_id?.startsWith('ready:'))
    if (ready) {
      const item = inventory.find(candidate => candidate.id === ready.item_id.replace('ready:', '') && heldItem(candidate))
      if (item) {
        // What was logged for it is what comes out. Planned but logged by nobody, it is
        // listed for the people planned to eat it, unticked: eaten and missed, it can still be ticked
        const logged = logs.filter(log => log.meal_id === slot.meal_id)
        // An amount set on the meal's card is what is used, logged or not
        const set = Number(slot.cook_servings) > 0 && slot.cook_servings_meal_id === slot.meal_id ? Number(slot.cook_servings) : null
        const servings = set ?? (logged.length > 0 ? logged.reduce((sum, log) => sum + (log.servings_logged > 0 ? log.servings_logged : 1), guestServingsBySlotId?.get(slot.id) ?? 0) : eaters)
        const perUnit = item.servings_per_unit != null && item.servings_per_unit > 0 ? Number(item.servings_per_unit) : 1
        const amount = item.unit === 'units'
          ? servings / perUnit
          : inItemUnit(item, servings * (item.serving_grams != null && item.serving_grams > 0 ? Number(item.serving_grams) : DEFAULT_SERVING_GRAMS))
        const count = Math.round(servings * 100) / 100
        if (set !== null) add(item, allIfScrapLeft(item, amount), `${slot.slot_name}: ${count} serving${count === 1 ? '' : 's'}, set on the meal`, true, CLOSE_DAY_GROUPS.ready)
        else if (logged.length > 0) add(item, allIfScrapLeft(item, amount), `${slot.slot_name}: ${count} serving${count === 1 ? '' : 's'}`, true, CLOSE_DAY_GROUPS.ready)
        else {
          // Kept apart from anything else drawn from the same item, as a cooked meal's amounts are
          outAlready.set(keyOf(item, CLOSE_DAY_GROUPS.ready), (outAlready.get(keyOf(item, CLOSE_DAY_GROUPS.ready)) ?? 0) + (amount ?? 0))
          add(item, 0, `${slot.slot_name}: ${count} serving${count === 1 ? '' : 's'} planned, not logged`, false, CLOSE_DAY_GROUPS.ready)
        }
      }
      continue
    }

    // A meal cooked from a recipe: its ingredients, for the amount cooked
    const recipeId = slotRecipeId(slot)
    if (!recipeId || !isCookedSlot({ ...slot, meals: slot.meals })) continue
    const scale = cookScaleBySlotId.get(slot.id) ?? 1
    takeRecipe(recipeId, scale, slot, slot.meals.name, slot.slot_name)
  }

  // Each course of a meal, cooked from its own recipe for the people at that meal
  for (const course of courses) {
    const slot = slots.find(candidate => candidate.id === course.slotId)
    if (!slot || !(course.scale > 0)) continue
    takeRecipe(course.recipeId, course.scale, slot, course.name, `${slot.slot_name}, a course with ${slot.meals?.name ?? 'the meal'}`)
  }

  // More of one ingredient eaten than the meal's share of it (extra toast): the
  // difference, over everyone's log of that meal, so a slice moved from one
  // plate to another comes to nothing
  const beyond = new Map<string, { name: string; grams: number }>()
  for (const log of logs) {
    if (!log.meal_id || !log.ingredient_grams) continue
    const recipeId = slotRecipeId(slots.find(slot => slot.meal_id === log.meal_id))
    const makes = recipeId ? recipeServings?.get(recipeId) : undefined
    if (!recipeId || !makes || !(makes > 0)) continue
    for (const [key, ate] of Object.entries(log.ingredient_grams)) {
      const ingredient = ingredients.find(candidate => candidate.recipe_id === recipeId && (candidate.ingredient_name ?? '').trim().toLowerCase() === key)
      if (!ingredient?.ingredient_name) continue
      const share = (ingredient.quantity_grams * log.servings_logged) / makes
      const entry = beyond.get(`${recipeId}:${key}`) ?? { name: ingredient.ingredient_name, grams: 0 }
      entry.grams += Number(ate) - share
      beyond.set(`${recipeId}:${key}`, entry)
    }
  }
  for (const { name, grams } of beyond.values()) {
    if (grams < 1) continue
    const item = itemFor({ id: null, name }, inventory)
    // Kept by count with no weight: listed with no number, to fill in by hand
    if (item) add(item, inItemUnit(item, grams), `about ${Math.round(grams)} g more than planned`, true, CLOSE_DAY_GROUPS.beyond)
  }

  // Food logged by hand, outside the planned meals
  for (const log of logs) {
    if (log.meal_id && plannedMealIds.has(log.meal_id)) continue
    if (log.item_type === 'side') continue
    // Eaten away from the house: none of it came from here
    if (log.ate_out) continue
    const item = itemFor({ id: null, name: log.item_name }, inventory)
    if (!item) continue
    const servings = log.servings_logged > 0 ? log.servings_logged : 1
    // Logged by weight or volume (40 g, 2 tbsp): that much comes out, not that many servings
    const measured = log.serving_unit && log.serving_unit !== 'serving' && log.serving_unit !== 'container'
      ? unitsForLog({ serving_unit: log.serving_unit ?? null, serving_grams: log.serving_grams })?.find(unit => unit.description === log.serving_unit)?.grams
      : undefined
    const amount = measured
      ? inItemUnit(item, servings * measured)
      : item.unit === 'units'
        ? servings
        : item.serving_grams != null && item.serving_grams > 0 ? inItemUnit(item, servings * Number(item.serving_grams)) : null
    add(item, amount, 'logged by hand', true, CLOSE_DAY_GROUPS.hand)
  }

  // A day closed earlier: what it took of an item is taken off that item's lines in turn,
  // so only what was eaten since is still to come out; and no more than the house holds
  const takenLeft = new Map(alreadyTaken ?? [])
  const haveLeft = new Map<string, number>()
  return [...lines.values()]
    .map(line => {
      const taken = takenLeft.get(line.itemId) ?? 0
      const toTake = line.ticked ? line.amount : line.amount + (outAlready.get(line.key) ?? 0)
      const fromTaken = Math.min(toTake, taken)
      takenLeft.set(line.itemId, taken - fromTaken)
      const have = haveLeft.get(line.itemId) ?? line.have
      const amount = round(Math.min(Math.max(0, toTake - fromTaken), have), line.unit)
      if (line.ticked) haveLeft.set(line.itemId, have - amount)
      return {
        ...line,
        amount,
        why: fromTaken > 0 ? [...line.why, `${round(fromTaken, line.unit)} ${line.unit} already taken out`] : line.why,
        ticked: line.ticked && amount > 0,
      }
    })
    .sort((a, b) => a.itemName.localeCompare(b.itemName))
}
