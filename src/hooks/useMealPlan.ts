import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import { queryKeys } from '../lib/queryKeys'
import type { MealPlan, MealPlanSlot, Meal, MealItem } from '../types/database'
import { plannerLeftoversOf, type SlotDisplay } from '../utils/slotStates'
import { getWeekStart } from '../utils/mealPlan'
import { localToday } from '../utils/localDate'

export type SlotWithMeal = MealPlanSlot & SlotDisplay & {
  meals: (Meal & { meal_items: MealItem[] }) | null
}

/**
 * The start date of the plan that covers `date` (YYYY-MM-DD). A plan can be
 * started on any day (the "Plan start date" on the Plan page), so the
 * household's usual first day of the week cannot find it: a week started on a
 * Monday in a Sunday household was invisible to every page that worked the
 * week out from the calendar. Falls back to the household's usual week when no
 * plan covers the date.
 */
export async function fetchPlanWeekStart(householdId: string, date: string, weekStartDay: number): Promise<string> {
  const earliest = new Date(date + 'T00:00:00Z')
  earliest.setUTCDate(earliest.getUTCDate() - 6)
  const { data, error } = await supabase
    .from('meal_plans')
    .select('week_start')
    .eq('household_id', householdId)
    .gte('week_start', earliest.toISOString().slice(0, 10))
    .lte('week_start', date)
    .order('week_start', { ascending: false })
    .limit(1)
  if (error) throw error
  return data?.[0]?.week_start ?? getWeekStart(new Date(date + 'T00:00:00Z'), weekStartDay)
}

/**
 * The week to show for `date` (today when omitted): the start of the plan
 * covering it, or the household's usual week while that loads or when there
 * is no such plan.
 */
export function usePlanWeekStart(date?: string): string {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const weekStartDay = membership?.households?.week_start_day ?? 0
  const day = date ?? localToday()
  const { data } = useQuery({
    queryKey: ['meal-plan', householdId, 'covering', day, weekStartDay],
    queryFn: () => fetchPlanWeekStart(householdId!, day, weekStartDay),
    enabled: !!householdId,
  })
  return data ?? getWeekStart(new Date(day + 'T00:00:00Z'), weekStartDay)
}

/**
 * Returns the meal plan for the current household and given week start date.
 * Returns null if no plan exists yet for this week.
 */
export function useMealPlan(weekStart: string) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.mealPlan.root(householdId, weekStart),
    queryFn: async (): Promise<MealPlan | null> => {
      const { data, error } = await supabase
        .from('meal_plans')
        .select('*')
        .eq('household_id', householdId!)
        .eq('week_start', weekStart)
        .maybeSingle()

      if (error) throw error
      return data
    },
    enabled: !!householdId && !!weekStart,
  })
}

/**
 * Mutation to upsert a meal_plan row for the current week.
 * Uses upsert with ignoreDuplicates to handle race conditions.
 */
export function useCreateMealPlan() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async (weekStart: string): Promise<MealPlan> => {
      const userId = session?.user.id
      if (!userId) throw new Error('Not authenticated')
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')

      const { data, error } = await supabase
        .from('meal_plans')
        .upsert(
          { household_id: householdId, week_start: weekStart, created_by: userId },
          { onConflict: 'household_id,week_start', ignoreDuplicates: true },
        )
        .select()
        .single()

      if (error) throw error
      return data
    },
    onSuccess: () => {
      // Every week's plan lookup, including which plan covers today
      queryClient.invalidateQueries({ queryKey: ['meal-plan', membership?.household_id] })
    },
  })
}

/**
 * Returns all slots for a plan, joined with meals and their meal_items.
 * Enabled only when planId is truthy.
 */
export function useMealPlanSlots(planId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.mealPlan.slots(planId),
    queryFn: async (): Promise<SlotWithMeal[]> => {
      const { data, error } = await supabase
        .from('meal_plan_slots')
        .select('*, meals(*, meal_items(*))')
        .eq('plan_id', planId!)
        .order('day_index')
        .order('slot_order')

      if (error) throw error
      return (data ?? []) as unknown as SlotWithMeal[]
    },
    enabled: !!planId,
  })
}

