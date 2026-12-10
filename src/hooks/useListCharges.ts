import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useHousehold } from './useHousehold'

export type ChargeKind = 'fees' | 'tax' | 'discount'

export interface ListCharge {
  id: string
  list_id: string
  kind: ChargeKind
  store: string | null
  amount: number
  label: string | null
}

/**
 * The fees, tax and discount lines of a list. Each order of the week (one per
 * store) can have its own.
 */
export function useListCharges(listId: string | undefined) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  return useQuery({
    queryKey: ['grocery', householdId, 'charges', listId],
    queryFn: async (): Promise<ListCharge[]> => {
      const { data, error } = await supabase
        .from('grocery_list_charges')
        .select('id, list_id, kind, store, amount, label')
        .eq('list_id', listId!)
        .order('created_at')
      if (error) throw error
      return (data ?? []).map(row => ({ ...row, kind: row.kind as ChargeKind, amount: Number(row.amount) }))
    },
    enabled: !!householdId && !!listId,
  })
}

/** What the lines add to the list's total: fees and tax, less discounts. */
export function chargesTotal(charges: ListCharge[], store?: string): number {
  return charges
    .filter(charge => store === undefined || (charge.store ?? '') === store)
    .reduce((sum, charge) => sum + (charge.kind === 'discount' ? -charge.amount : charge.amount), 0)
}
