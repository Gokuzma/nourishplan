import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useHousehold } from '../../hooks/useHousehold'
import { MOVED_NOTE } from '../../utils/missingIngredients'

interface CarryOverItemsProps {
  /** The week being looked at (its first day, YYYY-MM-DD). */
  weekStart: string
  /** This week's list, when it exists already. */
  listId?: string
}

function daysBefore(date: string, days: number): string {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

/**
 * Things typed onto last week's list and never ticked off: offered to be moved
 * onto this week's list, so a running list carries on from week to week.
 * Rows the plan generated are not carried; each week's plan makes its own.
 */
export function CarryOverItems({ weekStart, listId }: CarryOverItemsProps) {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const lastWeek = daysBefore(weekStart, 7)

  const { data: leftOver = [] } = useQuery({
    queryKey: ['grocery', householdId, 'left-over', lastWeek],
    queryFn: async (): Promise<{ id: string; food_name: string }[]> => {
      const { data, error } = await supabase
        .from('grocery_items')
        .select('id, food_name, grocery_lists!inner(week_start)')
        .eq('household_id', householdId!)
        .eq('is_manual', true)
        .eq('is_checked', false)
        .eq('grocery_lists.week_start', lastWeek)
        // Moved to this week's list already: only the note it left behind is here
        .or(`notes.is.null,notes.neq.${MOVED_NOTE}`)
      if (error) throw error
      return (data ?? []).map(row => ({ id: row.id, food_name: row.food_name }))
    },
    enabled: !!householdId,
  })

  const bringOver = useMutation({
    mutationFn: async () => {
      let target = listId
      if (!target) {
        const { data: list, error } = await supabase
          .from('grocery_lists')
          .upsert(
            { household_id: householdId!, week_start: weekStart, generated_by: session!.user.id },
            { onConflict: 'household_id,week_start' },
          )
          .select('id')
          .single()
        if (error) throw error
        target = list.id
      }
      const { error } = await supabase
        .from('grocery_items')
        .update({ list_id: target })
        .in('id', leftOver.map(item => item.id))
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['grocery', householdId] })
      queryClient.invalidateQueries({ queryKey: ['grocery-items'] })
    },
  })

  if (leftOver.length === 0) return null

  const names = leftOver.slice(0, 3).map(item => item.food_name).join(', ')
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2 text-sm border border-accent/40 bg-accent/10 rounded-[--radius-btn]" data-testid="carry-over">
      <span className="text-text">
        {leftOver.length} thing{leftOver.length === 1 ? '' : 's'} you added last week {leftOver.length === 1 ? 'was' : 'were'} never ticked off: {names}
        {leftOver.length > 3 ? '…' : ''}
      </span>
      <button onClick={() => bringOver.mutate()} disabled={bringOver.isPending} className="shrink-0 text-xs font-semibold underline">
        Bring over
      </button>
    </div>
  )
}
