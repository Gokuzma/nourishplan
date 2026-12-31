import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useHousehold } from './useHousehold'
import { queryKeys } from '../lib/queryKeys'
import { labelOf, type LabelValues } from '../utils/labelFields'

export interface PastLabel {
  /** The food's name as it was in stock */
  name: string
  label: LabelValues
  brand: string | null
  unit_size: number | null
  unit_size_unit: 'g' | 'ml' | null
  /** Taken from an estimate or a barcode record rather than the package */
  unchecked: boolean
  source: 'estimate' | 'barcode' | null
}

const LABEL_COLUMNS = 'food_name, brand, unit_size, unit_size_unit, purchased_at, nutrition_source, serving_description, serving_unit, serving_grams, servings_per_unit, serving_calories, serving_protein_g, serving_carbs_g, serving_fat_g, serving_fiber_g, serving_sugar_g, serving_sodium_mg, serving_micronutrients'

/**
 * The label each food last had in stock, by its name in lower case: from rows
 * still in stock and rows used up. A food bought again gets the same label.
 * A label read from the package wins over an estimate of the same food.
 */
export function usePastLabels() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  return useQuery({
    queryKey: queryKeys.inventory.pastLabels(householdId),
    queryFn: async (): Promise<Map<string, PastLabel>> => {
      const { data, error } = await supabase
        .from('inventory_items')
        .select(LABEL_COLUMNS)
        .eq('household_id', householdId!)
        .not('serving_calories', 'is', null)
        .eq('is_leftover', false)
        .order('purchased_at', { ascending: false })
        .limit(2000)
      if (error) throw error
      const byName = new Map<string, PastLabel>()
      for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
        const label = labelOf(row as Parameters<typeof labelOf>[0])
        if (!label) continue
        const key = String(row.food_name).trim().toLowerCase()
        const unchecked = row.nutrition_source != null
        const held = byName.get(key)
        if (held && (!held.unchecked || unchecked)) continue
        byName.set(key, {
          name: String(row.food_name).trim(),
          label,
          brand: (row.brand as string | null) ?? null,
          unit_size: row.unit_size != null ? Number(row.unit_size) : null,
          unit_size_unit: row.unit_size_unit === 'ml' ? 'ml' : row.unit_size_unit === 'g' ? 'g' : null,
          unchecked,
          source: row.nutrition_source === 'estimate' || row.nutrition_source === 'barcode' ? row.nutrition_source : null,
        })
      }
      return byName
    },
    enabled: !!householdId,
  })
}
