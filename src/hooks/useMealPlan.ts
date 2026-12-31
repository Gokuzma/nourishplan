import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { allRows } from '../lib/allRows'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import { queryKeys } from '../lib/queryKeys'
import type { MealPlan, MealPlanSlot, Meal, MealItem } from '../types/database'
import { plannerLeftoversOf, type SlotDisplay } from '../utils/slotStates'
import { swappedServing, type Per100 } from '../utils/ingredientSwaps'
import { getWeekStart } from '../utils/mealPlan'
import { localToday } from '../utils/localDate'
import { RETRY_SAVE } from '../utils/retrySave'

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
 * The week's slots with each recipe's serving worked out through this week's
 * ingredient changes (something used instead, left out or added): the meal
 * then shows, portions and logs what will really be eaten. A recipe with no
 * changes is left as stored. If the changes cannot be read, the slots come
 * back as stored: the plan still shows, with the recipes as written.
 */
async function applyWeekSwaps(planId: string, slots: SlotWithMeal[]): Promise<SlotWithMeal[]> {
  try {
    const { data: swaps, error } = await supabase
      .from('plan_ingredient_swaps')
      .select('recipe_id, ingredient_name, action, with_name, with_amount, with_unit, with_grams, with_item_id, with_recipe_id, scratch_batches, scratch_lines')
      .eq('plan_id', planId)
    if (error || !swaps || swaps.length === 0) return slots
    const recipeIds = [...new Set(swaps.map(swap => swap.recipe_id))]
    const [ingredientsRes, recipesRes, inventoryRes, customFoods] = await Promise.all([
      supabase
        .from('recipe_ingredients')
        .select('recipe_id, ingredient_type, ingredient_id, ingredient_name, quantity_grams, calories_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g')
        .in('recipe_id', recipeIds),
      supabase.from('recipes').select('id, servings').in('id', recipeIds),
      supabase
        .from('inventory_items')
        .select('id, food_name, serving_grams, serving_calories, serving_protein_g, serving_carbs_g, serving_fat_g')
        .is('removed_at', null)
        .not('serving_calories', 'is', null)
        .gt('serving_grams', 0),
      // The house's own foods, for a change to one of them that is not in the stock
      allRows((from, to) => supabase
        .from('custom_foods')
        .select('name, calories_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g')
        .neq('kind', 'menu')
        .is('deleted_at', null)
        .order('name')
        .order('id')
        .range(from, to)).catch(() => []),
    ])
    if (ingredientsRes.error || recipesRes.error || inventoryRes.error) return slots
    // What the house knows of a food, per 100 g, from the serving saved on it
    const nutritionOf = (foodName: string, itemId?: string | null): Per100 | null => {
      const name = foodName.trim().toLowerCase()
      // The package the swap chose first, by its label; else the first by the name
      const item = (itemId ? (inventoryRes.data ?? []).find(candidate => candidate.id === itemId && candidate.serving_grams) : undefined)
        ?? (inventoryRes.data ?? []).find(candidate => candidate.food_name.trim().toLowerCase() === name)
      if (!item || !item.serving_grams) {
        const food = customFoods.find(candidate => candidate.name.trim().toLowerCase() === name)
        return food ? { calories: Number(food.calories_per_100g ?? 0), protein: Number(food.protein_per_100g ?? 0), fat: Number(food.fat_per_100g ?? 0), carbs: Number(food.carbs_per_100g ?? 0) } : null
      }
      const per100 = (value: number | null) => ((value ?? 0) / Number(item.serving_grams)) * 100
      return { calories: per100(item.serving_calories), protein: per100(item.serving_protein_g), fat: per100(item.serving_fat_g), carbs: per100(item.serving_carbs_g) }
    }
    const servingByRecipeId = new Map<string, Per100>()
    for (const recipeId of recipeIds) {
      const serving = swappedServing(
        (ingredientsRes.data ?? []).filter(ingredient => ingredient.recipe_id === recipeId) as Parameters<typeof swappedServing>[0],
        swaps.filter(swap => swap.recipe_id === recipeId) as unknown as Parameters<typeof swappedServing>[1],
        (recipesRes.data ?? []).find(recipe => recipe.id === recipeId)?.servings ?? 1,
        nutritionOf,
      )
      if (serving) servingByRecipeId.set(recipeId, serving)
    }
    if (servingByRecipeId.size === 0) return slots
    return slots.map(slot => {
      if (!slot.meals || !slot.meals.meal_items.some(item => item.item_type === 'recipe' && servingByRecipeId.has(item.item_id))) return slot
      return {
        ...slot,
        meals: {
          ...slot.meals,
          // A recipe item is stored as 100 g at per-serving values
          meal_items: slot.meals.meal_items.map(item => {
            const serving = item.item_type === 'recipe' ? servingByRecipeId.get(item.item_id) : undefined
            return serving
              ? { ...item, quantity_grams: 100, calories_per_100g: serving.calories, protein_per_100g: serving.protein, fat_per_100g: serving.fat, carbs_per_100g: serving.carbs }
              : item
          }),
        },
      }
    })
  } catch {
    return slots
  }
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
      return applyWeekSwaps(planId!, (data ?? []) as unknown as SlotWithMeal[])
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
    ...RETRY_SAVE,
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
 * Swaps the meals of two slots of a plan. Each meal takes with it everything
 * that belongs to it (leftovers marks, servings set by hand, freezer and extra
 * portions, its sides, its lock); each slot keeps its place and who eats it.
 */
export function useSwapSlots() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ slotIdA, slotIdB }: { slotIdA: string; slotIdB: string; planId: string }): Promise<void> => {
      const { error } = await supabase.rpc('swap_plan_slots' as never, { p_slot_a: slotIdA, p_slot_b: slotIdB } as never)
      if (error) throw error
    },
    onSuccess: (_, { planId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.mealPlan.slots(planId) })
      queryClient.invalidateQueries({ queryKey: ['slot-sides'] })
    },
  })
}

