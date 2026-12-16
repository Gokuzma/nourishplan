import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useRecipes, useRecipeIngredientLists } from '../hooks/useRecipes'
import { StoryHead, Rule } from '../components/editorial'
import { suggestSideNeed } from '../utils/sideNeeds'
import type { RecipeSummary, SideNeed } from '../types/database'

type Choice = SideNeed | 'skip'

const CHOICES: { value: Choice; label: string }[] = [
  { value: 'skip', label: 'Skip' },
  { value: 'none', label: 'Nothing' },
  { value: 'carb', label: 'Carb' },
  { value: 'veggie', label: 'Veggie' },
  { value: 'both', label: 'Both' },
]

// Mains: not a side, a dessert or an ingredient (a sauce, a dough)
const isMain = (recipe: RecipeSummary) => !(recipe.meal_types ?? []).some(type => type === 'Side' || type === 'Dessert' || type === 'Ingredient')

/**
 * Which meals need a side. Each main not yet decided has a guess from its
 * name and ingredients; the household checks them and saves. Generate Plan
 * then adds a matching side recipe when it plans one of them.
 */
export function SideNeedsPage() {
  const { data: recipes, isPending } = useRecipes()
  const { data: ingredientLists, isPending: listsPending } = useRecipeIngredientLists()
  const queryClient = useQueryClient()
  const [showAll, setShowAll] = useState(false)
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const mains = useMemo(() => (recipes ?? []).filter(isMain), [recipes])
  const undecided = mains.filter(recipe => !recipe.needs_side)
  const shown = showAll ? mains : undecided
  const sides = (recipes ?? []).filter(recipe => (recipe.meal_types ?? []).includes('Side'))
  const carbSides = sides.filter(recipe => recipe.side_kind === 'carb').length
  const veggieSides = sides.filter(recipe => recipe.side_kind === 'veggie').length

  const suggestions = useMemo(() => {
    const byId: Record<string, { need: SideNeed; reason: string }> = {}
    for (const recipe of mains) {
      byId[recipe.id] = suggestSideNeed({
        name: recipe.name,
        servings: recipe.servings,
        meal_types: recipe.meal_types ?? [],
        ingredients: ingredientLists?.[recipe.id] ?? [],
      })
    }
    return byId
  }, [mains, ingredientLists])

  // What a row shows: the household's pick on this screen, else what is
  // saved, else the guess
  const choiceFor = (recipe: RecipeSummary): Choice => choices[recipe.id] ?? recipe.needs_side ?? suggestions[recipe.id]?.need ?? 'skip'
  const toSave = shown.filter(recipe => {
    const choice = choiceFor(recipe)
    return choice !== 'skip' && choice !== recipe.needs_side
  })

  async function saveAll() {
    setSaving(true)
    setMessage(null)
    try {
      const byNeed = new Map<SideNeed, string[]>()
      for (const recipe of toSave) {
        const need = choiceFor(recipe) as SideNeed
        byNeed.set(need, [...(byNeed.get(need) ?? []), recipe.id])
      }
      for (const [need, ids] of byNeed) {
        const { error } = await supabase.from('recipes').update({ needs_side: need }).in('id', ids)
        if (error) throw error
      }
      await queryClient.invalidateQueries({ queryKey: ['recipes'] })
      setChoices({})
      setMessage(`Saved ${toSave.length} ${toSave.length === 1 ? 'meal' : 'meals'}.`)
    } catch {
      setMessage('Could not save. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="paper px-4 md:px-8 pt-4 md:pt-6 pb-24 md:pb-8 font-sans">
      <Link to="/recipes" className="mono text-xs" style={{ color: 'var(--ink-dim)' }}>← Cookbook</Link>
      <StoryHead
        kicker="COOKBOOK"
        headline="Which meals need a side"
        byline={undecided.length > 0 ? `${undecided.length} to check` : 'All decided'}
        size="sm"
      />
      <p className="text-sm mt-3" style={{ color: 'var(--ink-dim)', maxWidth: 640 }}>
        Generate Plan adds a side to a meal marked here: a carb (rice, potatoes, bread), a veggie, or both.
        Each meal has a guess from its name and ingredients. Change any that are wrong, then save.
        Skip leaves a meal undecided.
      </p>
      <p className="text-xs mt-2" style={{ color: 'var(--ink-dim)' }} data-testid="side-recipe-counts">
        Sides it can add: {carbSides} {carbSides === 1 ? 'carb' : 'carbs'}, {veggieSides} {veggieSides === 1 ? 'veggie' : 'veggies'}.
        {' '}A side recipe is used once its page says what kind of side it is.
      </p>

      <div className="flex items-center gap-2 mt-4 mb-2 flex-wrap">
        <button type="button" className="btn btn-sm" aria-pressed={!showAll} onClick={() => setShowAll(false)} style={!showAll ? { background: 'var(--ink)', color: 'var(--paper)' } : undefined}>
          To check ({undecided.length})
        </button>
        <button type="button" className="btn btn-sm" aria-pressed={showAll} onClick={() => setShowAll(true)} style={showAll ? { background: 'var(--ink)', color: 'var(--paper)' } : undefined}>
          All meals ({mains.length})
        </button>
      </div>
      <Rule />

      {isPending || listsPending ? (
        <p className="text-sm mt-4" style={{ color: 'var(--ink-dim)' }}>Loading…</p>
      ) : shown.length === 0 ? (
        <p className="text-sm mt-4" style={{ color: 'var(--ink-dim)' }}>Every meal is decided. “All meals” shows them to change.</p>
      ) : (
        <ul className="flex flex-col" data-testid="side-needs-list">
          {shown.map(recipe => {
            const choice = choiceFor(recipe)
            const guess = suggestions[recipe.id]
            return (
              <li key={recipe.id} className="py-3 flex flex-col gap-2 md:flex-row md:items-center md:justify-between" style={{ borderBottom: '1px solid var(--rule-soft)' }}>
                <div className="min-w-0">
                  <Link to={`/recipes/${recipe.id}`} className="text-sm font-medium" style={{ color: 'var(--ink)' }}>{recipe.name}</Link>
                  <div className="text-xs" style={{ color: 'var(--ink-dim)' }}>
                    {recipe.needs_side ? 'Saved' : 'Guess'}{guess && !recipe.needs_side ? `: ${guess.reason}` : ''}
                  </div>
                </div>
                <div className="flex gap-1 flex-wrap" role="radiogroup" aria-label={`What ${recipe.name} needs on the side`}>
                  {CHOICES.map(option => (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={choice === option.value}
                      onClick={() => setChoices(current => ({ ...current, [recipe.id]: option.value }))}
                      className="mono"
                      style={{
                        fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', padding: '6px 10px', cursor: 'pointer',
                        border: '1px solid var(--rule-c)',
                        background: choice === option.value ? 'var(--ink)' : 'transparent',
                        color: choice === option.value ? 'var(--paper)' : 'var(--ink-dim)',
                      }}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <div
        className="bottom-[64px] md:bottom-0 py-3 mt-2 flex items-center justify-end gap-3 no-print"
        // Inline: the page's paper style makes its children position: relative
        style={{ position: 'sticky', background: 'var(--paper)', borderTop: '1px solid var(--rule-c)', zIndex: 20 }}
      >
        {message && <span role="status" className="text-sm" style={{ color: 'var(--ink-dim)' }}>{message}</span>}
        <button type="button" className="btn btn-primary btn-sm" disabled={saving || toSave.length === 0} onClick={saveAll} data-testid="save-side-needs">
          {saving ? 'Saving…' : toSave.length === 0 ? 'Nothing to save' : `Save ${toSave.length}`}
        </button>
      </div>
    </div>
  )
}
