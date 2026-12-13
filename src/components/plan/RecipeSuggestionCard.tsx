import { useState } from 'react'

interface RecipeSuggestion {
  name: string
  prepMinutes: number
  description: string
}

interface RecipeSuggestionCardProps {
  suggestions: RecipeSuggestion[]
  /** Adds it to the cookbook; resolves to whether that worked. */
  onAdd: (suggestion: RecipeSuggestion) => Promise<boolean>
}

export function RecipeSuggestionCard({ suggestions, onAdd }: RecipeSuggestionCardProps) {
  // Each idea's add, by its place in the list: under way, done, or failed
  const [added, setAdded] = useState<Record<number, 'adding' | 'added' | 'failed'>>({})
  if (suggestions.length === 0) return null

  async function add(suggestion: RecipeSuggestion, index: number) {
    setAdded(current => ({ ...current, [index]: 'adding' }))
    const ok = await onAdd(suggestion).catch(() => false)
    setAdded(current => ({ ...current, [index]: ok ? 'added' : 'failed' }))
  }

  return (
    <div className="bg-secondary/50 border border-primary/20 rounded-[--radius-card] px-4 py-3">
      <p className="text-sm font-semibold text-text font-sans mb-1">
        Meal ideas for this week
      </p>
      <p className="text-xs text-text/60 font-sans mb-3">
        Your cookbook didn&apos;t have a good fit for every slot, so the planner suggested these. Like one? Add it to your recipes and it can go in the plan.
      </p>
      <div className="flex flex-col gap-2">
        {suggestions.map((suggestion, i) => (
          <div key={`${suggestion.name}-${i}`} className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm text-text font-sans truncate">{suggestion.name}</p>
              <p className="text-xs text-text/50 font-sans">{suggestion.prepMinutes} min · {suggestion.description}</p>
            </div>
            {added[i] === 'added' ? (
              <span className="shrink-0 text-xs text-primary font-sans px-2 py-1" data-testid="suggestion-added">✓ Added</span>
            ) : (
              <button
                type="button"
                onClick={() => add(suggestion, i)}
                disabled={added[i] === 'adding'}
                className="shrink-0 text-xs text-primary bg-primary/10 rounded-[--radius-btn] px-2 py-1 hover:bg-primary/20 transition-colors font-sans disabled:opacity-60"
              >
                {added[i] === 'adding' ? 'Adding…' : added[i] === 'failed' ? 'Try again' : 'Add to my recipes'}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