/**
 * Moves a meal to another slot, empty or in place of the meal there. Like a
 * swap, it takes everything that belongs to it along (migration 176).
 */
export function useMoveSlot() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ slotId, dayIndex, slotName, slotOrder }: { slotId: string; dayIndex: number; slotName: string; slotOrder: number; planId: string }): Promise<void> => {
      const { error } = await supabase.rpc('move_plan_slot' as never, { p_slot_id: slotId, p_day_index: dayIndex, p_slot_name: slotName, p_slot_order: slotOrder } as never)
      if (error) throw error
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
    ...RETRY_SAVE,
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
    // Gone from the plan at once: the server's three steps (what went with it, then the slot) take a while
    onMutate: ({ slotId, planId }: { slotId: string; planId: string }) => {
      queryClient.setQueryData<SlotWithMeal[]>(queryKeys.mealPlan.slots(planId), old =>
        old?.map(slot => (slot.id === slotId ? { ...slot, meal_id: null, meals: null, is_locked: false, is_override: false, fill_source: null, fill_note: null } : slot)))
    },
    onError: (_error: unknown, { planId }: { slotId: string; planId: string }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.mealPlan.slots(planId) })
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
  // Leftovers of a meal of the week before, cooked already
  | { kind: 'last_week'; cookedOn: string; mealId: string; note: string }

/**
 * Mutation to leave a slot open ("decide on the day") or make it the leftovers
 * of an earlier slot. Both lock the slot so Generate Plan keeps it; a
 * leftovers slot then follows its source's meal (migration 048 trigger).
 */
export function useHoldSlot() {
  const queryClient = useQueryClient()

  return useMutation({
    ...RETRY_SAVE,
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
            meal_id: hold.kind === 'leftover' ? hold.sourceMealId : hold.kind === 'last_week' ? hold.mealId : null,
            is_override: true,
            is_locked: true,
            generation_rationale: null,
            fill_source: hold.kind === 'open' ? null : 'leftover',
            fill_note: hold.kind === 'open' ? null : hold.note,
            extra_portions: 0,
            freezer_portions: 0,
            packed_source: null,
            packed_for: null,
            packed_note: null,
            is_placeholder: hold.kind === 'open',
            leftover_of_day: hold.kind === 'leftover' ? hold.sourceDayIndex : null,
            leftover_of_slot: hold.kind === 'leftover' ? hold.sourceSlotName : null,
            cooked_on: hold.kind === 'last_week' ? hold.cookedOn : null,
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
    // The lock shows its new state at once: the week takes seconds to load again,
    // and a second tap in that time used to lock the meal again
    onMutate: async ({ slotId, isLocked, planId }) => {
      const key = queryKeys.mealPlan.slots(planId)
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<SlotWithMeal[]>(key)
      queryClient.setQueryData<SlotWithMeal[]>(key, old =>
        old?.map(slot => (slot.id === slotId ? { ...slot, is_locked: isLocked } : slot)))
      return { previous }
    },
    onError: (_error, { planId }, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.mealPlan.slots(planId), context.previous)
    },
    onSettled: (_, _error, { planId }) => {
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
        .is('cooked_on', null)
      if (error) throw error
    },
    onMutate: async ({ planId, isLocked }) => {
      const key = queryKeys.mealPlan.slots(planId)
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<SlotWithMeal[]>(key)
      queryClient.setQueryData<SlotWithMeal[]>(key, old =>
        old?.map(slot => (slot.meal_id && slot.leftover_of_day == null && !slot.cooked_on ? { ...slot, is_locked: isLocked } : slot)))
      return { previous }
    },
    onError: (_error, { planId }, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.mealPlan.slots(planId), context.previous)
    },
    onSettled: (_, _error, { planId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.mealPlan.slots(planId) })
    },
  })
}
