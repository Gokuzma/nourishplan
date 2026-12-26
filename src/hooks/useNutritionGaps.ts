import { awayMealMemberId, useAwayMeals } from './useAwayMeals'
import { useSlotSides } from './useSlotSides'
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { servingsInHouse } from '../utils/houseFood'
import { localToday } from '../utils/localDate'
import { useHousehold, useHouseholdMembers, useMemberProfiles } from './useHousehold'
import { useMealPlan, useMealPlanSlots } from './useMealPlan'
import { useNutritionTargets } from './useNutritionTargets'
import { useLatestGeneration } from './usePlanGeneration'
import { useHouseholdSchedules, useScheduleExceptions } from './useSchedule'
import { useMealGuests } from './useMealGuests'
import { useRecipes } from './useRecipes'
import { useInventoryItems } from './useInventory'
import { applyExceptions } from '../utils/schedule'
import { guestKey, guestsByMeal as guestsByMealOf, type MealGuests, type SlotGuests } from '../utils/guests'
import { houseItemId, weekPortions } from '../utils/planPortions'
import { DEFAULT_SLOTS, dayOfWeekFor } from '../utils/mealPlan'
import { resolveWeek } from '../../supabase/functions/_shared/slotSchedule'
import { mealTargets, type MemberWeek } from '../../supabase/functions/_shared/planPortions'
import { isOpenSlot, type SlotTarget } from '../utils/slotStates'
import type { WeeklyGap } from '../utils/nutritionGaps'

export interface MemberPortion extends MemberWeek {
  memberId: string
  memberName: string
  memberType: 'user' | 'profile'
  isChild?: boolean
  /** At one meal, when this person's servings there were set by hand: what the plan worked out. */
  plannedServings?: number
  /** One family serving (a parent's portion) in recipe servings, for saying servings as "1" and "½". */
  familyServing: number | null
}

/** A main meal still to come that is light at a normal portion, by name. */
export interface NamedLightMeal {
  dayIndex: number
  slotName: string
  mealName: string
  calories: number
  wanted: number
}

