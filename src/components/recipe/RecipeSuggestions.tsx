import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import { useInventoryItems } from '../../hooks/useInventory'
import { useHouseholdMembers } from '../../hooks/useHousehold'
import { useFoodPrices, useReferencePrices, getPriceForIngredient } from '../../hooks/useFoodPrices'
import { AddToPlanButton } from './AddToPlanButton'
import { fallbackCostPer100g, typicalCostPer100g } from '../../../supabase/functions/_shared/planBudget'

interface RecipeSuggestionsProps {
  /** With it, what the household said after eating the recipe is shown and can be worked in. */
  recipeId?: string
  recipeName: string
  servings: number
  ingredients: { ingredient_id: string; ingredient_name?: string | null; quantity_grams: number }[]
  /** Opens the helper that changes this recipe itself, with what to say first when it comes from feedback. */
  onChangeWithHelper?: (opening?: string) => void
  /** Meals the recipe fits; a recipe saved from the suggestions keeps them. */
  mealTypes?: string[]
}

interface Suggestion {
  replace: string
  with: string
  why: string
}

type Mode = 'have' | 'cheaper' | 'protein' | 'feedback'

interface RatingRow {
  id: string
  rating: number
  feedback: string | null
  rated_at: string
  rated_by_user_id: string | null
  addressed_at: string | null
  delete_requested: boolean
}

const MAX_RECIPE_NAME_LENGTH = 79

function suggestionKey(suggestion: Suggestion): string {
  return `${suggestion.replace}-${suggestion.with}`
}

function isAddition(suggestion: Suggestion): boolean {
  return suggestion.replace.trim().toLowerCase() === 'add'
}

/**
 * Just the food from a suggestion's wording, for a recipe name:
 * "Ground beef + black beans (cooked), ~1/2 cup per serving" gives "black beans".
 */
function shortFood(text: string): string {
  const beforeAmount = text.split(',')[0].replace(/\s*\([^)]*\)/g, '')
  return (beforeAmount.split(' + ').pop() ?? beforeAmount).trim().toLowerCase()
}

/** "Tacos (with black beans and flour tortillas)", kept under 80 characters. */
function changedRecipeName(recipeName: string, chosen: Suggestion[]): string {
  for (let count = chosen.length; count > 0; count--) {
    const name = `${recipeName} (with ${chosen.slice(0, count).map(suggestion => shortFood(suggestion.with)).join(' and ')})`
    if (name.length <= MAX_RECIPE_NAME_LENGTH) return name
  }
  const suffix = ' (changed)'
  return `${recipeName.slice(0, MAX_RECIPE_NAME_LENGTH - suffix.length).trim()}${suffix}`
}

/** The original ingredients, then the chosen changes, for the recipe generator. */
function changedRecipeDescription(
  recipeName: string,
  servings: number,
  ingredients: RecipeSuggestionsProps['ingredients'],
  chosen: Suggestion[],
): string {
  const original = ingredients
    .filter(ing => (ing.ingredient_name ?? '').trim() !== '')
    .map(ing => `${Math.round(ing.quantity_grams)} g ${ing.ingredient_name}`)
    .join(', ')
  const changes = chosen
    .map(suggestion => (isAddition(suggestion) ? `Add ${suggestion.with}.` : `Replace ${suggestion.replace} with ${suggestion.with}.`))
    .join(' ')
  return `a changed version of the recipe "${recipeName}", which serves ${servings} and is made with: ${original}. Make these changes and keep everything else the same: ${changes}`
}

/**
 * "Suggest changes" on a recipe: ways to cook it with what is in the house, or
 * to make it cheaper. The recipe itself is not changed: ticked suggestions can
 * be saved as a new recipe beside it.
 */
