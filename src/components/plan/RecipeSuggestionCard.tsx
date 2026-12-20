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

const COLLAPSED_KEY = 'plan-meal-ideas-collapsed'

export function RecipeSuggestionCard({ suggestions, onAdd }: RecipeSuggestionCardProps) {
  // Folded out of the way until there is time for it: remembered on this device
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === '1'
    } catch {
      return false
    }
  })
  function toggle() {
    const next = !collapsed
    setCollapsed(next)
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0')
    } catch {
      // Private browsing: it still folds, for this visit
    }
  }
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
      <button
        type="button"
        className="w-full flex items-center justify-between gap-2 cursor-pointer text-left"
        onClick={toggle}
        aria-expanded={!collapsed}
      >
        <span className="text-sm font-semibold text-text font-sans">
          Meal ideas for this week{collapsed ? ` · ${suggestions.length}` : ''}
        </span>
        <svg width="14" height="14" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" className={`shrink-0 transition-transform text-text/50 ${collapsed ? '' : 'rotate-180'}`}>
          <path d="M2 4l4 4 4-4" />
        </svg>
      </button>
      {!collapsed && (
      <>
      <p className="text-xs text-text/60 font-sans mt-1 mb-3">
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
      </>
      )}
    </div>
  )
}
