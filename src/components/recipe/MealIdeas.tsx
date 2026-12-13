import { useState } from 'react'
import { useRecipeIdeas, useAddRecipeIdea, useDismissRecipeIdea, type RecipeIdea } from '../../hooks/useRecipeIdeas'
import { guessIdeaMeal, IDEA_MEALS } from '../../utils/ideaMatch'

// Ideas shown under each meal until "Show all"
const SHOWN_AT_FIRST = 3

interface MealIdeasProps {
  /** Opens Discover on "What we have", for recipes made from the food in the house. */
  onFromWhatWeHave: () => void
}

/**
 * Recipes the planner suggested for meals the cookbook could not fill, kept
 * until they are added or dismissed, so starting a week over does not lose them.
 */
export function MealIdeas({ onFromWhatWeHave }: MealIdeasProps) {
  const { data: ideas = [] } = useRecipeIdeas()
  const addIdea = useAddRecipeIdea()
  const dismissIdea = useDismissRecipeIdea()
  const [showAll, setShowAll] = useState(false)
  // Each idea's add while this page is open: under way, done or failed
  const [added, setAdded] = useState<Record<string, 'adding' | 'added' | 'failed'>>({})

  const shown = ideas
  if (shown.length === 0) {
    return (
      <div className="flex items-center justify-between gap-3 py-3">
        <p className="text-sm" style={{ color: 'var(--ink-dim)' }}>No meal ideas waiting. Want recipes made from what is in the house?</p>
        <button type="button" className="btn btn-sm" onClick={onFromWhatWeHave} data-testid="ideas-from-house">From what we have</button>
      </div>
    )
  }

  async function add(idea: RecipeIdea) {
    setAdded(current => ({ ...current, [idea.id]: 'adding' }))
    try {
      await addIdea.mutateAsync(idea)
      setAdded(current => ({ ...current, [idea.id]: 'added' }))
    } catch {
      setAdded(current => ({ ...current, [idea.id]: 'failed' }))
    }
  }

  // Sorted into the meals they are for (from the name when the planner gave none)
  const mealOf = (idea: RecipeIdea) => (IDEA_MEALS.includes(idea.meal_type ?? '') ? idea.meal_type! : guessIdeaMeal(idea.name))
  const groups = IDEA_MEALS.map(meal => ({
    meal,
    ideas: shown.filter(idea => mealOf(idea) === meal),
  })).filter(group => group.ideas.length > 0)
  const hiddenCount = groups.reduce((sum, group) => sum + Math.max(0, group.ideas.length - SHOWN_AT_FIRST), 0)
  return (
    <section className="py-3" data-testid="meal-ideas">
      <div className="flex items-center justify-between gap-3 mb-1">
        <span className="mono" style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>Meal ideas · {shown.length}</span>
        <button type="button" className="btn btn-sm" onClick={onFromWhatWeHave} data-testid="ideas-from-house">From what we have</button>
      </div>
      <p className="text-xs mb-2" style={{ color: 'var(--ink-soft)' }}>
        Suggested by your plans when the cookbook had no good fit. Add one and the planner can use it.
      </p>
      {groups.map(group => (
      <div key={group.meal} className="mt-2" data-testid={`ideas-${group.meal.toLowerCase()}`}>
      <p className="mono" style={{ fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>{group.meal} · {group.ideas.length}</p>
      <div className="flex flex-col">
        {(showAll ? group.ideas : group.ideas.slice(0, SHOWN_AT_FIRST)).map(idea => (
          <div key={idea.id} className="flex items-start justify-between gap-3 py-2" style={{ borderTop: '1px solid var(--rule-softer)' }}>
            <div className="flex-1 min-w-0">
              <p className="text-sm" style={{ color: 'var(--ink)' }}>{idea.name}</p>
              <p className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                {[idea.prep_minutes != null ? `${idea.prep_minutes} min` : null, idea.description].filter(Boolean).join(' · ')}
              </p>
            </div>
            {added[idea.id] === 'added' ? (
              <span className="shrink-0 text-xs px-2 py-1" style={{ color: 'var(--sage, var(--ink))' }} data-testid="idea-added">✓ Added</span>
            ) : (
              <div className="shrink-0 flex items-center gap-2">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => add(idea)}
                  disabled={added[idea.id] === 'adding'}
                  data-testid="idea-add"
                >
                  {added[idea.id] === 'adding' ? 'Adding…' : added[idea.id] === 'failed' ? 'Try again' : 'Add to my recipes'}
                </button>
                <button
                  type="button"
                  onClick={() => dismissIdea.mutate(idea.id)}
                  disabled={added[idea.id] === 'adding'}
                  aria-label={`Dismiss ${idea.name}`}
                  title="Not for us"
                  style={{ background: 'transparent', border: 0, padding: 2, color: 'var(--ink-soft)', cursor: 'pointer' }}
                  data-testid="idea-dismiss"
                >
                  ✕
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      </div>
      ))}
      {hiddenCount > 0 && (
        <button type="button" className="mono mt-1" onClick={() => setShowAll(all => !all)} style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer', fontSize: 11, color: 'var(--ink-soft)', textDecoration: 'underline' }}>
          {showAll ? 'Show fewer' : `Show all ${shown.length}`}
        </button>
      )}
    </section>
  )
}
