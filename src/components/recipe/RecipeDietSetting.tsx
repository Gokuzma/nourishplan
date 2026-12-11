import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { checkDiet, DIET_LABEL } from '../../utils/recipeDiet'
import type { Diet } from '../../types/database'

interface RecipeDietSettingProps {
  recipeId: string
  ingredientNames: string[]
  override: Diet | null
}

/**
 * Vegetarian or vegan, as worked out from the ingredients, for the Cookbook's
 * filters. The household can correct it; the correction stays when the
 * ingredients change.
 */
export function RecipeDietSetting({ recipeId, ingredientNames, override }: RecipeDietSettingProps) {
  const queryClient = useQueryClient()
  const check = checkDiet(ingredientNames)
  const save = useMutation({
    mutationFn: async (diet_override: Diet | null) => {
      const { error } = await supabase.from('recipes').update({ diet_override }).eq('id', recipeId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recipes'] })
      queryClient.invalidateQueries({ queryKey: ['recipe', recipeId] })
    },
  })

  const why = check.unsure.length > 0
    ? `not sure about ${check.unsure.slice(0, 2).join(', ')}`
    : check.meat.length > 0
      ? `has ${check.meat.slice(0, 2).join(', ')}`
      : check.animal.length > 0
        ? `has ${check.animal.slice(0, 2).join(', ')}`
        : 'no meat, fish, dairy, eggs or honey'
  const hint = override
    ? `Set by hand. The ingredients say: ${DIET_LABEL[check.diet].toLowerCase()} (${why})`
    : `From the ingredients: ${why}`

  return (
    <div className="flex items-center justify-between gap-3 py-3 border-t border-accent/20 flex-wrap" data-testid="recipe-diet-setting">
      <div className="flex flex-col min-w-0">
        <label htmlFor="recipe-diet" className="text-sm font-medium text-text font-sans">Vegetarian or vegan</label>
        <span className="text-xs text-text/50 font-sans">
          {hint}
          {save.isError && <span role="alert" className="text-red-600"> · could not save, try again</span>}
        </span>
      </div>
      <select
        id="recipe-diet"
        value={override ?? ''}
        disabled={save.isPending}
        onChange={event => save.mutate(event.target.value === '' ? null : (event.target.value as Diet))}
        className="rounded-[--radius-btn] border border-secondary bg-background px-2 py-1.5 text-sm text-text"
      >
        <option value="">{check.diet === 'neither' ? 'neither' : DIET_LABEL[check.diet].toLowerCase()} (from the ingredients)</option>
        <option value="vegan">vegan</option>
        <option value="vegetarian">vegetarian</option>
        <option value="neither">has meat or fish</option>
      </select>
    </div>
  )
}
