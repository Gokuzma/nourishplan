import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import { useDoneMarks } from '../../hooks/useDoneMarks'
import { localToday } from '../../utils/localDate'
import { yesterdayLeftOpen } from '../../utils/unclosedDay'

/**
 * On today's page when yesterday was never closed: the evening reminder is
 * easily missed, and after midnight nothing else says so. Only for a household
 * that closes its days. Goes once yesterday is closed, or set aside by anyone.
 */
export function UnclosedDayCard({ onClose }: { onClose: (date: string) => void }) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const { keys, markDone, loaded } = useDoneMarks('close-day:')
  const today = localToday()
  const { data: closedDays } = useQuery({
    queryKey: ['day-closings', householdId, 'recent', today],
    queryFn: async (): Promise<string[]> => {
      const from = new Date(today + 'T00:00:00Z')
      from.setUTCDate(from.getUTCDate() - 14)
      const { data, error } = await supabase.from('day_closings').select('day').eq('household_id', householdId!).gte('day', from.toISOString().slice(0, 10))
      if (error) throw error
      return (data ?? []).map(row => row.day)
    },
    enabled: !!householdId,
  })

  const open = closedDays && loaded ? yesterdayLeftOpen(today, closedDays, keys) : null
  if (!open) return null
  const weekday = new Date(open + 'T00:00:00Z').toLocaleDateString('en-CA', { weekday: 'long', timeZone: 'UTC' })
  return (
    <div data-testid="unclosed-day" className="bg-secondary rounded-[--radius-card] border border-accent/30 p-4 mb-3">
      <h3 className="text-base font-semibold text-text">Yesterday isn't closed yet</h3>
      <p className="mt-1" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>What was eaten on {weekday} is still counted in the inventory.</p>
      <div className="flex gap-2 mt-2">
        <button type="button" className="btn btn-sm" onClick={() => onClose(open)}>Close {weekday}</button>
        <button type="button" className="btn btn-sm" onClick={() => markDone(`close-day:${open}`)}>Not needed</button>
      </div>
    </div>
  )
}