export function RecipeSuggestions({ recipeId, onChangeWithHelper, recipeName, servings, ingredients, mealTypes }: RecipeSuggestionsProps) {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const { data: inventory = [] } = useInventoryItems()
  const { data: foodPrices } = useFoodPrices()
  const { data: referencePrices } = useReferencePrices()
  // Foods nobody should be offered: won't-eat entries and written-in restrictions
  const { data: avoid = [] } = useQuery({
    queryKey: ['recipe-suggestions-avoid', householdId],
    queryFn: async (): Promise<string[]> => {
      const [wontEat, restrictions] = await Promise.all([
        supabase.from('wont_eat_entries').select('food_name').eq('household_id', householdId!),
        supabase.from('dietary_restrictions').select('predefined, custom_entries').eq('household_id', householdId!),
      ])
      if (wontEat.error) throw wontEat.error
      if (restrictions.error) throw restrictions.error
      return [...new Set([
        ...(wontEat.data ?? []).map(row => row.food_name),
        ...(restrictions.data ?? []).flatMap(row => [...(row.predefined ?? []), ...(row.custom_entries ?? [])]),
      ])]
    },
    enabled: !!householdId,
  })

  // What people said about it after eating: low ratings and any written feedback, newest first
  const { data: members = [] } = useHouseholdMembers()
  const { data: ratings = [] } = useQuery({
    queryKey: ['recipe-feedback', recipeId],
    queryFn: async (): Promise<RatingRow[]> => {
      const { data, error: readError } = await supabase
        .from('recipe_ratings')
        .select('id, rating, feedback, rated_at, rated_by_user_id, addressed_at, delete_requested' as 'id, rating, rated_at, rated_by_user_id')
        .eq('recipe_id', recipeId!)
        .order('rated_at', { ascending: false })
        .limit(30)
      if (readError) throw readError
      return (data ?? []) as unknown as RatingRow[]
    },
    enabled: !!recipeId,
  })
  const openFeedback = ratings.filter(row => !row.addressed_at && (row.feedback || row.rating <= 3 || row.delete_requested))
  const deleteAsked = openFeedback.some(row => row.delete_requested)
  const written = openFeedback.filter(row => row.feedback)
  const raterName = (userId: string | null) => members.find(member => member.user_id === userId)?.profiles?.display_name ?? 'Someone'
  async function markAddressed(ids: string[]) {
    await supabase.from('recipe_ratings').update({ addressed_at: new Date().toISOString() } as never).in('id', ids)
    queryClient.invalidateQueries({ queryKey: ['recipe-feedback'] })
  }

  const [mode, setMode] = useState<Mode | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ suggestions: Suggestion[]; note: string } | null>(null)
  const [ticked, setTicked] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saved, setSaved] = useState<{ id: string; name: string } | null>(null)
  // Saved with "Save and add to plan": the day and meal choice opens once it is saved
  const [planAfterSave, setPlanAfterSave] = useState(false)

  const inStock = inventory.filter(item => item.removed_at === null && item.quantity_remaining > 0)

  async function ask(chosen: Mode) {
    if (!householdId) return
    setMode(chosen)
    setLoading(true)
    setError(null)
    setResult(null)
    setTicked([])
    setSaveError(null)
    setSaved(null)
    const typical = typicalCostPer100g((referencePrices ?? []).map(r => r.cost_per_100g))
    const lines = ingredients.map(ing => {
      const name = ing.ingredient_name ?? ''
      const lower = name.trim().toLowerCase()
      const price = getPriceForIngredient(foodPrices ?? [], ing.ingredient_id, undefined, name, referencePrices)
        ?? fallbackCostPer100g(name, typical)
      return {
        name,
        grams: ing.quantity_grams,
        have: inStock.some(item => item.food_id === ing.ingredient_id || item.food_name.trim().toLowerCase() === lower),
        cost: (ing.quantity_grams / 100) * price,
      }
    })
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('suggest-recipe-changes', {
        body: {
          householdId,
          recipeName,
          servings,
          mode: chosen,
          ingredients: lines,
          // Snacks eaten as they are (granola bars, cheese strings) are not offered as ingredients
          inventory: [...new Set(inStock.filter(item => !item.eat_as_is).map(item => item.food_name))],
          avoid,
          ...(chosen === 'feedback' ? { feedback: written.map(row => row.feedback!) } : {}),
        },
      })
      if (invokeError) throw invokeError
      if (!data?.success) throw new Error(data?.error || 'Suggestions failed')
      setResult({ suggestions: data.suggestions ?? [], note: data.note ?? '' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suggestions failed. Try again.')
    } finally {
      setLoading(false)
    }
  }

  function toggle(key: string) {
    setTicked(current => (current.includes(key) ? current.filter(k => k !== key) : [...current, key]))
  }

  async function saveAsNewRecipe(thenPlan: boolean) {
    setPlanAfterSave(thenPlan)
    const chosen = (result?.suggestions ?? []).filter(suggestion => ticked.includes(suggestionKey(suggestion)))
    if (chosen.length === 0) return
    const name = changedRecipeName(recipeName, chosen)
    setSaving(true)
    setSaveError(null)
    setSaved(null)
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('create-recipe-from-suggestion', {
        body: { name, description: changedRecipeDescription(recipeName, servings, ingredients, chosen), mealTypes: mealTypes ?? [] },
      })
      if (invokeError || !data?.success || data.warning) {
        // A recipe saved without its ingredients is no use: remove the new one
        if (data?.recipeId) await supabase.from('recipes').delete().eq('id', data.recipeId)
        throw new Error(data?.error ?? data?.warning ?? 'The new recipe could not be saved. Try again.')
      }
      queryClient.invalidateQueries({ queryKey: ['recipes'] })
      setSaved({ id: data.recipeId, name })
      setTicked([])
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'The new recipe could not be saved. Try again.')
    } finally {
      setSaving(false)
    }
  }

  if (ingredients.length === 0) return null

  return (
    <div data-testid="recipe-suggestions">
      {openFeedback.length > 0 && (
        <div className="mb-3" data-testid="recipe-feedback" style={{ borderLeft: '2px solid var(--sky)', paddingLeft: 12 }}>
          <span className="eyebrow">Feedback after eating it</span>
          <ul>
            {openFeedback.map(row => (
              <li key={row.id} style={{ padding: '4px 0', fontSize: 13 }}>
                <span className="mono" style={{ fontSize: 11, color: 'var(--ink-dim)' }}>
                  {raterName(row.rated_by_user_id)} · {row.rating} of 5 · {new Date(row.rated_at + 'T00:00:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}
                </span>
                {row.delete_requested && <span className="block" data-testid="recipe-delete-asked" style={{ color: 'var(--tomato)', fontWeight: 600 }}>Asked for this recipe to be deleted</span>}
                {row.feedback && <span className="block" style={{ overflowWrap: 'anywhere' }}>{row.feedback}</span>}
              </li>
            ))}
          </ul>
          <div className="flex gap-2 flex-wrap mt-1">
            {written.length > 0 && (
              <button
                onClick={() => (onChangeWithHelper
                  ? onChangeWithHelper(`After eating it we said: ${written.map(row => `"${row.feedback}"`).join(' and ')} Change the recipe to answer that.`)
                  : ask('feedback'))}
                disabled={loading}
                className="btn btn-sm btn-primary"
              >
                Work this into the recipe
              </button>
            )}
            <button onClick={() => markAddressed(openFeedback.map(row => row.id))} className="btn btn-sm">{deleteAsked ? 'Keep the recipe' : 'Mark as dealt with'}</button>
          </div>
          {deleteAsked && (
            <p className="mt-1" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>
              To delete it, go to Recipes and tap the × beside its name. "Keep the recipe" clears the request.
            </p>
          )}
        </div>
      )}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="eyebrow">Suggest changes</span>
        <button onClick={() => ask('have')} disabled={loading} className="btn btn-sm">Use what we have</button>
        <button onClick={() => ask('cheaper')} disabled={loading} className="btn btn-sm">Make it cheaper</button>
        <button onClick={() => ask('protein')} disabled={loading} className="btn btn-sm">Boost protein</button>
        {onChangeWithHelper && <button onClick={() => onChangeWithHelper()} className="btn btn-sm">Change it with the helper</button>}
      </div>
      {loading && (
        <p className="serif-italic mt-2" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>
          {mode === 'have' ? 'Looking through your inventory…' : mode === 'protein' ? 'Looking for ways to add protein…' : mode === 'feedback' ? 'Working out what would answer the feedback…' : 'Looking for cheaper ingredients…'}
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
      {result && (
        <div className="mt-2" style={{ borderLeft: '2px solid var(--rule-soft)', paddingLeft: 12 }}>
          {result.suggestions.length === 0 && !result.note && (
            <p className="serif-italic" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>
              {mode === 'have' ? 'Nothing to change: you have what this recipe needs, or nothing at home can stand in.' : mode === 'protein' ? 'Nothing sensible to add.' : mode === 'feedback' ? 'No ingredient change would answer that feedback.' : 'No cheaper swap worth making.'}
            </p>
          )}
          <ul>
            {result.suggestions.map(suggestion => (
              <li key={suggestionKey(suggestion)} style={{ padding: '6px 0' }}>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={ticked.includes(suggestionKey(suggestion))}
                    onChange={() => toggle(suggestionKey(suggestion))}
                    disabled={saving}
                  />
                  <span>
                    <span className="serif" style={{ fontSize: 14 }}>
                      {isAddition(suggestion) ? `Add ${suggestion.with}` : `${suggestion.replace} → ${suggestion.with}`}
                    </span>
                    <span className="block" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>{suggestion.why}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {result.note && <p className="serif-italic" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>{result.note}</p>}
          {ticked.length > 0 && (
            <div className="flex gap-2 flex-wrap mt-2">
              <button onClick={() => saveAsNewRecipe(true)} disabled={saving} className="btn btn-primary btn-sm">Save and add to plan</button>
              <button onClick={() => saveAsNewRecipe(false)} disabled={saving} className="btn btn-sm">Save as a new recipe</button>
            </div>
          )}
          {saving && <p className="serif-italic mt-2" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>Saving the new recipe…</p>}
          {saveError && <p role="alert" className="mt-2 text-xs text-red-600">{saveError}</p>}
          {saved && (
            <p className="mt-2" style={{ fontSize: 13 }}>
              Saved as {saved.name}.{' '}
              <Link to={`/recipes/${saved.id}`} className="underline">Open the new recipe</Link>
              <span className="ml-2"><AddToPlanButton key={saved.id} recipeId={saved.id} recipeName={saved.name} compact startOpen={planAfterSave} /></span>
            </p>
          )}
          <p className="mono" style={{ fontSize: 9, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-soft)', marginTop: 6 }}>
            {result.suggestions.length > 0
              ? 'This recipe is not changed. Tick suggestions to save them as a new recipe.'
              : 'Suggestions only. The recipe is not changed.'}
          </p>
        </div>
      )}
    </div>
  )
}
