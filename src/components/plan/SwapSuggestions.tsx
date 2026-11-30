import { useMemo, useState } from 'react'
import { useAssignSlot, useMealPlanSlots } from '../../hooks/useMealPlan'
import { useGetOrCreateMealForRecipe } from '../../hooks/useMeals'
import { useRecipeMacros, useRecipes } from '../../hooks/useRecipes'
import { DEFAULT_SLOTS } from '../../utils/mealPlan'
import { slotLabel } from '../../utils/slotStates'
import { swapCandidates, swapTargetFor } from '../../utils/swapCandidates'

interface SwapSuggestionsProps {
  planId: string
  weekStart: string
  /** The repeated meal (meal id, as the repeat warning carries it). */
  mealId: string
}

/**
 * For a meal that repeats too often: two or three recipes that could take its
 * place at one of its slots, closest in calories and protein so the week's
 * nutrition holds. Nothing changes until one is chosen. The text box narrows
 * the suggestions to recipes with those words in their name.
 */
export function SwapSuggestions({ planId, weekStart, mealId }: SwapSuggestionsProps) {
  const { data: slots = [] } = useMealPlanSlots(planId)
  const { data: recipes = [] } = useRecipes()
  const { data: macrosById } = useRecipeMacros()
  const assignSlot = useAssignSlot()
  const mealForRecipe = useGetOrCreateMealForRecipe()
  const [query, setQuery] = useState('')
  const [failed, setFailed] = useState(false)

  const target = useMemo(() => swapTargetFor(slots, mealId), [slots, mealId])
  const candidates = useMemo(
    () => (target ? swapCandidates(recipes, macrosById, slots, target, query) : []),
    [recipes, macrosById, slots, target, query],
  )
  const busy = assignSlot.isPending || mealForRecipe.isPending

  if (!target) {
    return (
      <p className="text-xs text-text/60 font-sans mt-1">
        Every place this meal appears this week is locked or leftovers. Unlock one to swap it.
      </p>
    )
  }

  async function choose(recipeId: string) {
    if (!target) return
    setFailed(false)
    try {
      const newMealId = await mealForRecipe.mutateAsync(recipeId)
      const slotOrder = DEFAULT_SLOTS.indexOf(target.slot_name as typeof DEFAULT_SLOTS[number])
      await assignSlot.mutateAsync({
        planId,
        dayIndex: target.day_index,
        slotName: target.slot_name,
        slotOrder: slotOrder >= 0 ? slotOrder : DEFAULT_SLOTS.length,
        mealId: newMealId,
        isOverride: true,
      })
    } catch {
      setFailed(true)
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-1.5" data-testid="swap-suggestions">
      <p className="text-xs text-text/60 font-sans">
        Replace it on {slotLabel(weekStart, target.day_index, target.slot_name)} with:
      </p>
      {candidates.length === 0 ? (
        <p className="text-xs text-text/60 font-sans">
          {query.trim() ? 'No recipe with those words fits this meal.' : 'No other recipe in your cookbook fits this meal.'}
        </p>
      ) : (
        candidates.map(recipe => {
          const macros = macrosById?.get(recipe.id)
          return (
            <button
              key={recipe.id}
              type="button"
              disabled={busy}
              onClick={() => choose(recipe.id)}
              className="w-full text-left px-3 py-2 rounded-lg border border-accent/30 bg-surface hover:bg-primary/5 text-sm text-text font-sans transition-colors disabled:opacity-60"
            >
              <span className="block">{recipe.name}</span>
              <span className="block text-xs text-text/50">
                {macros && macros.calories > 0
                  ? `${Math.round(macros.calories)} kcal · P ${Math.round(macros.protein)}g per serving`
                  : 'No nutrition data'}
              </span>
            </button>
          )
        })
      )}
      <input
        type="text"
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder="Want something else? Type a word, e.g. chicken, soup"
        aria-label="Narrow the suggestions"
        className="w-full px-3 py-2 text-sm rounded-lg border border-accent/20 bg-transparent text-text font-sans"
      />
      {failed && <p role="alert" className="text-xs text-red-600 font-sans">The swap could not be saved. Try again.</p>}
    </div>
  )
}
