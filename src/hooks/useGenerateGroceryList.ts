import { gramsEachFromPrices } from '../utils/inventory'
import { sidePeople } from './useSlotSides'
import { inStoreFirst } from '../../supabase/functions/_shared/pricePreference'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import { fetchPlanWeekStart } from './useMealPlan'
import { applyExceptions } from '../utils/schedule'
import { resolveWeek } from '../../supabase/functions/_shared/slotSchedule'
import { weekPortions, type PortionSlot } from '../utils/planPortions'
import {
  aggregateIngredients,
  listLines,
  pricedAs,
  ingredientSources,
  slotBuyScales,
  extraBuySlots,
  sideBuySlots,
  subtractInventory,
  assignCategories,
  addRestockStaples,
  estimateItemCost,
  groceryQuantity,
  isListedProductOf,
  type GroceryItemDraft,
  type RecipeIngredientNode,
  type ResolvedSlot,
} from '../utils/groceryGeneration'
import type { InventoryItem, MemberScheduleSlot, MemberScheduleException } from '../types/database'
import { localToday } from '../utils/localDate'
import { isOffTheList, MOVED_NOTE } from '../utils/missingIngredients'
import { applyIngredientSwaps, type IngredientSwap } from '../utils/ingredientSwaps'
import { missingStandIns } from '../utils/houseStandIns'
import { buildStock, gramsEachByName } from '../../supabase/functions/_shared/planBudget'

type CategorizedDraft = GroceryItemDraft & { category: string; category_source: 'auto' | 'user' }

/** What a week's plan needs, worked out as the list is generated but not yet written to it. */
export interface PlannedGroceryRows {
  /** Lines to buy, each with its aisle. */
  toBuy: CategorizedDraft[]
  /** Staples running low, to restock. */
  restock: CategorizedDraft[]
  /** Lines the house already covers. */
  have: CategorizedDraft[]
  /** The line of the list a food goes on (see listLines). */
  lineOf: (food: { food_id: string | null; food_name: string }) => string
  /** The planned recipes a line is for. */
  recipesFor: (food: { food_id: string | null; food_name: string }) => string[] | undefined
  /** What a line to buy is estimated to cost. */
  costOf: (item: GroceryItemDraft) => number
}

/**
 * Works out what the week's plan needs: every recipe on it (meals, courses and
 * extras), with the week's ingredient swaps, bought for who is eating, put on
 * lines, netted against what is in the house, and filed by aisle. Regenerate
 * writes all of it; "Use something else" writes only the lines it changed.
 * With `saveStandIns`, close stand-ins from the house are saved as the week's
 * swaps first, as the planner does.
 */
