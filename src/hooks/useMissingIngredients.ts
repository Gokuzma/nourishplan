import { useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { useGroceryList } from './useGroceryList'
import { useGroceryItems } from './useGroceryItems'
import { useBulkAddInventoryItems, useInventoryItems } from './useInventory'
import { useUpdateGroceryItem } from './useUpdateGroceryItem'
import { useIngredientSwaps, useSetIngredientSwap } from './useIngredientSwaps'
import { defaultStorageForCategory } from '../utils/inventory'
import { slotRecipeId } from '../utils/slotStates'
import {
  missingIngredients,
  REMOVED_SETTLED_NOTE,
  type MissingIngredient,
  type PlannedIngredient,
  type RemovedItem,
} from '../utils/missingIngredients'
import type { SlotWithMeal } from './useMealPlan'
import type { InventoryUnit } from '../types/database'

/**
 * Foods taken off this week's grocery list that the planned meals still need
 * and the inventory does not hold, with the three ways to settle each one:
 * it is in the house (add it to the inventory), it was a mistake (put it back
 * on the list), or it is dealt with (dismiss).
 */
export function useMissingIngredients(weekStart: string, planSlots: SlotWithMeal[]) {
  // Leftovers cooked the week before need nothing from this week's list
  const slots = useMemo(() => planSlots.filter(slot => !slot.cooked_on), [planSlots])
  const queryClient = useQueryClient()
  const { data: list } = useGroceryList(weekStart)
  const { data: items = [] } = useGroceryItems(list?.id, { live: false })
  const { data: inventory = [] } = useInventoryItems()
  const updateItem = useUpdateGroceryItem()
  const addToInventory = useBulkAddInventoryItems()
  const planId = planSlots[0]?.plan_id
  const { data: swaps = [] } = useIngredientSwaps(planId)
  const setSwap = useSetIngredientSwap()

  const recipeIds = useMemo(
    () => [...new Set(slots.map(slot => slotRecipeId(slot)).filter((id): id is string => !!id))].sort(),
    [slots],
  )
  const { data: ingredients = [] } = useQuery({
    queryKey: ['planned-ingredients', recipeIds.join(',')],
    queryFn: async (): Promise<PlannedIngredient[]> => {
      const { data, error } = await supabase
        .from('recipe_ingredients')
        .select('recipe_id, ingredient_id, ingredient_name')
        .in('recipe_id', recipeIds)
      if (error) throw error
      return data ?? []
    },
    enabled: recipeIds.length > 0,
  })

  const missing = useMemo<MissingIngredient[]>(
    () => missingIngredients(items as unknown as RemovedItem[], ingredients, slots, inventory, weekStart, swaps),
    [items, ingredients, slots, inventory, weekStart, swaps],
  )

  /** It is in the house: add what the plan needs to the inventory. */
  async function haveIt({ item }: MissingIngredient) {
    const units: InventoryUnit[] = ['g', 'kg', 'ml', 'L', 'units']
    const { location } = defaultStorageForCategory(item.category)
    await addToInventory.mutateAsync([{
      food_name: item.food_name,
      food_id: item.food_id ?? undefined,
      quantity_remaining: item.quantity ?? 1,
      unit: units.includes(item.unit as InventoryUnit) ? (item.unit as InventoryUnit) : 'units',
      storage_location: location,
      // No use-by date is guessed: a date on an item is one the household entered
      expires_at: null,
    }])
    await updateItem.mutateAsync({ id: item.id, list_id: item.list_id, notes: REMOVED_SETTLED_NOTE })
  }

  /** It was taken off by mistake: back on the list it goes. */
  async function putBack({ item }: MissingIngredient) {
    await updateItem.mutateAsync({ id: item.id, list_id: item.list_id, notes: null })
    queryClient.invalidateQueries({ queryKey: queryKeys.grocery.items(item.list_id) })
  }

  /** Dealt with some other way: stop warning about it. */
  async function dismiss({ item }: MissingIngredient) {
    await updateItem.mutateAsync({ id: item.id, list_id: item.list_id, notes: REMOVED_SETTLED_NOTE })
  }

  /**
   * The meals will be made without it: something else is used (`withName`),
   * or it is left out (null). Saved as this week's change on each recipe
   * that needs it, so the warning goes and the next list leaves it off.
   */
  async function adjust({ item, neededFor }: MissingIngredient, withName: string | null) {
    if (!planId) return
    const done = new Set<string>()
    for (const need of neededFor) {
      if (done.has(need.recipeId)) continue
      done.add(need.recipeId)
      await setSwap.mutateAsync({ planId, recipeId: need.recipeId, ingredientName: need.ingredientName, withName })
    }
    await updateItem.mutateAsync({ id: item.id, list_id: item.list_id, notes: REMOVED_SETTLED_NOTE })
  }

  /** What is in the house, to pick a replacement from. */
  const stockNames = useMemo(
    () => [...new Set(inventory.filter(item => item.quantity_remaining > 0 && !item.is_leftover).map(item => item.food_name))].sort(),
    [inventory],
  )

  return {
    missing,
    haveIt,
    putBack,
    dismiss,
    leaveOut: (entry: MissingIngredient) => adjust(entry, null),
    useInstead: (entry: MissingIngredient, withName: string) => adjust(entry, withName),
    stockNames,
    isSaving: updateItem.isPending || addToInventory.isPending || setSwap.isPending,
  }
}
