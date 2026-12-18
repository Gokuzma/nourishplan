import {
  familyServing,
  planWeek,
  servingsToCook,
  slotShare,
  type Macros,
  type MemberWeek,
  type PortionMember,
} from '../../supabase/functions/_shared/planPortions'
import { fullPortionCalories } from '../../supabase/functions/_shared/recipeServings'
import { mealEaterIds, type ResolvedSlot } from '../../supabase/functions/_shared/slotSchedule'
import { dayOfWeekFor } from './mealPlan'

interface MacroItem {
  /** "ready:<inventory item id>" for a food from the house. */
  item_id?: string
  quantity_grams: number
  calories_per_100g: number
  protein_per_100g: number
  fat_per_100g: number
  carbs_per_100g: number
}

export interface PortionSlot {
  day_index: number
  slot_name: string
  extra_portions: number
  /** Extra servings this meal makes for the freezer. */
  freezer_portions?: number
  /** Set when this slot eats the leftovers of another slot (see leftoverSources). */
  leftover_of_day?: number | null
  leftover_of_slot?: string | null
  /** Servings to make set by hand on the meal's card, kept while the slot has the meal it was set for. */
  cook_servings?: number | null
  cook_servings_meal_id?: string | null
  /** One person's servings at this meal, set by hand on the meal's card: { member id: servings }. */
  member_servings?: unknown
  member_servings_meal_id?: string | null
  meal_id?: string | null
  fill_source?: string | null
  meals: { meal_items: MacroItem[] } | null
}

/** A food from the house, as far as portions need it: how it is counted. */
export interface HouseItem {
  unit: string
  servings_per_unit?: number | null
  /** Leftovers packed away (a frozen pack of a dish): always shared out of, never one each. */
  is_leftover?: boolean | null
}

/** True for a food from the house that is shared out of (a box, a can, a leftover pack), not eaten one each. */
export function isSharedHouseItem(item: HouseItem): boolean {
  if (item.unit !== 'units' || item.is_leftover) return true
  return (Number(item.servings_per_unit) > 0 ? Number(item.servings_per_unit) : 1) >= SHARED_CONTAINER
}

// An item that holds this many servings or more is shared out of (a box of Kraft Dinner, a can
// of peaches); one that holds less is eaten whole, one each (a waffle, a snack bag, a frozen pack)
const SHARED_CONTAINER = 2

/** The inventory item a slot's meal is, when it is a food from the house. */
export function houseItemId(slot: Pick<PortionSlot, 'meals'>): string | null {
  const ready = slot.meals?.meal_items.find(item => item.item_id?.startsWith('ready:'))
  return ready ? ready.item_id!.slice('ready:'.length) : null
}

/**
 * Each eater's servings of a food from the house, in round amounts. A container shared out of
 * (Kraft Dinner) is made a whole number of times, and people get their share of it: 2 boxes for two
 * parents and a child at half are 2/5, 2/5 and 1/5. Things eaten one at a time are whole ones each,
 * and nobody eating gets none. A bag that holds far more than the meal wants is not made whole:
 * each takes round servings out of it. `total`, set by hand, is shared the same way. `portions` are
 * the servings the targets give (a parent's 1.7), `shares` the family servings (1, 1, 1/2).
 */
export function houseServings(item: HouseItem, eaterIds: string[], portions: Map<string, number>, shares: Map<string, number>, total: number | null): Map<string, number> {
  const perUnit = item.unit === 'units' ? (Number(item.servings_per_unit) > 0 ? Number(item.servings_per_unit) : 1) : null
  const shareOf = (id: string) => shares.get(id) ?? portions.get(id) ?? 1
  const shareSum = eaterIds.reduce((sum, id) => sum + shareOf(id), 0)
  if (eaterIds.length === 0 || shareSum <= 0) return new Map()
  if (!isSharedHouseItem(item) && perUnit !== null) {
    // One at a time: whole ones each, at least one
    const pieces = total !== null ? Math.round(total / perUnit) : null
    return new Map(eaterIds.map(id => {
      const exact = pieces !== null ? (pieces * shareOf(id)) / shareSum : (portions.get(id) ?? 1) / perUnit
      return [id, Math.max(1, Math.round(exact)) * perUnit]
    }))
  }
  // Shared out of: a whole number of containers (or whole servings, for food by weight)
  const wanted = eaterIds.reduce((sum, id) => sum + (portions.get(id) ?? 1), 0)
  const step = perUnit ?? 1
  const whole = Math.max(1, Math.round(wanted / step)) * step
  // A big bag (15 servings of chicken strips for a lunch that wants 7) is not finished at one
  // meal: when whole containers miss the meal by more than a third, each takes round servings
  if (total === null && perUnit !== null && !item.is_leftover && Math.abs(whole - wanted) > wanted / 3) {
    return new Map(eaterIds.map(id => [id, Math.max(0.5, Math.round((portions.get(id) ?? 1) * 2) / 2)]))
  }
  const made = total ?? whole
  return new Map(eaterIds.map(id => [id, (made * shareOf(id)) / shareSum]))
}

