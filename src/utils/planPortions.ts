import {
  familyServing,
  planWeek,
  servingsToCook,
  type Macros,
  type MemberWeek,
  type PortionMember,
} from '../../supabase/functions/_shared/planPortions'
import { mealEaterIds, type ResolvedSlot } from '../../supabase/functions/_shared/slotSchedule'
import { dayOfWeekFor } from './mealPlan'

interface MacroItem {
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
  meals: { meal_items: MacroItem[] } | null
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
  const week = planWeek(
    [
      ...slots.map((slot, index) => ({
        slot_name: slot.slot_name,
        perServing: mealPerServing(slot.meals),
        eaterIds: eaterIdsBySlot[index],
      })),
      ...awayMeals.map(meal => ({ slot_name: meal.slot_name, perServing: meal.perServing, eaterIds: [meal.memberId], fixed: true })),
      // A side goes to whoever eats the slot's meal
      ...sides.flatMap(side => {
        const index = slots.findIndex(slot => slot.day_index === side.day_index && slot.slot_name === side.slot_name && slot.meals)
        return index < 0 ? [] : [{ slot_name: side.slot_name, perServing: side.perServing, eaterIds: eaterIdsBySlot[index].filter(id => !(side.notFor ?? []).includes(id)), fixed: true, side: true }]
      }),
    ],
    members,
  )
  // A slot linked as leftovers is cooked at its source, when that meal exists.
  const indexByPosition = new Map(slots.map((slot, index) => [`${slot.day_index}:${slot.slot_name}`, index]))
  const sourceIndexBySlot = slots.map(slot => {
    if (slot.leftover_of_day == null || !slot.leftover_of_slot || !slot.meals) return -1
    const sourceIndex = indexByPosition.get(`${slot.leftover_of_day}:${slot.leftover_of_slot}`)
    return sourceIndex !== undefined && slots[sourceIndex].meals ? sourceIndex : -1
  })
  const plannedServingsBySlot = slots.map((slot, index) => {
    if (sourceIndexBySlot[index] >= 0) return 0
    const eaterIds = [...eaterIdsBySlot[index]]
    sourceIndexBySlot.forEach((sourceIndex, linkedIndex) => {
      if (sourceIndex === index) eaterIds.push(...eaterIdsBySlot[linkedIndex])
    })
    return servingsToCook(eaterIds, slot.extra_portions + (slot.freezer_portions ?? 0), week)
  })
  // One person's servings set by hand at a meal change only their own portion: what is
  // cooked (and bought for) stays as planned
  const memberServingsBySlot = slots.map(memberServingsSet)
  // Servings to make set by hand on the meal's card are what is made (and bought for)
  const servingsBySlot = slots.map((slot, index) => plannedServingsBySlot[index] > 0 ? cookServingsSet(slot) ?? plannedServingsBySlot[index] : plannedServingsBySlot[index])
  // When the whole amount is set by hand (2 packs for everyone), people's portions share it
  const eaterServingsBySlot = slots.map((slot, index) => {
    const handSet = memberServingsBySlot[index]
    const planned = plannedServingsBySlot[index]
    const factor = planned > 0 && cookServingsSet(slot) !== null ? servingsBySlot[index] / planned : 1
    return new Map(eaterIdsBySlot[index].map(id => [id, handSet.get(id) ?? (week.get(id)?.servings ?? 1) * factor]))
  })
  return { week, eaterIdsBySlot, servingsBySlot, plannedServingsBySlot, memberServingsBySlot, eaterServingsBySlot, familyServing: familyServing(week) }
}
