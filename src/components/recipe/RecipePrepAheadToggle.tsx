import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

type PrepKind = 'make' | 'start' | null

interface RecipePrepAheadToggleProps {
  recipeId: string
  /** 'make': made the evening before (overnight oats). 'start': started the evening before (a marinade, a soak). */
  value: PrepKind
}

/**
 * What a recipe needs the night before, if anything. Made the night before:
 * the Today page offers to make it that evening, and making it is the cook.
 * Started the night before: the Today page only reminds; the cooking, and the
 * ingredients leaving the inventory, stay with the day it is planned.
 */
export function RecipePrepAheadToggle({ recipeId, value }: RecipePrepAheadToggleProps) {
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: async (next: PrepKind) => {
      const { error } = await supabase.from('recipes').update({ prep_ahead: next !== null, prep_ahead_kind: next }).eq('id', recipeId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recipes'] })
      queryClient.invalidateQueries({ queryKey: ['recipe', recipeId] })
    },
  })

  return (
    <div className="flex items-center justify-between gap-3 py-3 border-t border-accent/20 flex-wrap">
      <div className="flex flex-col">
        <label htmlFor="prep-ahead" className="text-sm font-medium text-text font-sans">The night before</label>
        <span className="text-xs text-text/50 font-sans">
          {value === 'make'
            ? 'The Today page offers to make it the evening before; that is the cook'
            : value === 'start'
              ? 'The Today page reminds you the evening before; the cooking stays with its day'
              : 'The Today page can remind you the evening before it is planned'}
          {save.isError && <span role="alert" className="text-red-600"> · could not save, try again</span>}
        </span>
      </div>
      <select
        id="prep-ahead"
        value={value ?? ''}
        disabled={save.isPending}
        onChange={event => save.mutate(event.target.value === '' ? null : (event.target.value as 'make' | 'start'))}
        className="rounded-[--radius-btn] border border-secondary bg-background px-2 py-1.5 text-sm text-text"
      >
        <option value="">nothing to do</option>
        <option value="make">made the night before (overnight oats)</option>
        <option value="start">started the night before (marinate, soak)</option>
      </select>
    </div>
  )
}
