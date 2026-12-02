import { useMemo, type ReactNode } from 'react'
import { useRecipes } from '../../hooks/useRecipes'
import { prepNotices } from '../../utils/prepAhead'
import { SectionHead, Rule } from '../editorial'
import type { SlotWithMeal } from '../../hooks/useMealPlan'

interface PrepAheadProps {
  slots: SlotWithMeal[]
  weekStart: string
  /** The day shown on the page, counted from the plan's first day. */
  dayIndex: number
  isToday: boolean
  scaleBySlotId?: Map<string, number>
  /** Draws a meal's name so it opens its recipe card. */
  renderMeal: (slot: SlotWithMeal) => ReactNode
  /** Opens one recipe card for several meals of the same recipe prepped in one go: amounts and portions for all of them. */
  onPrepTogether?: (slots: SlotWithMeal[]) => void
}

const timesText = (scale: number) => (Math.abs(scale - 1) >= 0.05 ? ` ×${Math.round(scale * 10) / 10}` : '')

/**
 * "Prep tonight" on the Today page: tomorrow's meals whose recipe is prepped
 * the night before (overnight oats), and the day after's, which can be done
 * in the same go. A recipe is marked on its own page ("Prep the night before").
 */
export function PrepAhead({ slots, weekStart, dayIndex, isToday, scaleBySlotId, renderMeal, onPrepTogether }: PrepAheadProps) {
  const { data: recipes = [] } = useRecipes()
  const notices = useMemo(() => {
    const marked = new Set(recipes.filter(recipe => recipe.prep_ahead).map(recipe => recipe.id))
    return prepNotices(slots, marked, dayIndex, weekStart, scaleBySlotId)
  }, [recipes, slots, dayIndex, weekStart, scaleBySlotId])

  if (notices.length === 0) return null
  const tonight = notices.filter(notice => notice.tonight)
  const alsoNow = notices.filter(notice => !notice.tonight)
  const row = (notice: (typeof notices)[number]) => {
    const slot = slots.find(candidate => candidate.id === notice.slotId)
    return (
      <div key={notice.slotId} style={{ padding: '4px 0', fontSize: 14 }}>
        {slot ? renderMeal(slot) : notice.meal}
        <span style={{ color: 'var(--ink-dim)' }}>{timesText(notice.scale)}</span>
        <span className="block" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>for {notice.when}</span>
      </div>
    )
  }

  // The same recipe on more than one of these days: it can be prepped once, for all of them
  const together = [...new Set(notices.map(notice => notice.recipeId))]
    .map(recipeId => notices.filter(notice => notice.recipeId === recipeId))
    .filter(group => group.length > 1)

  return (
    <div data-testid="prep-ahead">
      <SectionHead label={isToday ? 'Prep tonight' : 'Prep the night before'} aux={`${notices.length}`} />
      <Rule />
      <div className="py-2">
        {tonight.map(row)}
        {alsoNow.length > 0 && (
          <>
            <div className="eyebrow" style={{ marginTop: tonight.length > 0 ? 8 : 0, marginBottom: 2 }}>
              {tonight.length > 0 ? 'Can be prepped in the same go' : 'Can be prepped ahead now'}
            </div>
            {alsoNow.map(row)}
          </>
        )}
        {onPrepTogether && together.map(group => (
          <button
            key={group[0].recipeId}
            type="button"
            className="btn btn-sm mt-2"
            onClick={() => onPrepTogether(group.flatMap(notice => slots.filter(slot => slot.id === notice.slotId)))}
          >
            Prep {group[0].meal} for {group.length === 2 ? 'both' : `all ${group.length}`}: amounts ×{Math.round(group.reduce((sum, notice) => sum + notice.scale, 0) * 10) / 10}
          </button>
        ))}
      </div>
    </div>
  )
}
