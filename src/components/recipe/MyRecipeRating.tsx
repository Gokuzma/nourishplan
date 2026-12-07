import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useHousehold } from '../../hooks/useHousehold'
import { useRateMeal } from '../../hooks/useRatings'
import { queryKeys } from '../../lib/queryKeys'

interface MyRecipeRatingProps {
  recipeId: string
  recipeName: string
}

interface OwnRating {
  id: string
  rating: number
  rated_at: string
}

// The signed-in person's own rating of a recipe, changed by tapping the stars:
// the latest rating is changed, or one is given when there is none
export function MyRecipeRating({ recipeId, recipeName }: MyRecipeRatingProps) {
  const { session } = useAuth()
  const userId = session?.user.id
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()
  const rate = useRateMeal()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { data: own } = useQuery({
    queryKey: ['my-recipe-rating', recipeId, userId],
    queryFn: async (): Promise<OwnRating | null> => {
      const { data, error: readError } = await supabase
        .from('recipe_ratings')
        .select('id, rating, rated_at')
        .eq('recipe_id', recipeId)
        .eq('rated_by_user_id', userId!)
        // A low rating the recipe was changed for is done with: the stars start again empty
        .or('addressed_at.is.null,rating.gt.3')
        .order('rated_at', { ascending: false })
        .limit(1)
      if (readError) throw readError
      return (data?.[0] as OwnRating | undefined) ?? null
    },
    enabled: !!userId,
  })

  async function choose(stars: number) {
    if (!userId || !householdId || saving || stars === own?.rating) return
    setSaving(true)
    setError(null)
    try {
      if (own) {
        const { error: updateError } = await supabase.from('recipe_ratings').update({ rating: stars }).eq('id', own.id)
        if (updateError) throw updateError
      } else {
        await rate.mutateAsync({ householdId, recipeId, recipeName, rating: stars, userId })
      }
      queryClient.invalidateQueries({ queryKey: ['my-recipe-rating', recipeId] })
      queryClient.invalidateQueries({ queryKey: ['recipe-feedback'] })
      queryClient.invalidateQueries({ queryKey: queryKeys.ratings.list(householdId) })
    } catch {
      setError('The rating could not be saved. Try again.')
    } finally {
      setSaving(false)
    }
  }

  if (!userId) return null
  const when = own ? new Date(own.rated_at + 'T00:00:00Z').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : null

  return (
    <div className="flex items-center gap-2 flex-wrap" data-testid="my-recipe-rating">
      <span className="mono" style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>Your rating</span>
      <span role="group" aria-label="Your rating" className="inline-flex">
        {[1, 2, 3, 4, 5].map(stars => (
          <button
            key={stars}
            type="button"
            disabled={saving}
            onClick={() => choose(stars)}
            aria-label={`${stars} star${stars === 1 ? '' : 's'}`}
            aria-pressed={own?.rating === stars}
            style={{ background: 'none', border: 0, padding: '0 2px', cursor: 'pointer', fontSize: 20, lineHeight: 1, color: own && stars <= own.rating ? 'var(--tomato)' : 'var(--ink-soft)' }}
          >
            {own && stars <= own.rating ? '★' : '☆'}
          </button>
        ))}
      </span>
      <span style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
        {saving ? 'Saving…' : own ? `given ${when}; tap to change it` : 'not rated yet'}
      </span>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  )
}
