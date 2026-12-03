import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'

export interface SlotSkip {
  id: string
  slot_id: string
  log_date: string
  /** Whose journal it is put away from; null is everyone's. */
  member_id: string | null
}

// The table is newer than the generated types
type LooseClient = { from: (table: string) => ReturnType<typeof supabase.from> }
const skipsTable = () => (supabase as unknown as LooseClient).from('plan_slot_skips')

/** Planned meals put away from the journal on a day: nobody had them, or one person passed. */
export function useSlotSkips(date: string) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  return useQuery({
    queryKey: ['slot-skips', householdId, date],
    queryFn: async (): Promise<SlotSkip[]> => {
      const { data, error } = await skipsTable().select('id, slot_id, log_date, member_id').eq('household_id', householdId!).eq('log_date', date)
      if (error) throw error
      return (data ?? []) as unknown as SlotSkip[]
    },
    enabled: !!householdId,
  })
}

export function useSkipSlot() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (skip: { slotId: string; date: string; memberId: string | null }) => {
      const { error } = await skipsTable().insert({
        household_id: householdId!,
        slot_id: skip.slotId,
        log_date: skip.date,
        member_id: skip.memberId,
        created_by: session!.user.id,
      } as never)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['slot-skips', householdId] }),
  })
}

export function useRestoreSlot() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (skipIds: string[]) => {
      const { error } = await skipsTable().delete().in('id', skipIds)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['slot-skips', householdId] }),
  })
}
