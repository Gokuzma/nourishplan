import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

interface RecipePrepAheadToggleProps {
  recipeId: string
  value: boolean
}

/**
 * "Prep the night before" on a recipe: overnight oats, anything that soaks,
 * marinates or sets. The Today page then lists it the evening before.
 */
export function RecipePrepAheadToggle({ recipeId, value }: RecipePrepAheadToggleProps) {
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: async (next: boolean) => {
      const { error } = await supabase.from('recipes').update({ prep_ahead: next }).eq('id', recipeId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recipes'] })
      queryClient.invalidateQueries({ queryKey: ['recipe', recipeId] })
    },
  })

  return (
    <div className="flex items-center justify-between gap-3 py-3 border-t border-accent/20">
      <div className="flex flex-col">
        <label htmlFor="prep-ahead" className="text-sm font-medium text-text font-sans">Prep the night before</label>
        <span className="text-xs text-text/50 font-sans">
          The Today page reminds you the evening before it is planned
          {save.isError && <span role="alert" className="text-red-600"> · could not save, try again</span>}
        </span>
      </div>
      <input
        id="prep-ahead"
        type="checkbox"
        checked={value}
        disabled={save.isPending}
        onChange={event => save.mutate(event.target.checked)}
        className="w-5 h-5"
      />
    </div>
  )
}
