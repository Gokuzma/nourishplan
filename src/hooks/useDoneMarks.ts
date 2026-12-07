import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'

// The table is newer than the generated types
type LooseClient = { from: (table: string) => ReturnType<typeof supabase.from> }
const marksTable = () => (supabase as unknown as LooseClient).from('household_done_marks')

/**
 * Things ticked off for the whole household (a thaw taken out, a prep
 * started): the keys done, and a way to tick one. `markDone` answers true
 * only for the first tick, so what follows it (a note on the board) happens
 * once however many devices tap.
 */
export function useDoneMarks(prefix: string) {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()
  const { data: keys = [], isSuccess: loaded } = useQuery({
    queryKey: ['done-marks', householdId, prefix],
    refetchInterval: 60000,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await marksTable().select('key').eq('household_id', householdId!).like('key', `${prefix}%`).order('created_at', { ascending: false }).limit(200)
      if (error) throw error
      return ((data ?? []) as unknown as { key: string }[]).map(row => row.key)
    },
    enabled: !!householdId,
  })

  async function markDone(key: string): Promise<boolean> {
    if (!householdId || !session) return false
    const { data, error } = await marksTable()
      .upsert({ household_id: householdId, key, done_by: session.user.id } as never, { onConflict: 'household_id,key', ignoreDuplicates: true })
      .select('id')
    queryClient.invalidateQueries({ queryKey: ['done-marks', householdId] })
    // Nothing came back: someone had ticked it already
    return !error && (data ?? []).length > 0
  }

  return { keys, markDone, loaded }
}