export async function planGroceryRows({ householdId, userId, weekStart, saveStandIns }: {
  householdId: string
  userId: string
  weekStart: string
  saveStandIns: boolean
}): Promise<PlannedGroceryRows> {
  // What is in the house (read first: the stand-ins below are worked out from it)
  const { data: inventoryItems, error: invError } = await supabase
    .from('inventory_items')
    .select('*')
    .eq('household_id', householdId)
    .is('removed_at', null)
    .neq('storage_location', 'household') // household supplies are not food
  if (invError) throw invError
  // The basics always in the house: one switched on never goes on the list
  const { data: basics, error: basicsError } = await supabase
    .from('always_on_hand')
    .select('name, on_hand')
    .eq('household_id', householdId)
  if (basicsError) throw basicsError
  // Foods the household combined on the list by hand: they share a line again
  const { data: sameAs, error: sameAsError } = await supabase
    .from('grocery_same_as')
    .select('name, same_as')
    .eq('household_id', householdId)
  if (sameAsError) throw sameAsError

  // Food prices (household + official reference fallback)
  const { data: savedPrices, error: priceError } = await supabase
    .from('food_prices')
    .select('*')
    .eq('household_id', householdId)
  if (priceError) throw priceError
  // In-person prices ahead of a delivery app's for the same food
  const foodPrices = inStoreFirst(savedPrices ?? [])

  // 1. Fetch current meal plan
  const { data: mealPlan, error: planError } = await supabase
    .from('meal_plans')
    .select('id')
    .eq('household_id', householdId)
    .eq('week_start', weekStart)
    .maybeSingle()
  if (planError) throw planError

  // 2. Fetch slots with meals and meal_items
  let slots: ResolvedSlot[] = []

  if (mealPlan) {
    const { data: slotsData, error: slotsError } = await supabase
      .from('meal_plan_slots')
      .select('meal_id, day_index, slot_name, fill_source, extra_portions, freezer_portions, cook_servings, cook_servings_meal_id, member_servings, member_servings_meal_id, leftover_of_day, leftover_of_slot, meals(id, meal_items(id, item_type, item_id, item_name, quantity_grams, calories_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g))')
      .eq('plan_id', mealPlan.id)
    if (slotsError) throw slotsError

    // Collect all recipe IDs used in meal items to fetch their ingredients
    const recipeIds = new Set<string>()
    for (const slot of slotsData ?? []) {
      const meal = (slot as { meal_id: string | null; meals: { id: string; meal_items: { item_type: string; item_id: string }[] } | null }).meals
      if (!meal) continue
      for (const item of meal.meal_items) {
        if (item.item_type === 'recipe') {
          recipeIds.add(item.item_id)
        }
      }
    }

    // "Also making" entries not yet made are bought for like the meals
    const { data: extrasData, error: extrasError } = await supabase
      .from('plan_extras')
      .select('id, recipe_id, batches')
      .eq('plan_id', mealPlan.id)
      .is('made_at', null)
      // A plain thing to make has no recipe: there is nothing to buy for it
      .not('recipe_id', 'is', null)
    if (extrasError) throw extrasError
    // The query leaves out the ones with no recipe; this tells the types so
    const extrasToBuy = (extrasData ?? []).flatMap(extra => (extra.recipe_id ? [{ ...extra, recipe_id: extra.recipe_id }] : []))
    for (const extra of extrasToBuy) recipeIds.add(extra.recipe_id)

    // Recipes added to go with a meal are bought for too; typed ones are not
    const { data: sidesData, error: sidesError } = await supabase
      .from('slot_sides')
      .select('id, recipe_id, day_index, slot_name, not_for, by_share')
      .eq('plan_id', mealPlan.id)
      .not('recipe_id', 'is', null)
    if (sidesError) throw sidesError
    for (const side of sidesData ?? []) recipeIds.add(side.recipe_id!)

    // Fetch recipe_ingredients for all recipes (single query)
    const recipeIngredientsMap = new Map<string, RecipeIngredientNode[]>()

    if (recipeIds.size > 0) {
      const { data: allIngredients, error: ingError } = await supabase
        .from('recipe_ingredients')
        .select('id, recipe_id, ingredient_type, ingredient_id, ingredient_name, quantity_grams, display_amount, display_unit')
        .in('recipe_id', Array.from(recipeIds))
      if (ingError) throw ingError

      for (const ing of allIngredients ?? []) {
        const existing = recipeIngredientsMap.get(ing.recipe_id) ?? []
        existing.push(ing as unknown as RecipeIngredientNode)
        recipeIngredientsMap.set(ing.recipe_id, existing)
      }
    }

    // This week's changes to ingredients (something used instead, or left
    // out) are made before anything is counted, so the list, what each
    // item is for and the stock check all see the same ingredients
    const { data: swapRows, error: swapError } = await supabase
      .from('plan_ingredient_swaps')
      .select('recipe_id, ingredient_name, action, with_name, with_amount, with_unit, with_grams, with_item_id, with_recipe_id, scratch_batches, scratch_lines')
      .eq('plan_id', mealPlan.id)
    if (swapError) throw swapError
    for (const [recipeId, recipeIngredients] of recipeIngredientsMap) {
      const recipeSwaps = (swapRows ?? []).filter(swap => swap.recipe_id === recipeId) as unknown as Pick<IngredientSwap, 'ingredient_name' | 'action' | 'with_name' | 'with_amount' | 'with_unit' | 'with_grams' | 'scratch_lines'>[]
      recipeIngredientsMap.set(recipeId, applyIngredientSwaps(recipeIngredients, recipeSwaps))
    }

    // Who is at the table for each meal and how much each person eats:
    // quantities follow the schedule (with this week's changes), each
    // person's portion, and the extra portions the plan asks for.
    const [scheduleRes, exceptionsRes, membersRes, profilesRes, targetsRes, servingsRes] = await Promise.all([
      supabase.from('member_schedule_slots').select('*').eq('household_id', householdId),
      supabase.from('member_schedule_exceptions').select('*').eq('household_id', householdId).eq('week_start', weekStart),
      supabase.from('household_members').select('user_id').eq('household_id', householdId),
      supabase.from('member_profiles').select('id, is_child').eq('household_id', householdId),
      supabase.from('nutrition_targets').select('user_id, member_profile_id, calories, protein_g, carbs_g, fat_g, portion_same_as, portion_fraction').eq('household_id', householdId),
      supabase.from('recipes').select('id, servings, name').in('id', Array.from(recipeIds)),
    ])
    const tableError = scheduleRes.error ?? exceptionsRes.error ?? membersRes.error ?? profilesRes.error ?? targetsRes.error ?? servingsRes.error
    if (tableError) throw tableError
    const awayRes = await supabase
      .from('away_meals')
      .select('day_index, slot_name, member_user_id, member_profile_id, calories, protein_g, carbs_g, fat_g')
      .eq('plan_id', mealPlan.id)
    if (awayRes.error) throw awayRes.error
    // Whatever goes with a meal counts towards its eaters' day, so the
    // main dish is portioned here as it is on the Plan page
    const withMealRes = await supabase
      .from('slot_sides')
      .select('day_index, slot_name, calories, protein_g, carbs_g, fat_g, not_for, by_share')
      .eq('plan_id', mealPlan.id)
    if (withMealRes.error) throw withMealRes.error
    const servingsByRecipeId = new Map((servingsRes.data ?? []).map(recipe => [recipe.id, recipe.servings]))
    const nameByRecipeId = new Map((servingsRes.data ?? []).map(recipe => [recipe.id, recipe.name]))
    const roster = [
      ...(membersRes.data ?? []).map(member => ({ id: member.user_id, isChild: false })),
      ...(profilesRes.data ?? []).map(profile => ({ id: profile.id, isChild: profile.is_child })),
    ]
    const week = resolveWeek(
      applyExceptions(
        (scheduleRes.data ?? []) as unknown as MemberScheduleSlot[],
        (exceptionsRes.data ?? []) as unknown as MemberScheduleException[],
      ),
      roster,
    )
    const portions = weekPortions(
      (slotsData ?? []) as unknown as PortionSlot[],
      week,
      weekStart,
      roster.map(member => member.id),
      targetsRes.data ?? [],
      // Someone eating out at a meal is not cooked for
      (awayRes.data ?? []).map(meal => ({
        day_index: meal.day_index,
        slot_name: meal.slot_name,
        memberId: meal.member_user_id ?? meal.member_profile_id ?? '',
        perServing: { calories: Number(meal.calories), protein: Number(meal.protein_g), fat: Number(meal.fat_g), carbs: Number(meal.carbs_g) },
      })),
      (withMealRes.data ?? []).map(side => ({
        day_index: side.day_index,
        slot_name: side.slot_name,
        perServing: { calories: Number(side.calories), protein: Number(side.protein_g), fat: Number(side.fat_g), carbs: Number(side.carbs_g) },
        notFor: (side.not_for ?? []) as string[],
        byShare: side.by_share,
      })),
    )
    const scales = slotBuyScales(
      (slotsData ?? []).map((slot, index) => {
        const recipeItem = (slot.meals as { meal_items: { item_type: string; item_id: string }[] } | null)
          ?.meal_items.find(item => item.item_type === 'recipe')
        return {
          meal_id: slot.meal_id,
          fill_source: slot.fill_source,
          extra_portions: slot.extra_portions,
          servings: portions.servingsBySlot[index],
          recipeServings: recipeItem ? servingsByRecipeId.get(recipeItem.item_id) ?? null : null,
        }
      }),
      roster.length,
    )

    // Build slots array with resolved recipe_ingredients
    slots = (slotsData ?? []).map((slot, index) => {
      const mealData = (slot as { meal_id: string | null; meals: { id: string; meal_items: { id: string; item_type: 'food' | 'recipe'; item_id: string; item_name: string; quantity_grams: number }[] } | null }).meals
      if (!mealData) return { meal_id: slot.meal_id as string | null, meal_items: [] }
      return {
        meal_id: slot.meal_id as string | null,
        scale: scales[index],
        meal_items: mealData.meal_items.map(item => ({
          ...item,
          recipe_ingredients: item.item_type === 'recipe'
            ? recipeIngredientsMap.get(item.item_id) ?? []
            : undefined,
        })),
      }
    })
    slots.push(...extraBuySlots(
      extrasToBuy.map(extra => ({ ...extra, batches: Number(extra.batches), name: nameByRecipeId.get(extra.recipe_id) })),
      recipeIngredientsMap,
    ))
    // Each person's share of a full portion, for the sides that go by share
    const sharesById = new Map((targetsRes.data ?? []).flatMap(target => {
      const id = target.user_id ?? target.member_profile_id
      return id && Number(target.portion_fraction) > 0 ? [[id, Number(target.portion_fraction)] as [string, number]] : []
    }))
    slots.push(...sideBuySlots(
      (sidesData ?? []).map(side => {
        // The people eating the meal the recipe goes with
        const index = (slotsData ?? []).findIndex(slot => slot.day_index === side.day_index && slot.slot_name === side.slot_name && slot.meals)
        return {
          id: side.id,
          recipe_id: side.recipe_id!,
          eaters: index < 0 ? 0 : sidePeople({ by_share: side.by_share, not_for: (side.not_for ?? []) as string[] }, portions.eaterIdsBySlot[index], sharesById),
          recipeServings: servingsByRecipeId.get(side.recipe_id!) ?? null,
          name: nameByRecipeId.get(side.recipe_id!),
        }
      }),
      recipeIngredientsMap,
    ))

    // Close stand-ins from the house (yellow onions for white onion), as the
    // planner saves on the meals it picks: a meal put on the plan by hand
    // gets them here, saved as this week's swaps so the recipe card agrees
    const mealSlotCount = (slotsData ?? []).length
    const recipeIdOf = (slotIndex: number, item: { item_type: string; item_id: string }): string | null => {
      if (slotIndex < mealSlotCount) return item.item_type === 'recipe' ? item.item_id : null
      if (slotIndex < mealSlotCount + extrasToBuy.length) return extrasToBuy[slotIndex - mealSlotCount].recipe_id
      return (sidesData ?? [])[slotIndex - mealSlotCount - extrasToBuy.length]?.recipe_id ?? null
    }
    const standIns = missingStandIns(
      slots.flatMap((slot, slotIndex) => slot.meal_items.flatMap(item => {
        const recipeId = recipeIdOf(slotIndex, item)
        return recipeId && item.recipe_ingredients ? [{ recipe_id: recipeId, scale: slot.scale ?? 1, ingredients: item.recipe_ingredients }] : []
      })),
      buildStock(
        (inventoryItems ?? []).filter(item => !item.is_leftover && !item.is_ready_meal && item.eat_as_is !== true),
        basics ?? [],
        gramsEachByName(foodPrices),
      ),
      new Set((swapRows ?? []).map(swap => `${swap.recipe_id}|${swap.ingredient_name.trim().toLowerCase()}`)),
    )
    // Not when only a few lines are being worked out again: the list on screen was made without them
    if (saveStandIns && standIns.length > 0) {
      const { error: standInError } = await supabase.from('plan_ingredient_swaps').insert(
        standIns.map(standIn => ({ ...standIn, household_id: householdId, plan_id: mealPlan.id, action: 'swap', auto: true, created_by: userId })),
      )
      // The list is still made as the recipes are written if they cannot be saved
      if (standInError) console.error('[grocery] saving the house stand-ins failed:', standInError)
      else {
        slots = slots.map((slot, slotIndex) => ({
          ...slot,
          meal_items: slot.meal_items.map(item => {
            const own = standIns.filter(standIn => standIn.recipe_id === recipeIdOf(slotIndex, item))
            if (own.length === 0 || !item.recipe_ingredients) return item
            return {
              ...item,
              recipe_ingredients: applyIngredientSwaps(item.recipe_ingredients, own.map(standIn => ({
                ingredient_name: standIn.ingredient_name, action: 'swap' as const, with_name: standIn.with_name,
                with_amount: null, with_unit: null, with_grams: null, scratch_lines: null,
              }))),
            }
          }),
        }))
      }
    }
  }

  // 3. Fetch cooked recipe IDs for this week (D-03: skip already-cooked)
  const { data: spendLogs, error: spendError } = await supabase
    .from('spend_logs')
    .select('recipe_id')
    .eq('household_id', householdId)
    .eq('week_start', weekStart)
    .eq('source', 'cook')
    .not('recipe_id', 'is', null)
  if (spendError) throw spendError
  const cookedRecipeIds = new Set<string>(
    (spendLogs ?? []).map(l => l.recipe_id!).filter(Boolean)
  )

  const { data: referencePrices } = await supabase
    .from('reference_food_prices')
    .select('*')
    .eq('region', 'ontario')

  // 6. Fetch previous grocery items for user category overrides
  const { data: previousItems, error: prevError } = await supabase
    .from('grocery_items')
    .select('food_id, food_name, category, category_source')
    .eq('household_id', householdId)
    .eq('category_source', 'user')
  if (prevError) throw prevError

  // 7. Run generation algorithm
  // Names that are one thing to buy share a line ("Greek yogurt", "Plain Greek Yogurt")
  const lines = listLines(slots, cookedRecipeIds, sameAs ?? [])
  const aggregated = aggregateIngredients(slots, cookedRecipeIds, lines)
  const recipesByLine = ingredientSources(slots, cookedRecipeIds, lines)
  const recipesFor = (item: { food_id: string | null; food_name: string }) => recipesByLine.get(lines.keyOf(item.food_id, item.food_name))
  const stockCheck = subtractInventory(aggregated, (inventoryItems ?? []) as unknown as InventoryItem[], gramsEachFromPrices(foodPrices ?? []), basics ?? [])
  // A line of several names is shown under the one the household has a
  // saved price for, so the name, the cost and where the price is from
  // agree; a name chosen when combining by hand stays
  const shownAs = (item: GroceryItemDraft): GroceryItemDraft => {
    const priced = pricedAs(item, foodPrices)
    if (priced === item) return item
    if (lines.nameOf(lines.keyOf(item.food_id, item.food_name))) return { ...item, food_id: priced.food_id ?? item.food_id }
    const others = [{ food_id: item.food_id, food_name: item.food_name }, ...(item.also ?? [])].filter(food => food !== priced)
    return { ...item, food_id: priced.food_id, food_name: priced.food_name, also: others }
  }
  const needToBuy = stockCheck.needToBuy.map(shownAs)
  const alreadyHave = stockCheck.alreadyHave.map(shownAs)
  const categorizedNeedToBuy = assignCategories(needToBuy, previousItems ?? [])

  // 8. Add restock staples
  const existingFoodIds = new Set<string>(
    needToBuy.map(i => i.food_id).filter((id): id is string => id !== null)
  )
  const restockItems = addRestockStaples(existingFoodIds, (inventoryItems ?? []) as unknown as InventoryItem[])
  const categorizedRestock = assignCategories(restockItems, previousItems ?? [])

  const categorizedAlreadyHave = assignCategories(alreadyHave, previousItems ?? [])
  return {
    toBuy: categorizedNeedToBuy,
    restock: categorizedRestock,
    have: categorizedAlreadyHave,
    lineOf: food => lines.keyOf(food.food_id, food.food_name),
    recipesFor,
    costOf: item => {
      // Priced under the name the household has a price for, when the line carries another
      const priced = pricedAs(item, foodPrices)
      return estimateItemCost(item.quantity_grams, priced.food_id, foodPrices ?? [], priced.food_name, referencePrices ?? [])
    },
  }
}