/** The date `days` after a YYYY-MM-DD date, by the calendar. */
function shiftDay(iso: string, days: number): string {
  const date = new Date(iso + 'T00:00:00')
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const NO_GAPS: WeeklyGap[] = []
const NO_MEMBERS: MemberPortion[] = []
const NO_EATERS = new Map<string, MemberPortion[]>()
const NO_LIGHT: NamedLightMeal[] = []
const NO_AWAY = new Map<string, { dayIndex: number; slotName: string }[]>()
const NO_SCALES = new Map<string, number>()
const NO_TARGETS = new Map<string, SlotTarget[]>()
const NO_GUESTS = new Map<string, SlotGuests>()
const NO_GUEST_MEALS = new Map<string, MealGuests>()

/**
 * Each member's portion for the planned week (recipe servings of every meal,
 * sized to their calorie target), where the plan still leaves them short of
 * calories or protein, who eats each slot, and how many times each slot's
 * recipe has to be made. The grocery list buys from the same portions.
 */
export function useNutritionGaps(planId: string | undefined, weekStart?: string) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const { data: slots } = useMealPlanSlots(planId)
  const { data: awayMeals } = useAwayMeals(planId)
  const { data: slotSides } = useSlotSides(planId)
  const { data: targets } = useNutritionTargets(householdId)
  const { data: members } = useHouseholdMembers()
  const { data: profiles } = useMemberProfiles()
  const { data: scheduleSlots } = useHouseholdSchedules(householdId)
  const { data: scheduleExceptions } = useScheduleExceptions(householdId, weekStart ?? '')
  const { data: recipes } = useRecipes()
  const { data: latestGen } = useLatestGeneration(planId)
  const { data: inventory } = useInventoryItems()
  // A week still to come shares the house's food with the week before it: what that week's
  // remaining meals take is not there for this one
  const earlierWeekStart = weekStart && weekStart > localToday() ? shiftDay(weekStart, -7) : ''
  const { data: earlierPlan } = useMealPlan(earlierWeekStart)
  const { data: earlierSlots } = useMealPlanSlots(earlierPlan?.id)
  const { data: earlierAway } = useAwayMeals(earlierPlan?.id)
  const { data: guestRows } = useMealGuests(householdId, weekStart ?? '')
  const { data: earlierGuestRows } = useMealGuests(householdId, earlierWeekStart)
  const { data: earlierExceptions } = useScheduleExceptions(householdId, earlierWeekStart)
  // Days closed already (this week and the one before): their food is out of the inventory, so they no longer draw on it
  const { data: closedDays } = useQuery({
    queryKey: ['day-closings', householdId, 'week', weekStart],
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase.from('day_closings').select('day').eq('household_id', householdId!).gte('day', shiftDay(weekStart!, -7)).lte('day', shiftDay(weekStart!, 6))
      if (error) throw error
      return (data ?? []).map(row => row.day)
    },
    enabled: !!householdId && !!weekStart && !!planId,
  })

  const portions = useMemo(() => {
    if (!slots || !targets || !members || !profiles || !weekStart) {
      return { gaps: NO_GAPS, lightMeals: NO_LIGHT, familyServing: null, members: NO_MEMBERS, eatersBySlotId: NO_EATERS, cookScaleBySlotId: NO_SCALES, plannedCookScaleBySlotId: NO_SCALES, targetsBySlotId: NO_TARGETS, awaySlotsByMember: NO_AWAY, guestsBySlotId: NO_GUESTS, guestsByMeal: NO_GUEST_MEALS }
    }

    const roster = [
      ...members.map(m => ({
        id: m.user_id,
        isChild: false,
        type: 'user' as const,
        name: m.profiles?.display_name ?? m.user_id.slice(0, 8),
      })),
      ...profiles.map(p => ({ id: p.id, isChild: !!p.is_child, type: 'profile' as const, name: p.name })),
    ]
    // Past days, and days closed, have been eaten and taken out of the inventory
    const today = localToday()
    const settledIn = (start: string) => new Set([0, 1, 2, 3, 4, 5, 6].filter(day => shiftDay(start, day) < today || (closedDays ?? []).includes(shiftDay(start, day))))
    const settledDays = settledIn(weekStart)
    const awayPortions = (list: typeof awayMeals) => (list ?? []).map(meal => ({
      day_index: meal.day_index,
      slot_name: meal.slot_name,
      memberId: awayMealMemberId(meal),
      perServing: { calories: Number(meal.calories), protein: Number(meal.protein_g), fat: Number(meal.fat_g), carbs: Number(meal.carbs_g) },
    }))
    const houseItems = new Map((inventory ?? []).map(item => [item.id, { unit: item.unit, servings_per_unit: item.servings_per_unit, is_leftover: item.is_leftover, servings_left: servingsInHouse(item) }]))
    // What the week before still has to eat of the house's food comes off first
    if (earlierWeekStart && earlierSlots && earlierSlots.length > 0) {
      const earlierSettled = settledIn(earlierWeekStart)
      const earlier = weekPortions(
        earlierSlots, resolveWeek(applyExceptions(scheduleSlots ?? [], earlierExceptions ?? []), roster), earlierWeekStart, roster.map(r => r.id), targets,
        awayPortions(earlierAway), [], houseItems, earlierSettled, guestsByMealOf(earlierGuestRows ?? [], earlierWeekStart),
      )
      earlierSlots.forEach((slot, index) => {
        const item = houseItems.get(houseItemId(slot) ?? '')
        if (!item || earlierSettled.has(slot.day_index) || item.servings_left == null) return
        const taken = [...earlier.eaterServingsBySlot[index].values()].reduce((sum, servings) => sum + servings, earlier.guestServingsBySlot[index])
        item.servings_left = Math.max(0, item.servings_left - taken)
      })
    }
    const table = resolveWeek(applyExceptions(scheduleSlots ?? [], scheduleExceptions ?? []), roster)
    const guestsByMeal = guestsByMealOf(guestRows ?? [], weekStart)
    const { guestServingsBySlot, week, eaterIdsBySlot, servingsBySlot, plannedServingsBySlot, memberServingsBySlot, eaterServingsBySlot, familyServing, lightMeals: light } = weekPortions(
      slots, table, weekStart, roster.map(r => r.id), targets,
      awayPortions(awayMeals),
      (slotSides ?? []).map(side => ({
        day_index: side.day_index,
        slot_name: side.slot_name,
        perServing: { calories: Number(side.calories), protein: Number(side.protein_g), fat: Number(side.fat_g), carbs: Number(side.carbs_g) },
        notFor: side.not_for ?? [],
        byShare: side.by_share,
      })),
      houseItems,
      settledDays,
      guestsByMeal,
    )

    const memberPortions: MemberPortion[] = roster.map(r => ({
      memberId: r.id,
      memberName: r.name,
      memberType: r.type,
      isChild: r.isChild,
      ...week.get(r.id)!,
      familyServing,
    }))
    const portionById = new Map(memberPortions.map(m => [m.memberId, m]))

    const gaps: WeeklyGap[] = memberPortions.flatMap(member =>
      member.short.map(nutrient => {
        const target = targets.find(t => t.user_id === member.memberId || t.member_profile_id === member.memberId)
        const weeklyTarget = ((nutrient === 'calories' ? target?.calories : target?.protein_g) ?? 0) * 7
        const percentOfTarget = member.percent[nutrient] ?? 0
        return {
          memberId: member.memberId,
          memberName: member.memberName,
          nutrient,
          weeklyTarget,
          weeklyActual: weeklyTarget * percentOfTarget,
          percentOfTarget,
        }
      }),
    )

    const servingsByRecipeId = new Map((recipes ?? []).map(recipe => [recipe.id, recipe.servings]))
    const eatersBySlotId = new Map<string, MemberPortion[]>()
    const cookScaleBySlotId = new Map<string, number>()
    // What the plan itself works out, before servings set by hand on a meal's card
    const plannedCookScaleBySlotId = new Map<string, number>()
    // A meal left open has no recipe to size: show what it should give each
    // person eating it instead (the slot's share of their daily targets).
    const targetsBySlotId = new Map<string, SlotTarget[]>()
    const guestsBySlotId = new Map<string, SlotGuests>()
    slots.forEach((slot, index) => {
      const guests = guestsByMeal.get(guestKey(slot.day_index, slot.slot_name))
      if (guests && slot.meals) guestsBySlotId.set(slot.id, { ...guests, servings: guestServingsBySlot[index] })
      if (isOpenSlot(slot)) {
        targetsBySlotId.set(slot.id, eaterIdsBySlot[index].flatMap(id => {
          const target = targets.find(t => t.user_id === id || t.member_profile_id === id)
          const share = mealTargets({ id, calories: target?.calories ?? null, protein_g: target?.protein_g, carbs_g: target?.carbs_g, fat_g: target?.fat_g }, slot.slot_name)
          return share.calories === null ? [] : [{ memberId: id, memberName: roster.find(r => r.id === id)?.name ?? '', ...share }]
        }))
      }
      if (!slot.meals) return
      const houseFood = slot.fill_source === 'ready_meal' || slot.meals.meal_items.some(item => String(item.item_id).startsWith('ready:'))
      // A person's servings set by hand at this meal replace their usual portion here
      eatersBySlotId.set(slot.id, eaterIdsBySlot[index].map(id => portionById.get(id)).filter((m): m is MemberPortion => !!m).map(member => {
        const set = memberServingsBySlot[index].get(member.memberId)
        // A food from the house is counted in its own servings (a pack, 2 waffles), not a parent's portion
        const own = houseFood ? { familyServing: null } : {}
        if (set !== undefined) return { ...member, ...own, servings: set, plannedServings: member.servings }
        return { ...member, ...own, servings: eaterServingsBySlot[index].get(member.memberId) ?? member.servings }
      }))
      // Leftovers and ready meals are not cooked at this meal
      if (slot.fill_source === 'leftover' || slot.fill_source === 'ready_meal') return
      const recipeItem = slot.meals.meal_items.find(item => item.item_type === 'recipe')
      const makes = recipeItem ? servingsByRecipeId.get(recipeItem.item_id) : undefined
      if (makes && makes > 0) {
        cookScaleBySlotId.set(slot.id, servingsBySlot[index] / makes)
        plannedCookScaleBySlotId.set(slot.id, plannedServingsBySlot[index] / makes)
      }
    })

    // The meals each person is marked away for in their schedule this week
    // (not at home and not taking a packed meal): where a meal out can be added.
    const awaySlotsByMember = new Map<string, { dayIndex: number; slotName: string }[]>()
    for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
      for (const slotName of DEFAULT_SLOTS) {
        const resolved = table.get(`${dayOfWeekFor(weekStart, dayIndex)}:${slotName === 'Snacks' ? 'Snack' : slotName}`)
        if (!resolved) continue
        for (const person of roster) {
          if (resolved.homeIds.includes(person.id) || resolved.packedIds.includes(person.id)) continue
          awaySlotsByMember.set(person.id, [...(awaySlotsByMember.get(person.id) ?? []), { dayIndex, slotName }])
        }
      }
    }

    const lightMeals: NamedLightMeal[] = light
      .map(meal => ({ dayIndex: slots[meal.slotIndex].day_index, slotName: slots[meal.slotIndex].slot_name, mealName: slots[meal.slotIndex].meals?.name ?? '', calories: meal.calories, wanted: meal.wanted }))
      .sort((a, b) => a.dayIndex - b.dayIndex || DEFAULT_SLOTS.indexOf(a.slotName as typeof DEFAULT_SLOTS[number]) - DEFAULT_SLOTS.indexOf(b.slotName as typeof DEFAULT_SLOTS[number]))

    return { gaps, lightMeals, familyServing, members: memberPortions.filter(m => m.percent.calories !== null), eatersBySlotId, cookScaleBySlotId, plannedCookScaleBySlotId, targetsBySlotId, awaySlotsByMember, guestsBySlotId, guestsByMeal }
  }, [guestRows, earlierGuestRows, slots, targets, members, profiles, scheduleSlots, scheduleExceptions, recipes, weekStart, awayMeals, slotSides, inventory, closedDays, earlierWeekStart, earlierSlots, earlierAway, earlierExceptions])

  return { ...portions, hasGeneration: !!latestGen, latestGeneration: latestGen }
}
