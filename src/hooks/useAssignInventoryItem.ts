import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold, useHouseholdMembers, useMemberProfiles } from './useHousehold'
import { useHouseholdSchedules, useScheduleExceptions } from './useSchedule'
import { guestCount, type MealGuestRow } from '../utils/guests'
import { queryKeys } from '../lib/queryKeys'
import { applyExceptions } from '../utils/schedule'
import { dayOfWeekFor } from '../utils/mealPlan'
import { readyMealNote, readyMealServings } from '../../supabase/functions/_shared/eatSlotFill'
import { readyMealItemKey, readyMealItemRow, readyMealName, type HouseFoodRow } from '../../supabase/functions/_shared/houseFood'
import { mealEaters, resolveWeek } from '../../supabase/functions/_shared/slotSchedule'

const HOUSE_FOOD_COLUMNS = 'id, food_name, quantity_remaining, unit, unit_size, storage_location, is_leftover, expires_at, removed_at, eat_as_is, is_ready_meal, ready_meal_slots, serving_grams, servings_per_unit, serving_calories, serving_protein_g, serving_carbs_g, serving_fat_g'

/**
 * The meal that stands for an inventory item on the plan, made the way the
 * planner makes it (generate-plan, mealForReadyItem): found by its single food
 * item "ready:<inventory id>", created when there is none, and its item
 * rewritten with the item's per-serving nutrition as it is now.
 */
export async function mealForInventoryItem(item: HouseFoodRow, householdId: string, userId: string): Promise<string> {
  const mealName = readyMealName(item.food_name)
  const { data: existingItem, error: findError } = await supabase
    .from('meal_items')
    .select('meal_id, meals!inner(household_id, deleted_at)')
    .eq('item_type', 'food')
    .eq('item_id', readyMealItemKey(item.id))
    .eq('meals.household_id', householdId)
    .is('meals.deleted_at', null)
    .limit(1)
  if (findError) throw findError

  let mealId = (existingItem?.[0]?.meal_id as string | undefined) ?? null
  if (!mealId) {
    const { data: newMeal, error: mealError } = await supabase
      .from('meals')
      .insert({ household_id: householdId, name: mealName, created_by: userId })
      .select('id')
      .single()
    if (mealError || !newMeal) throw mealError ?? new Error('Failed to create the meal')
    mealId = newMeal.id as string
  }

  const { error: deleteError } = await supabase.from('meal_items').delete().eq('meal_id', mealId)
  if (deleteError) throw deleteError
  const { error: insertError } = await supabase
    .from('meal_items')
    .insert({ meal_id: mealId, ...readyMealItemRow(item, mealName) })
  if (insertError) throw insertError
  return mealId
}

/**
 * Mutation to put a food from the house (a ready meal or a snack in the
 * inventory) on one slot of the plan, as the planner does for a ready meal:
 * the slot holds the item's meal with fill_source 'ready_meal' and a note
 * saying where it is kept and how many of its servings the meal uses.
 * Inventory is not changed.
 */
export function useAssignInventoryItem(weekStart: string) {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const members = useHouseholdMembers()
  const profiles = useMemberProfiles()
  const scheduleSlots = useHouseholdSchedules(householdId)
  const scheduleExceptions = useScheduleExceptions(householdId, weekStart)

  return useMutation({
    mutationFn: async ({
      planId,
      dayIndex,
      slotName,
      slotOrder,
      inventoryItemId,
      isOverride,
    }: {
      planId: string
      dayIndex: number
      slotName: string
      slotOrder: number
      inventoryItemId: string
      isOverride: boolean
    }): Promise<void> => {
      const userId = session?.user.id
      if (!userId) throw new Error('Not authenticated')
      if (!householdId) throw new Error('No household found')

      const { data: found, error: itemError } = await supabase
        .from('inventory_items')
        .select(HOUSE_FOOD_COLUMNS)
        .eq('id', inventoryItemId)
        .eq('household_id', householdId)
        .is('removed_at', null)
        .maybeSingle()
      if (itemError) throw itemError
      const item = found as unknown as HouseFoodRow | null
      if (!item || !(Number(item.quantity_remaining) > 0)) throw new Error('That is no longer in the house')

      // Who eats this meal, to say how many servings it uses. Not loaded yet
      // is not the same as nobody (L-069): fetch what is missing.
      const memberRows = members.data ?? (await members.refetch()).data
      const profileRows = profiles.data ?? (await profiles.refetch()).data
      const slotRows = scheduleSlots.data ?? (await scheduleSlots.refetch()).data
      const exceptionRows = scheduleExceptions.data ?? (await scheduleExceptions.refetch()).data
      if (!memberRows || !profileRows || !slotRows || !exceptionRows) throw new Error('The household schedule could not be loaded')
      const roster = [
        ...memberRows.map(m => ({ id: m.user_id, isChild: false })),
        ...profileRows.map(p => ({ id: p.id, isChild: !!p.is_child })),
      ]
      // Schedule rows say "Snack"; the plan grid says "Snacks" (L-008)
      const resolved = resolveWeek(applyExceptions(slotRows, exceptionRows), roster)
        .get(`${dayOfWeekFor(weekStart, dayIndex)}:${slotName === 'Snacks' ? 'Snack' : slotName}`)
      // Guests eat it too
      const { data: guestRow } = await supabase
        .from('meal_guests')
        .select('day_of_week, slot_name, adults, children')
        .eq('household_id', householdId)
        .eq('week_start', weekStart)
        .eq('day_of_week', dayOfWeekFor(weekStart, dayIndex))
        .eq('slot_name', slotName === 'Snacks' ? 'Snack' : slotName)
        .maybeSingle()
      const people = Math.max(1, (resolved ? mealEaters(resolved) : roster.length) + guestCount(guestRow as MealGuestRow | null))
      const servings = readyMealServings(Number(item.quantity_remaining), item.unit, item.serving_grams, item.servings_per_unit, item.unit_size ?? null)

      const mealId = await mealForInventoryItem(item, householdId, userId)

      const { error } = await supabase
        .from('meal_plan_slots')
        .upsert(
          {
            plan_id: planId,
            day_index: dayIndex,
            slot_name: slotName,
            slot_order: slotOrder,
            meal_id: mealId,
            is_override: isOverride,
            // The planner's reason was about the meal it chose, not this one
            generation_rationale: null,
            fill_source: 'ready_meal',
            fill_note: readyMealNote(item.storage_location, people, servings),
            extra_portions: 0,
            freezer_portions: 0,
            packed_source: null,
            packed_for: null,
            packed_note: null,
            is_placeholder: false,
            leftover_of_day: null,
            leftover_of_slot: null,
          },
          { onConflict: 'plan_id,day_index,slot_name' },
        )
      if (error) throw error
    },
    onSuccess: (_, { planId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.mealPlan.slots(planId) })
      queryClient.invalidateQueries({ queryKey: ['slot-sides'] })
      queryClient.invalidateQueries({ queryKey: queryKeys.meals.list(householdId) })
    },
  })
}