/** A hand-added row of the list, as the row builder needs it. */
interface HandRow {
  id: string
  food_name: string
}

/**
 * The rows generation puts on a list for what the plan needs. Things already
 * put on the list by hand (a Costco tub of Greek yogurt) are what the recipes
 * needing that food will use: such a line is not listed again, and
 * `recipesForHandRow` says which recipes each hand-added row is for.
 */
export function groceryRowsToInsert(
  planned: PlannedGroceryRows,
  { listId, householdId, handRows, labelFor }: {
    listId: string
    householdId: string
    handRows: HandRow[]
    /** The label typed on a row of that name before, kept for the new row. */
    labelFor: (name: string) => Record<string, unknown>
  },
) {
  const recipesForHandRow = new Map<string, string[]>()
  const notOnListYet = (item: GroceryItemDraft) => {
    const row = handRows.find(hand => [item, ...(item.also ?? [])].some(food => isListedProductOf(food.food_name, hand.food_name)))
    if (!row) return true
    const names = recipesForHandRow.get(row.id) ?? []
    for (const name of planned.recipesFor(item) ?? []) if (!names.includes(name)) names.push(name)
    recipesForHandRow.set(row.id, names)
    return false
  }
  const row = (item: CategorizedDraft) => {
    const { quantity, unit } = groceryQuantity(item)
    return {
      list_id: listId,
      household_id: householdId,
      food_name: item.food_name,
      food_id: item.food_id,
      quantity,
      unit,
      category: item.category,
      category_source: item.category_source,
      is_checked: false,
      checked_by: null,
      checked_at: null,
      is_manual: false,
      for_recipes: planned.recipesFor(item) ?? null,
      ...labelFor(item.food_name),
    }
  }
  const toBuy = [...planned.toBuy.filter(notOnListYet), ...planned.restock].map(item => ({
    ...row(item),
    is_staple_restock: item.is_staple_restock ?? false,
    estimated_cost: planned.costOf(item) as number | null,
    notes: null as string | null,
  }))
  const have = planned.have.map(item => ({
    ...row(item),
    is_staple_restock: false,
    estimated_cost: null as number | null,
    notes: 'inventory-covered' as string | null,
  }))
  return { inserts: [...toBuy, ...have], recipesForHandRow }
}

