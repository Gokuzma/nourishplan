import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useHousehold } from './useHousehold'
import { useInventoryItems } from './useInventory'
import { computeFifoDeductions, gramsEachFromPrices, gramsOfOne, itemGrams } from '../utils/inventory'
import { useFoodPrices } from './useFoodPrices'
import type { InventoryItem } from '../types/database'

export interface DeductionResult {
  deductions: { item: InventoryItem; deductAmount: number }[]
  missing: string[]
  error?: string
}

export function useInventoryDeduct() {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()
  const { data: allItems } = useInventoryItems() // no location filter — search all
  const { data: foodPrices } = useFoodPrices()

  return useMutation({
    mutationFn: async (
      needs: { food_id: string | null; food_name: string; quantity_grams: number }[]
    ): Promise<DeductionResult> => {
      const householdId = membership?.household_id
      if (!householdId || !allItems) {
        return { deductions: [], missing: needs.map(n => n.food_name) }
      }

      const activeItems = allItems.filter(i => !i.removed_at)
      const gramsEach = gramsEachFromPrices(foodPrices ?? [])
      const { deductions, missing } = computeFifoDeductions(activeItems, needs, gramsEach)

      if (deductions.length === 0) return { deductions: [], missing }

      // Batch update: for each deduction, compute new quantity_remaining in the item's original unit
      const updates = deductions
        .map(d => {
          const currentGrams = itemGrams(d.item, gramsEach)
          if (currentGrams === null) return null // kept by count, weight of one unknown
          const newGrams = Math.max(0, currentGrams - d.deductAmount)
          if (d.item.unit === 'units') {
            // Back to a count: 100 g of egg off 30 eggs of 50 g leaves 28
            // The size entered on the item itself, else what a saved price says one weighs
            const each = gramsOfOne(d.item, gramsEach)!
            return { id: d.item.id, quantity_remaining: Math.round((newGrams / each) * 10) / 10 }
          }
          // Convert back to original unit
          const conversionFactor = d.item.unit === 'kg' || d.item.unit === 'L' ? 1000 : 1
          const newQuantity = newGrams / conversionFactor
          return { id: d.item.id, quantity_remaining: Math.round(newQuantity * 100) / 100 }
        })
        .filter(Boolean) as { id: string; quantity_remaining: number }[]

      // Execute batch updates
      for (const upd of updates) {
        const { error } = await supabase
          .from('inventory_items')
          .update({ quantity_remaining: upd.quantity_remaining, updated_at: new Date().toISOString() })
          .eq('id', upd.id)
        if (error) {
          return { deductions, missing, error: error.message }
        }
      }

      return { deductions, missing }
    },
    onSuccess: () => {
      const householdId = membership?.household_id
      if (householdId) {
        queryClient.invalidateQueries({ queryKey: ['inventory', householdId] })
      }
    },
  })
}