/**
 * Mutation to upsert a slot row.
 * Upserts on (plan_id, day_index, slot_name) conflict key.
 */
export function useAssignSlot() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      planId,
      dayIndex,
      slotName,
      slotOrder,
      mealId,
      isOverride,
    }: {
      planId: string
      dayIndex: number
      slotName: string
      slotOrder: number
      mealId: string
      isOverride: boolean
    }): Promise<MealPlanSlot> => {
      // The meals that eat this slot's leftovers change with it
      const { data: before } = await supabase
        .from('meal_plan_slots')
        .select('id, day_index, slot_name, meal_id, fill_source')
        .eq('plan_id', planId)
      const replaced = (before ?? []).find(slot => slot.day_index === dayIndex && slot.slot_name === slotName)
      const followers = plannerLeftoversOf(before ?? [], dayIndex, slotName, replaced?.meal_id ?? null)

      const { data, error } = await supabase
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
            fill_source: null,
            fill_note: null,
            extra_portions: 0,
            packed_source: null,
            packed_for: null,
            packed_note: null,
            is_placeholder: false,
            leftover_of_day: null,
            leftover_of_slot: null,
          },
          { onConflict: 'plan_id,day_index,slot_name' },
        )
        .select()
        .single()

      if (error) throw error
      if (followers.length > 0 && replaced?.meal_id !== mealId) {
        const { error: followError } = await supabase
          .from('meal_plan_slots')
          .update({ meal_id: mealId })
          .in('id', followers.map(slot => slot.id))
        if (followError) throw followError
      }
      return data
    },
    onSuccess: (_, { planId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.mealPlan.slots(planId) })
      queryClient.invalidateQueries({ queryKey: ['slot-sides'] })
    },
  })
}

/**
 * Mutation to clear a slot (set meal_id = null). The slot is unlocked too: an
 * empty locked slot shows no lock to tap, and Generate Plan would skip it.
 */
export function useClearSlot() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      slotId,
      planId,
    }: {
      slotId: string
      planId: string
    }): Promise<void> => {
      // What was added to go with the meal goes with it
      const { data: cleared } = await supabase.from('meal_plan_slots').select('day_index, slot_name').eq('id', slotId).maybeSingle()
      if (cleared) {
        await supabase.from('slot_sides').delete().eq('plan_id', planId).eq('day_index', cleared.day_index).eq('slot_name', cleared.slot_name)
      }
      const { error } = await supabase
        .from('meal_plan_slots')
        .update({ meal_id: null, is_override: false, is_locked: false, fill_source: null, fill_note: null, extra_portions: 0, freezer_portions: 0, packed_source: null, packed_for: null, packed_note: null, is_placeholder: false, leftover_of_day: null, leftover_of_slot: null })
        .eq('id', slotId)

      if (error) throw error
    },
    onSuccess: (_, { planId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.mealPlan.slots(planId) })
      queryClient.invalidateQueries({ queryKey: ['slot-sides'] })
    },
  })
}

/** What a slot holds when it is not a recipe picked for it (see src/utils/slotStates.ts). */
export type SlotHold =
  | { kind: 'open' }
  | { kind: 'leftover'; sourceDayIndex: number; sourceSlotName: string; sourceMealId: string | null; note: string }

/**
 * Mutation to leave a slot open ("decide on the day") or make it the leftovers
 * of an earlier slot. Both lock the slot so Generate Plan keeps it; a
 * leftovers slot then follows its source's meal (migration 048 trigger).
 */