export function useGenerateGroceryList() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()

  return useMutation({
    // forWeek: the week whose list is on screen. Without it, the week of the plan that covers today.
    mutationFn: async (forWeek?: string) => {
      const userId = session?.user.id
      if (!userId) throw new Error('Not authenticated')
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')

      // The week of the plan that covers today, whatever day it was started on
      const weekStartDay = membership?.households?.week_start_day ?? 0
      const weekStart = forWeek ?? await fetchPlanWeekStart(householdId, localToday(), weekStartDay)

      const planned = await planGroceryRows({ householdId, userId, weekStart, saveStandIns: true })

      // 9. Upsert grocery_lists row
      const { data: groceryList, error: listError } = await supabase
        .from('grocery_lists')
        .upsert(
          {
            household_id: householdId,
            week_start: weekStart,
            generated_by: userId,
            generated_at: new Date().toISOString(),
          },
          { onConflict: 'household_id,week_start' }
        )
        .select()
        .single()
      if (listError) throw listError

      const listId = groceryList.id

      // 10. Labels typed on the items about to be replaced, kept by name for the new rows
      const { data: labelled } = await supabase
        .from('grocery_items')
        .select('food_name, brand, unit_size, unit_size_unit, serving_description, serving_unit, serving_grams, servings_per_unit, serving_calories, serving_protein_g, serving_carbs_g, serving_fat_g, serving_fiber_g, serving_sugar_g, serving_sodium_mg, serving_micronutrients')
        .eq('list_id', listId)
        .not('serving_calories', 'is', null)
      const keptLabels = new Map<string, Record<string, unknown>>()
      for (const row of (labelled ?? []) as unknown as Record<string, unknown>[]) {
        const { food_name, ...label } = row
        keptLabels.set(String(food_name).trim().toLowerCase(), label)
      }
      // Every row names the same columns: a bulk insert sends null for one a row
      // leaves out, and serving_micronutrients may not be null (L-100)
      const labelFor = (name: string) => keptLabels.get(name.trim().toLowerCase()) ?? { serving_micronutrients: {} }

      // Delete the items the last generation made, and anything already
      // checked off: a fresh list starts with nothing ticked
      const { error: deleteError } = await supabase
        .from('grocery_items')
        .delete()
        .eq('list_id', listId)
        .or('is_manual.eq.false,is_checked.eq.true')
      if (deleteError) throw deleteError

      // Things already put on the list by hand (a Costco tub of Greek yogurt)
      // are what the recipes needing that food will use: it is not listed again,
      // and the hand-added row says which recipes it is for
      const { data: byHand, error: byHandError } = await supabase
        .from('grocery_items')
        .select('id, food_name, notes')
        .eq('list_id', listId)
        .eq('is_manual', true)
      if (byHandError) throw byHandError
      // A thing moved to next week's list stays off this one, so it counts as listed
      const handRows = (byHand ?? []).filter(row => !isOffTheList(row.notes) || row.notes === MOVED_NOTE)
      for (const row of handRows) {
        const { error } = await supabase.from('grocery_items').update({ for_recipes: null }).eq('id', row.id)
        if (error) throw error
      }

      // 11. Build items to insert
      const { inserts: allInserts, recipesForHandRow } = groceryRowsToInsert(planned, { listId, householdId, handRows, labelFor })

      for (const [rowId, names] of recipesForHandRow) {
        const { error } = await supabase.from('grocery_items').update({ for_recipes: names.length > 0 ? names : null }).eq('id', rowId)
        if (error) throw error
      }

      if (allInserts.length > 0) {
        const { error: insertError } = await supabase
          .from('grocery_items')
          .insert(allInserts)
        if (insertError) throw insertError
      }

      return groceryList
    },
    onSuccess: () => {
      const householdId = membership?.household_id
      if (householdId) {
        queryClient.invalidateQueries({ queryKey: ['grocery', householdId] })
      }
      queryClient.invalidateQueries({ queryKey: ['grocery-items'] })
      // The stand-ins saved above show on the recipe cards
      queryClient.invalidateQueries({ queryKey: ['ingredient-swaps'] })
    },
  })
}
