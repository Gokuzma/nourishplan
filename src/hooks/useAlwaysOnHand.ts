import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useHousehold } from './useHousehold'
import { queryKeys } from '../lib/queryKeys'
import { isBasicFor } from '../../supabase/functions/_shared/foodNames'

/** A basic the household always has. While on_hand, the planner and the grocery list count it as in the house. */
export interface AlwaysOnHand {
  id: string
  name: string
  on_hand: boolean
}

/** The household's always-on-hand basics, by name. */
export function useAlwaysOnHand() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.inventory.alwaysOnHand(householdId),
    queryFn: async (): Promise<AlwaysOnHand[]> => {
      const { data, error } = await supabase
        .from('always_on_hand')
        .select('id, name, on_hand')
        .eq('household_id', householdId!)
        .order('name')
      if (error) throw error
      return data ?? []
    },
    enabled: !!householdId,
  })
}

/** The used-up jars that foods put into the stock fill again, by name. */
export function jarsFilledBy<T extends { name: string; on_hand: boolean }>(jars: T[], foodNames: string[]): T[] {
  return jars.filter(jar => !jar.on_hand && foodNames.some(name => isBasicFor(jar.name, name)))
}

/**
 * Switches on the jars that are back in the house. The food is in the stock by
 * now, so a jar that could not be switched on stays empty on the rack, to tap.
 */
export async function refillJars(householdId: string, foodNames: string[]): Promise<void> {
  if (foodNames.length === 0) return
  const { data } = await supabase.from('always_on_hand').select('id, name, on_hand').eq('household_id', householdId).eq('on_hand', false)
  const filled = jarsFilledBy(data ?? [], foodNames)
  if (filled.length > 0) await supabase.from('always_on_hand').update({ on_hand: true }).in('id', filled.map(jar => jar.id))
}

// The planner, the grocery list and the stock all read these, so all of them are refreshed
function useRefresh() {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()
  return () => {
    queryClient.invalidateQueries({ queryKey: ['inventory', membership?.household_id] })
    queryClient.invalidateQueries({ queryKey: ['grocery'] })
  }
}

/** Adds basics by name; a name already on the list is switched back on instead. */
export function useAddAlwaysOnHand() {
  const { data: membership } = useHousehold()
  const refresh = useRefresh()

  return useMutation({
    mutationFn: async ({ names, existing }: { names: string[]; existing: AlwaysOnHand[] }) => {
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')
      const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
      const cleaned = [...new Set(names.map(name => name.trim().slice(0, 60)).filter(Boolean))]
      const toSwitchOn = existing.filter(basic => !basic.on_hand && cleaned.some(name => same(name, basic.name)))
      const toAdd = cleaned.filter(name => !existing.some(basic => same(basic.name, name)))
      if (toSwitchOn.length > 0) {
        const { error } = await supabase.from('always_on_hand').update({ on_hand: true }).in('id', toSwitchOn.map(basic => basic.id))
        if (error) throw error
      }
      if (toAdd.length > 0) {
        const { error } = await supabase.from('always_on_hand').insert(toAdd.map(name => ({ household_id: householdId, name })))
        if (error) throw error
      }
    },
    onSuccess: refresh,
  })
}

/** Switches a basic on (assumed in the house) or off (go by the stock). */
export function useSetOnHand() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async ({ id, onHand }: { id: string; onHand: boolean }) => {
      const { error } = await supabase.from('always_on_hand').update({ on_hand: onHand }).eq('id', id)
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

/** Takes a basic off the list altogether. */
export function useRemoveAlwaysOnHand() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('always_on_hand').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: refresh,
  })
}
