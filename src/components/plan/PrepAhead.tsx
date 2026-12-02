import { useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../hooks/useAuth'
import { useHousehold } from '../../hooks/useHousehold'
import { postSystemNote } from '../../utils/systemNote'
import { Link } from 'react-router-dom'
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
  /** The address of cook mode for a meal made this many times over: prepping is cooking it. */
  cookLink?: (slot: SlotWithMeal, scale: number) => string
  /** Recipes recorded as cooked on the day shown: one made ahead tonight says so. */
  madeRecipeIds?: Set<string>
}

const DONE_KEY = 'prep-done'

const timesText = (scale: number) => (Math.abs(scale - 1) >= 0.05 ? ` ×${Math.round(scale * 10) / 10}` : '')

/**
 * "Prep tonight" on the Today page: tomorrow's meals whose recipe is prepped
 * the night before (overnight oats), and the day after's, which can be done
 * in the same go. A recipe is marked on its own page ("Prep the night before").
 */
export function PrepAhead({ slots, weekStart, dayIndex, isToday, scaleBySlotId, renderMeal, onPrepTogether, cookLink, madeRecipeIds }: PrepAheadProps) {
  const { data: recipes = [] } = useRecipes()
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const queryClient = useQueryClient()
  const [done, setDone] = useState<string[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]')
      return Array.isArray(stored) ? stored : []
    } catch {
      return []
    }
  })
  const notices = useMemo(() => {
    const marked = new Set(recipes.filter(recipe => recipe.prep_ahead).map(recipe => recipe.id))
    const startOnly = new Set(recipes.filter(recipe => recipe.prep_ahead && recipe.prep_ahead_kind === 'start').map(recipe => recipe.id))
    return prepNotices(slots, marked, dayIndex, weekStart, scaleBySlotId, startOnly).filter(notice => !done.includes(`${weekStart}:${notice.slotId}`))
  }, [recipes, slots, dayIndex, weekStart, scaleBySlotId, done])

  // Something started tonight (a marinade, a soak) is ticked off: it goes from this device's list,
  // and the household's board says who did it
  function markDone(slotId: string, meal: string, when: string) {
    const next = [...done, `${weekStart}:${slotId}`].slice(-60)
    setDone(next)
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify(next))
    } catch {
      // Not saved (private window): it stays hidden until the page is reloaded
    }
    postSystemNote(membership?.household_id, session?.user.id, `completed prep: ${meal}, for ${when}`)
      .then(() => queryClient.invalidateQueries({ queryKey: ['household-notes', membership?.household_id] }))
  }

  if (notices.length === 0) return null
  const tonight = notices.filter(notice => notice.tonight)
  const alsoNow = notices.filter(notice => !notice.tonight)
  const row = (notice: (typeof notices)[number]) => {
    const slot = slots.find(candidate => candidate.id === notice.slotId)
    return (
      <div key={notice.slotId} style={{ padding: '4px 0', fontSize: 14 }}>
        {slot ? renderMeal(slot) : notice.meal}
        <span style={{ color: 'var(--ink-dim)' }}>{timesText(notice.scale)}</span>
        <span className="block" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
          {notice.kind === 'make' ? `made tonight, for ${notice.when}` : `start it tonight (marinate, soak); it is cooked for ${notice.when}`}
        </span>
        {notice.kind === 'start' && (
          <button type="button" className="btn btn-sm mt-1" onClick={() => markDone(notice.slotId, notice.meal, notice.when)} aria-label={`${notice.meal} is started`}>Done</button>
        )}
        {/* Made the evening before: making it is the cook. Only started: a reminder, the cook stays with its day */}
        {notice.kind === 'make' && madeRecipeIds?.has(notice.recipeId) && (
          <span className="block" data-testid="prep-made" style={{ fontSize: 12, color: 'var(--color-primary)' }}>Made today ✓</span>
        )}
        {notice.kind === 'make' && !madeRecipeIds?.has(notice.recipeId) && slot && cookLink && slot.meal_id && (
          <Link to={cookLink(slot, notice.scale)} className="btn btn-sm no-underline mt-1" style={{ display: 'inline-flex' }} aria-label={`Make ${notice.meal} for ${notice.when}`}>Make it →</Link>
        )}
      </div>
    )
  }

  // The same recipe on more than one of these days: it can be prepped once, for all of them
  const together = [...new Set(notices.map(notice => notice.recipeId))]
    .map(recipeId => notices.filter(notice => notice.recipeId === recipeId && notice.kind === 'make'))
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
          <div key={group[0].recipeId} className="flex gap-2 flex-wrap mt-2">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onPrepTogether(group.flatMap(notice => slots.filter(slot => slot.id === notice.slotId)))}
          >
            Prep {group[0].meal} for {group.length === 2 ? 'both' : `all ${group.length}`}: amounts ×{Math.round(group.reduce((sum, notice) => sum + notice.scale, 0) * 10) / 10}
          </button>
          {cookLink && (() => {
            const first = slots.find(slot => slot.id === group[0].slotId)
            return first?.meal_id
              ? <Link to={cookLink(first, group.reduce((sum, notice) => sum + notice.scale, 0))} className="btn btn-sm no-underline" aria-label={`Make ${group[0].meal} for all of them, step by step`}>Make them together →</Link>
              : null
          })()}
          </div>
        ))}
      </div>
    </div>
  )
}
