import { useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { useGroceryList } from './useGroceryList'
import { useGroceryItems } from './useGroceryItems'
import { useBulkAddInventoryItems, useInventoryItems } from './useInventory'
import { useUpdateGroceryItem } from './useUpdateGroceryItem'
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
export function useMissingIngredients(weekStart: string, slots: SlotWithMeal[]) {
  const queryClient = useQueryClient()
  const { data: list } = useGroceryList(weekStart)
  const { data: items = [] } = useGroceryItems(list?.id)
  const { data: inventory = [] } = useInventoryItems()
  const updateItem = useUpdateGroceryItem()
  const addToInventory = useBulkAddInventoryItems()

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
    () => missingIngredients(items as unknown as RemovedItem[], ingredients, slots, inventory, weekStart),
    [items, ingredients, slots, inventory, weekStart],
  )

  /** It is in the house: add what the plan needs to the inventory. */
  async function haveIt({ item }: MissingIngredient) {
    const units: InventoryUnit[] = ['g', 'kg', 'ml', 'L', 'units']
    const { location, shelfDays } = defaultStorageForCategory(item.category)
    await addToInventory.mutateAsync([{
      food_name: item.food_name,
      food_id: item.food_id ?? undefined,
      quantity_remaining: item.quantity ?? 1,
      unit: units.includes(item.unit as InventoryUnit) ? (item.unit as InventoryUnit) : 'units',
      storage_location: location,
      expires_at: shelfDays != null ? new Date(Date.now() + shelfDays * 86400000).toISOString().slice(0, 10) : null,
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

  return { missing, haveIt, putBack, dismiss, isSaving: updateItem.isPending || addToInventory.isPending }
}
