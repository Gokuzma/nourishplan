import {
  familyServing,
  planWeek,
  servingsToCook,
  type Macros,
  type MemberWeek,
  type PortionMember,
} from '../../supabase/functions/_shared/planPortions'
import { slotShare } from '../../supabase/functions/_shared/planPortions'
import { fullPortionCalories } from '../../supabase/functions/_shared/recipeServings'
import { houseServings, houseWanted, type HouseItem } from '../../supabase/functions/_shared/houseServings'
import { mealEaterIds, type ResolvedSlot } from '../../supabase/functions/_shared/slotSchedule'
import { dayOfWeekFor } from './mealPlan'
import { guestIds, guestKey, guestServing, type MealGuests } from './guests'
import { plannerLeftoversOf } from './slotStates'

export { houseServings, isSharedHouseItem, type HouseItem } from '../../supabase/functions/_shared/houseServings'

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
  /** Leftovers of a meal cooked before this week: nothing is cooked for it here. */
  cooked_on?: string | null
  meals: { meal_items: MacroItem[] } | null
}

/** The inventory item a slot's meal is, when it is a food from the house. */
export function houseItemId(slot: Pick<PortionSlot, 'meals'>): string | null {
  const ready = slot.meals?.meal_items.find(item => item.item_id?.startsWith('ready:'))
  return ready ? ready.item_id!.slice('ready:'.length) : null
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

/** A main meal giving a full portion less than this share of what the meal should is light: a side or a snack is worth adding. */
export const LIGHT_MEAL = 0.7

export interface LightMeal {
  /** The meal, by its place in the slots given. */
  slotIndex: number
  /** What a full portion of it gives, with its sides. */
  calories: number
  /** What the meal should give a full portion. */
  wanted: number
}

export interface WeekPortions {
  /** Main meals still to come that are light on their own at a normal portion. Empty unless everyone is served a set share. */
  lightMeals: LightMeal[]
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
  /** The servings the guests at each slot's meal have between them, in the order of the slots given. */
  guestServingsBySlot: number[]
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
  /** Days of the week (day_index) whose meals are eaten and out of the house's stock already. */
  settledDays: ReadonlySet<number> = new Set(),
  /** People from outside the household at a meal, by guestKey: cooked for, and nothing else. */
  guests: ReadonlyMap<string, MealGuests> = new Map(),
): WeekPortions {
  const eaterIdsBySlot = slots.map(slot => {
    // Schedule rows say "Snack"; the plan grid says "Snacks" (L-008)
    const resolved = table.get(`${dayOfWeekFor(weekStart, slot.day_index)}:${slot.slot_name === 'Snacks' ? 'Snack' : slot.slot_name}`)
    const atTable = resolved ? mealEaterIds(resolved) : rosterIds
    // Someone eating out at this meal is not eating the one cooked at home
    const out = new Set(awayMeals.filter(meal => meal.day_index === slot.day_index && meal.slot_name === slot.slot_name).map(meal => meal.memberId))
    return out.size > 0 ? atTable.filter(id => !out.has(id)) : atTable
  })
  const guestIdsBySlot = slots.map(slot => guestIds(guests.get(guestKey(slot.day_index, slot.slot_name))))
  // Everyone the meal has to feed
  const tableIdsBySlot = slots.map((_, index) => [...eaterIdsBySlot[index], ...guestIdsBySlot[index]])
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
  // The planner's own leftovers were cooked for the family with the meal they come from (its extra
  // portions). Guests added to them since are cooked for there too
  const guestSourceIndexBySlot = slots.map((slot, index) => {
    if (sourceIndexBySlot[index] >= 0 || slot.fill_source !== 'leftover' || guestIdsBySlot[index].length === 0) return -1
    const placed = slots.map((each, position) => ({ day_index: each.day_index, slot_name: each.slot_name, meal_id: each.meal_id ?? null, fill_source: each.fill_source ?? null, cooked_on: each.cooked_on ?? null, position }))
    return placed.findLast(source => source.fill_source !== 'leftover' && source.fill_source !== 'ready_meal'
      && plannerLeftoversOf(placed, source.day_index, source.slot_name, source.meal_id).some(fed => fed.position === index))?.position ?? -1
  })
  // Foods from the house in round amounts: whole boxes shared out, or whole pieces each
  const portionsById = new Map([...week].map(([id, worked]) => [id, worked.servings]))
  const sharesById = new Map([...week].flatMap(([id, worked]) => (worked.share !== null ? [[id, worked.share] as [string, number]] : [])))
  // A food from the house is planned no further than the house holds it: the week's meals take
  // from its stock in the order they are eaten. Meals of days already settled (past, or closed)
  // have been taken out of the stock, so they neither draw on it nor are held to it.
  const SLOT_ORDER = ['Breakfast', 'Lunch', 'Dinner', 'Snacks']
  const inEatingOrder = slots.map((_, index) => index).sort((a, b) =>
    slots[a].day_index - slots[b].day_index || SLOT_ORDER.indexOf(slots[a].slot_name) - SLOT_ORDER.indexOf(slots[b].slot_name))
  const leftByItem = new Map<string, number>()
  const houseBySlot: ({ item: HouseItem; wanted: Map<string, number>; planned: Map<string, number> } | null)[] = slots.map(() => null)
  for (const index of inEatingOrder) {
    const slot = slots[index]
    const itemId = houseItemId(slot)
    const item = itemId ? houseItems.get(itemId) : undefined
    if (!itemId || !item) continue
    const wanted = houseWanted(item, perServingBySlot[index].calories, tableIdsBySlot[index], slot.slot_name, portionsById, sharesById, fullCalories)
    const counted = Number(item.servings_left) > 0 && !settledDays.has(slot.day_index)
    const stock = counted ? leftByItem.get(itemId) ?? Number(item.servings_left) : null
    // With none left for this meal (two meals planned from one box) it shows as planned, not as nothing
    const planned = houseServings(item, tableIdsBySlot[index], wanted, sharesById, null, stock !== null && stock > 0.05 ? stock : null)
    if (stock !== null) {
      const taken = cookServingsSet(slot) ?? [...planned.values()].reduce((sum, servings) => sum + servings, 0)
      leftByItem.set(itemId, Math.max(0, stock - taken))
    }
    houseBySlot[index] = { item, wanted, planned }
  }
  const plannedServingsBySlot = slots.map((slot, index) => {
    if (sourceIndexBySlot[index] >= 0 || slot.cooked_on) return 0
    const house = houseBySlot[index]
    if (house) return [...house.planned.values()].reduce((sum, servings) => sum + servings, 0) + servingsToCook([], slot.extra_portions + (slot.freezer_portions ?? 0), week)
    const eaterIds = [...tableIdsBySlot[index]]
    sourceIndexBySlot.forEach((sourceIndex, linkedIndex) => {
      if (sourceIndex === index) eaterIds.push(...tableIdsBySlot[linkedIndex])
    })
    guestSourceIndexBySlot.forEach((sourceIndex, fedIndex) => {
      if (sourceIndex === index) eaterIds.push(...guestIdsBySlot[fedIndex])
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
  // When the whole amount of a food from the house is set by hand (2 packs for everyone), people's
  // portions share it. A recipe made bigger by hand (6 servings, for guests) leaves the family's
  // portions as they are and the rest is spare; made smaller, everyone gets less
  const guestServingsBySlot = slots.map(() => 0)
  const eaterServingsBySlot = slots.map((slot, index) => {
    const handSet = memberServingsBySlot[index]
    const house = houseBySlot[index]
    if (house) {
      const set = cookServingsSet(slot)
      const shared = set !== null ? houseServings(house.item, tableIdsBySlot[index], house.wanted, sharesById, set) : house.planned
      guestServingsBySlot[index] = guestIdsBySlot[index].reduce((sum, id) => sum + (shared.get(id) ?? 0), 0)
      return new Map(eaterIdsBySlot[index].map(id => [id, handSet.get(id) ?? shared.get(id) ?? 1]))
    }
    const planned = plannedServingsBySlot[index]
    const factor = planned > 0 && cookServingsSet(slot) !== null ? Math.min(1, servingsBySlot[index] / planned) : 1
    guestServingsBySlot[index] = guestIdsBySlot[index].reduce((sum, id) => sum + (guestServing(id) ?? 1) * factor, 0)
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
  // Portions are normal ones, not stretched to the calories: name the meals that leave a gap
  const lightMeals: LightMeal[] = fullCalories === null ? [] : slots.flatMap((slot, slotIndex) => {
    if (!slot.meals || slot.slot_name === 'Snacks' || settledDays.has(slot.day_index) || !(perServingBySlot[slotIndex].calories > 0)) return []
    const eater = eaterIdsBySlot[slotIndex].map(id => members.find(member => member.id === id)).filter(member => !!member?.fraction).sort((a, b) => b!.fraction! - a!.fraction!)[0]
    if (!eater) return []
    const share = eater.fraction!
    const own = perServingBySlot[slotIndex].calories * (eaterServingsBySlot[slotIndex].get(eater.id) ?? share)
    const withSides = sides
      .filter(side => side.day_index === slot.day_index && side.slot_name === slot.slot_name && !(side.notFor ?? []).includes(eater.id))
      .reduce((sum, side) => sum + side.perServing.calories * (side.byShare ? share : 1), own)
    const calories = Math.round(withSides / share)
    const wanted = Math.round(fullCalories * slotShare(slot.slot_name))
    return calories < wanted * LIGHT_MEAL ? [{ slotIndex, calories, wanted }] : []
  })
  return { lightMeals, week, eaterIdsBySlot, servingsBySlot, plannedServingsBySlot, memberServingsBySlot, eaterServingsBySlot, guestServingsBySlot, familyServing: familyServing(week) }
}
