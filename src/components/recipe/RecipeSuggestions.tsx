import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import { useInventoryItems } from '../../hooks/useInventory'
import { useFoodPrices, useReferencePrices, getPriceForIngredient } from '../../hooks/useFoodPrices'
import { fallbackCostPer100g, typicalCostPer100g } from '../../../supabase/functions/_shared/planBudget'

interface RecipeSuggestionsProps {
  recipeName: string
  servings: number
  ingredients: { ingredient_id: string; ingredient_name?: string | null; quantity_grams: number }[]
}

interface Suggestion {
  replace: string
  with: string
  why: string
}

type Mode = 'have' | 'cheaper' | 'protein'

/**
 * "Suggest changes" on a recipe: ways to cook it with what is in the house, or
 * to make it cheaper. Advice only; the recipe itself is not changed.
 */
export function RecipeSuggestions({ recipeName, servings, ingredients }: RecipeSuggestionsProps) {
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

  const [mode, setMode] = useState<Mode | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ suggestions: Suggestion[]; note: string } | null>(null)

  const inStock = inventory.filter(item => item.removed_at === null && item.quantity_remaining > 0)

  async function ask(chosen: Mode) {
    if (!householdId) return
    setMode(chosen)
    setLoading(true)
    setError(null)
    setResult(null)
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

  if (ingredients.length === 0) return null

  return (
    <div data-testid="recipe-suggestions">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="eyebrow">Suggest changes</span>
        <button onClick={() => ask('have')} disabled={loading} className="btn btn-sm">Use what we have</button>
        <button onClick={() => ask('cheaper')} disabled={loading} className="btn btn-sm">Make it cheaper</button>
        <button onClick={() => ask('protein')} disabled={loading} className="btn btn-sm">Boost protein</button>
      </div>
      {loading && (
        <p className="serif-italic mt-2" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>
          {mode === 'have' ? 'Looking through your inventory…' : mode === 'protein' ? 'Looking for ways to add protein…' : 'Looking for cheaper ingredients…'}
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
      {result && (
        <div className="mt-2" style={{ borderLeft: '2px solid var(--rule-soft)', paddingLeft: 12 }}>
          {result.suggestions.length === 0 && !result.note && (
            <p className="serif-italic" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>
              {mode === 'have' ? 'Nothing to change: you have what this recipe needs, or nothing at home can stand in.' : mode === 'protein' ? 'Nothing sensible to add.' : 'No cheaper swap worth making.'}
            </p>
          )}
          <ul>
            {result.suggestions.map(suggestion => (
              <li key={`${suggestion.replace}-${suggestion.with}`} style={{ padding: '6px 0' }}>
                <span className="serif" style={{ fontSize: 14 }}>
                  {suggestion.replace.toLowerCase() === 'add' ? `Add ${suggestion.with}` : `${suggestion.replace} → ${suggestion.with}`}
                </span>
                <span className="block" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>{suggestion.why}</span>
              </li>
            ))}
          </ul>
          {result.note && <p className="serif-italic" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>{result.note}</p>}
          <p className="mono" style={{ fontSize: 9, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-soft)', marginTop: 6 }}>
            Suggestions only. The recipe is not changed.
          </p>
        </div>
      )}
    </div>
  )
}