export function useHoldSlot() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      planId,
      dayIndex,
      slotName,
      slotOrder,
      hold,
    }: {
      planId: string
      dayIndex: number
      slotName: string
      slotOrder: number
      hold: SlotHold
    }): Promise<void> => {
      const { error } = await supabase
        .from('meal_plan_slots')
        .upsert(
          {
            plan_id: planId,
            day_index: dayIndex,
            slot_name: slotName,
            slot_order: slotOrder,
            meal_id: hold.kind === 'leftover' ? hold.sourceMealId : null,
            is_override: true,
            is_locked: true,
            generation_rationale: null,
            fill_source: hold.kind === 'leftover' ? 'leftover' : null,
            fill_note: hold.kind === 'leftover' ? hold.note : null,
            extra_portions: 0,
            freezer_portions: 0,
            packed_source: null,
            packed_for: null,
            packed_note: null,
            is_placeholder: hold.kind === 'open',
            leftover_of_day: hold.kind === 'leftover' ? hold.sourceDayIndex : null,
            leftover_of_slot: hold.kind === 'leftover' ? hold.sourceSlotName : null,
          },
          { onConflict: 'plan_id,day_index,slot_name' },
        )
      if (error) throw error
    },
    onSuccess: (_, { planId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.mealPlan.slots(planId) })
      queryClient.invalidateQueries({ queryKey: ['slot-sides'] })
    },
  })
}

/**
 * Mutation to clear every unlocked slot of a plan (meal_id = null) so the
 * week can be replanned around locked meals.
 */
export function useClearUnlockedSlots() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ planId }: { planId: string }): Promise<void> => {
      // What was added to go with an unlocked meal goes with it; a locked meal keeps its own
      const { data: unlocked } = await supabase.from('meal_plan_slots').select('day_index, slot_name').eq('plan_id', planId).eq('is_locked', false)
      for (const slot of unlocked ?? []) {
        await supabase.from('slot_sides').delete().eq('plan_id', planId).eq('day_index', slot.day_index).eq('slot_name', slot.slot_name)
      }
      const { error } = await supabase
        .from('meal_plan_slots')
        .update({ meal_id: null, is_override: false, fill_source: null, fill_note: null, extra_portions: 0, freezer_portions: 0, packed_source: null, packed_for: null, packed_note: null, is_placeholder: false, leftover_of_day: null, leftover_of_slot: null })
        .eq('plan_id', planId)
        .eq('is_locked', false)

      if (error) throw error
    },
    onSuccess: (_, { planId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.mealPlan.slots(planId) })
      queryClient.invalidateQueries({ queryKey: ['slot-sides'] })
    },
  })
}

/**
 * Mutation to delete a week's plan entirely (slots cascade via FK), returning
 * the week to the Start Week prompt. RLS allows the plan creator or an admin.
 */
export function useDeleteMealPlan() {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async ({ planId }: { planId: string; weekStart: string }): Promise<void> => {
      const { error } = await supabase.from('meal_plans').delete().eq('id', planId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meal-plan', membership?.household_id] })
    },
  })
}

/**
 * Mutation to toggle the is_locked flag on a slot.
 */
export function useToggleLock() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      slotId,
      isLocked,
    }: {
      slotId: string
      isLocked: boolean
      planId: string
    }): Promise<void> => {
      const { error } = await supabase
        .from('meal_plan_slots')
        .update({ is_locked: isLocked })
        .eq('id', slotId)
      if (error) throw error
    },
    onSuccess: (_, { planId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.mealPlan.slots(planId) })
      queryClient.invalidateQueries({ queryKey: ['slot-sides'] })
    },
  })
}

/**
 * Locks every planned meal of the week, so Generate Plan leaves the week as it
 * is, or unlocks them again. Meals left open and leftovers set by hand keep
 * their own lock either way.
 */
export function useLockWeek() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ planId, isLocked }: { planId: string; isLocked: boolean }): Promise<void> => {
      const { error } = await supabase
        .from('meal_plan_slots')
        .update({ is_locked: isLocked })
        .eq('plan_id', planId)
        .not('meal_id', 'is', null)
        .is('leftover_of_day', null)
      if (error) throw error
    },
    onSuccess: (_, { planId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.mealPlan.slots(planId) })
    },
  })
}