/** Each person's servings set by hand for a slot's meal, when they still apply to the meal in it. */
export function memberServingsSet(slot: Pick<PortionSlot, 'member_servings' | 'member_servings_meal_id' | 'meal_id'>): Map<string, number> {
  const set = new Map<string, number>()
  if (!slot.meal_id || slot.member_servings_meal_id !== slot.meal_id) return set
  const stored = slot.member_servings
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return set
  for (const [memberId, value] of Object.entries(stored as Record<string, unknown>)) {
    const servings = Number(value)
    if (Number.isFinite(servings) && servings >= 0) set.set(memberId, servings)
  }
  return set
}

/** The servings set by hand for a slot's meal, when they still apply to the meal in it. */
export function cookServingsSet(slot: Pick<PortionSlot, 'cook_servings' | 'cook_servings_meal_id' | 'meal_id'>): number | null {
  const servings = Number(slot.cook_servings)
  return servings > 0 && !!slot.meal_id && slot.cook_servings_meal_id === slot.meal_id ? servings : null
}

export interface TargetRow {
  user_id: string | null
  member_profile_id: string | null
  calories: number | null
  protein_g: number | null
  carbs_g: number | null
  fat_g: number | null
  portion_same_as?: string | null
  portion_fraction?: number | null
}

/** A meal one person eats away from home: it counts for them as described. */
export interface AwayPortion {
  day_index: number
  slot_name: string
  memberId: string
  perServing: Macros
}

/** A side added to a slot's meal: one serving for everyone eating that meal. */
export interface SidePortion {
  day_index: number
  slot_name: string
  perServing: Macros
  /** People eating the meal who are left out of this. */
  notFor?: string[]
  /** Each person has their share of a full portion of it (a child's half), when shares are set. */
  byShare?: boolean
}

export interface WeekPortions {
  /** Each household member's portion and how the planned meals meet their targets. */
  week: Map<string, MemberWeek>
  /** The people eating each slot's meal, in the order of the slots given. */
  eaterIdsBySlot: string[][]
  /** Recipe servings to cook for each slot: its eaters, its extra portions
   *  (for leftovers and for the freezer) and the eaters of any slot linked to it as leftovers. A linked slot cooks 0. */
  servingsBySlot: number[]
  /** The same, as the plan works them out, before any servings set by hand. */
  plannedServingsBySlot: number[]
  /** Each person's servings set by hand at each slot's meal, in the order of the slots given. */
  memberServingsBySlot: Map<string, number>[]
  /** Each eater's servings at each slot's meal: as set by hand, else their portion, made to share a total set by hand (2 packs). */
  eaterServingsBySlot: Map<string, number>[]
  /** One recipe serving in family servings (1 is a parent's portion): recipe servings × this. Null with no targets. */
  familyServing: number | null
}

/** One serving of a slot's meal: a recipe item is stored as 100 g at per-serving values. */
export function mealPerServing(meal: { meal_items: MacroItem[] } | null): Macros {
  const total = { calories: 0, protein: 0, fat: 0, carbs: 0 }
  for (const item of meal?.meal_items ?? []) {
    const factor = item.quantity_grams / 100
    total.calories += item.calories_per_100g * factor
    total.protein += item.protein_per_100g * factor
    total.fat += item.fat_per_100g * factor
    total.carbs += item.carbs_per_100g * factor
  }
  return total
}

