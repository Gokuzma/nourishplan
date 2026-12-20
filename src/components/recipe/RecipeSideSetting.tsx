import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import type { SideKind, SideNeed } from '../../types/database'
import { isDrinkOnly } from '../../utils/recipeSupply'

interface RecipeSideSettingProps {
  recipeId: string
  mealTypes: string[]
  needsSide: SideNeed | null
  sideKind: SideKind | null
}

/**
 * Sides, for Generate Plan. A main says what it needs alongside it (a carb, a
 * veggie or both), and the planner adds a matching side when it plans it. A
 * side recipe says what it is, so the planner can pick it.
 */
export function RecipeSideSetting({ recipeId, mealTypes, needsSide, sideKind }: RecipeSideSettingProps) {
  const queryClient = useQueryClient()
  const isSide = mealTypes.includes('Side')
  const save = useMutation({
    mutationFn: async (updates: { needs_side?: SideNeed | null; side_kind?: SideKind | null }) => {
      const { error } = await supabase.from('recipes').update(updates).eq('id', recipeId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recipes'] })
      queryClient.invalidateQueries({ queryKey: ['recipe', recipeId] })
    },
  })

  // Desserts, drinks and ingredients (sauces, doughs) neither need nor are sides
  if (!isSide && (mealTypes.some(type => type === 'Dessert' || type === 'Ingredient') || isDrinkOnly(mealTypes))) return null

  const hint = isSide
    ? sideKind
      ? `Generate Plan can add it to a meal that needs a ${sideKind}`
      : 'Generate Plan does not add it to meals by itself'
    : needsSide === 'both'
      ? 'Generate Plan adds a carb and a veggie side when it plans this'
      : needsSide === 'carb' || needsSide === 'veggie'
        ? `Generate Plan adds a ${needsSide} side when it plans this`
        : needsSide === 'none'
          ? 'A meal on its own'
          : 'Not decided yet: say whether it needs a side'

  return (
    <div className="flex items-center justify-between gap-3 py-3 border-t border-accent/20 flex-wrap" data-testid="recipe-side-setting">
      <div className="flex flex-col">
        <label htmlFor="recipe-side" className="text-sm font-medium text-text font-sans">{isSide ? 'Kind of side' : 'Needs a side'}</label>
        <span className="text-xs text-text/50 font-sans">
          {hint}
          {save.isError && <span role="alert" className="text-red-600"> · could not save, try again</span>}
        </span>
      </div>
      {isSide ? (
        <select
          id="recipe-side"
          value={sideKind ?? ''}
          disabled={save.isPending}
          onChange={event => save.mutate({ side_kind: event.target.value === '' ? null : (event.target.value as SideKind) })}
          className="rounded-[--radius-btn] border border-secondary bg-background px-2 py-1.5 text-sm text-text"
        >
          <option value="">not added by itself</option>
          <option value="carb">a carb (rice, bread, potatoes)</option>
          <option value="veggie">a veggie</option>
        </select>
      ) : (
        <select
          id="recipe-side"
          value={needsSide ?? ''}
          disabled={save.isPending}
          onChange={event => save.mutate({ needs_side: event.target.value === '' ? null : (event.target.value as SideNeed) })}
          className="rounded-[--radius-btn] border border-secondary bg-background px-2 py-1.5 text-sm text-text"
        >
          <option value="">not decided</option>
          <option value="none">nothing, a meal on its own</option>
          <option value="carb">a carb</option>
          <option value="veggie">a veggie</option>
          <option value="both">a carb and a veggie</option>
        </select>
      )}
    </div>
  )
}