/**
 * Portions for a planned week, as the Plan page shows them and the grocery
 * list buys them. `table` is the resolved schedule (resolveWeek), keyed
 * `${day_of_week}:${slot_name}`; a meal it does not cover is a full table.
 */
export function weekPortions(
  slots: PortionSlot[],
  table: Map<string, ResolvedSlot>,
  weekStart: string,
  rosterIds: string[],
  targets: TargetRow[],
  awayMeals: AwayPortion[] = [],
  sides: SidePortion[] = [],
  houseItems: Map<string, HouseItem> = new Map(),
): WeekPortions {
  const eaterIdsBySlot = slots.map(slot => {
    // Schedule rows say "Snack"; the plan grid says "Snacks" (L-008)
    const resolved = table.get(`${dayOfWeekFor(weekStart, slot.day_index)}:${slot.slot_name === 'Snacks' ? 'Snack' : slot.slot_name}`)
    const atTable = resolved ? mealEaterIds(resolved) : rosterIds
    // Someone eating out at this meal is not eating the one cooked at home
    const out = new Set(awayMeals.filter(meal => meal.day_index === slot.day_index && meal.slot_name === slot.slot_name).map(meal => meal.memberId))
    return out.size > 0 ? atTable.filter(id => !out.has(id)) : atTable
  })
  const members: PortionMember[] = rosterIds.map(id => {
    const target = targets.find(t => t.user_id === id || t.member_profile_id === id)
    return {
      id,
      calories: target?.calories ?? null,
      protein_g: target?.protein_g ?? null,
      carbs_g: target?.carbs_g ?? null,
      fat_g: target?.fat_g ?? null,
      sameAs: target?.portion_same_as ?? null,
      fraction: target?.portion_fraction != null ? Number(target.portion_fraction) : null,
    }
  })
  const awayAndSides = [
    ...awayMeals.map(meal => ({ slot_name: meal.slot_name, perServing: meal.perServing, eaterIds: [meal.memberId], fixed: true })),
    // A side goes to whoever eats the slot's meal
    ...sides.flatMap(side => {
      const index = slots.findIndex(slot => slot.day_index === side.day_index && slot.slot_name === side.slot_name && slot.meals)
      if (index < 0) return []
      const having = eaterIdsBySlot[index].filter(id => !(side.notFor ?? []).includes(id))
      if (!side.byShare) return [{ slot_name: side.slot_name, perServing: side.perServing, eaterIds: having, fixed: true, side: true }]
      return having.map(id => {
        const share = members.find(member => member.id === id)?.fraction ?? 1
        const one = side.perServing
        return { slot_name: side.slot_name, perServing: { calories: one.calories * share, protein: one.protein * share, fat: one.fat * share, carbs: one.carbs * share }, eaterIds: [id], fixed: true, side: true }
      })
    }),
  ]
  const perServingBySlot = slots.map(slot => mealPerServing(slot.meals))
  let week = planWeek(
    [
      ...slots.map((slot, index) => ({
        slot_name: slot.slot_name,
        perServing: perServingBySlot[index],
        eaterIds: eaterIdsBySlot[index],
      })),
      ...awayAndSides,
    ],
    members,
  )
  // Set when everyone is served a set share of a full portion (a parent 1, a child 1/2) and
  // recipes are sized by the meal: the calories a day one full portion feeds
  const fullCalories = fullPortionCalories(members)
  // A slot linked as leftovers is cooked at its source, when that meal exists.
  const indexByPosition = new Map(slots.map((slot, index) => [`${slot.day_index}:${slot.slot_name}`, index]))
  const sourceIndexBySlot = slots.map(slot => {
    if (slot.leftover_of_day == null || !slot.leftover_of_slot || !slot.meals) return -1
    const sourceIndex = indexByPosition.get(`${slot.leftover_of_day}:${slot.leftover_of_slot}`)
    return sourceIndex !== undefined && slots[sourceIndex].meals ? sourceIndex : -1
  })
  // Foods from the house in round amounts: whole boxes shared out, or whole pieces each
  const portionsById = new Map([...week].map(([id, worked]) => [id, worked.servings]))
  const sharesById = new Map([...week].flatMap(([id, worked]) => (worked.share !== null ? [[id, worked.share] as [string, number]] : [])))
  const houseBySlot = slots.map((slot, index) => {
    const itemId = houseItemId(slot)
    const item = itemId ? houseItems.get(itemId) : undefined
    if (!item) return null
    // With meal-sized servings, a box or can shared out is as much as the meal should give its
    // eaters (2 boxes of Kraft Dinner for a dinner); a thing eaten one each is one of its servings
    const calories = perServingBySlot[index].calories
    const wanted = fullCalories !== null && isSharedHouseItem(item) && calories > 0
      ? new Map(eaterIdsBySlot[index].map(id => [id, ((sharesById.get(id) ?? 1) * slotShare(slot.slot_name) * fullCalories) / calories]))
      : portionsById
    return { item, wanted, planned: houseServings(item, eaterIdsBySlot[index], wanted, sharesById, null) }
  })
  const plannedServingsBySlot = slots.map((slot, index) => {
    if (sourceIndexBySlot[index] >= 0) return 0
    const house = houseBySlot[index]
    if (house) return [...house.planned.values()].reduce((sum, servings) => sum + servings, 0) + servingsToCook([], slot.extra_portions + (slot.freezer_portions ?? 0), week)
    const eaterIds = [...eaterIdsBySlot[index]]
    sourceIndexBySlot.forEach((sourceIndex, linkedIndex) => {
      if (sourceIndex === index) eaterIds.push(...eaterIdsBySlot[linkedIndex])
    })
    const extra = slot.extra_portions + (slot.freezer_portions ?? 0)
    const servings = servingsToCook(eaterIds, extra, week)
    // Extra portions (leftovers, the freezer) count at the family's average share, which leaves
    // thirds with set shares: what is made goes up to the next half serving, never short
    return fullCalories !== null && extra > 0 ? Math.ceil(servings * 2 - 1e-6) / 2 : servings
  })
  // One person's servings set by hand at a meal change only their own portion: what is
  // cooked (and bought for) stays as planned
  const memberServingsBySlot = slots.map(memberServingsSet)
  // Servings to make set by hand on the meal's card are what is made (and bought for)
  const servingsBySlot = slots.map((slot, index) => plannedServingsBySlot[index] > 0 ? cookServingsSet(slot) ?? plannedServingsBySlot[index] : plannedServingsBySlot[index])
  // When the whole amount is set by hand (2 packs for everyone), people's portions share it
  const eaterServingsBySlot = slots.map((slot, index) => {
    const handSet = memberServingsBySlot[index]
    const house = houseBySlot[index]
    if (house) {
      const set = cookServingsSet(slot)
      const shared = set !== null ? houseServings(house.item, eaterIdsBySlot[index], house.wanted, sharesById, set) : house.planned
      return new Map(eaterIdsBySlot[index].map(id => [id, handSet.get(id) ?? shared.get(id) ?? 1]))
    }
    const planned = plannedServingsBySlot[index]
    const factor = planned > 0 && cookServingsSet(slot) !== null ? servingsBySlot[index] / planned : 1
    return new Map(eaterIdsBySlot[index].map(id => [id, handSet.get(id) ?? (week.get(id)?.servings ?? 1) * factor]))
  })
  // With set shares nobody's portion is fitted to the plan, so the week is measured on what each
  // person really gets: a share of two boxes, an amount set by hand
  if (fullCalories !== null) {
    const scaled = (one: Macros, servings: number): Macros => ({ calories: one.calories * servings, protein: one.protein * servings, fat: one.fat * servings, carbs: one.carbs * servings })
    week = planWeek(
      [
        ...slots.flatMap((slot, index) => eaterIdsBySlot[index].map(id => ({
          slot_name: slot.slot_name,
          perServing: scaled(perServingBySlot[index], eaterServingsBySlot[index].get(id) ?? 1),
          eaterIds: [id],
          fixed: true,
        }))),
        ...awayAndSides,
      ],
      members,
    )
  }
  return { week, eaterIdsBySlot, servingsBySlot, plannedServingsBySlot, memberServingsBySlot, eaterServingsBySlot, familyServing: familyServing(week) }
}
