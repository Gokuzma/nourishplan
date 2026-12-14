import { useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../hooks/useAuth'
import { useHousehold } from '../../hooks/useHousehold'
import { postSystemNote } from '../../utils/systemNote'
import { useDoneMarks } from '../../hooks/useDoneMarks'
import { Link } from 'react-router-dom'
import { useRecipes } from '../../hooks/useRecipes'
import { planWeekday, prepNotices } from '../../utils/prepAhead'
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
  /** The address of cook mode for a meal made this many times over: prepping is cooking it. */
  cookLink?: (slot: SlotWithMeal, scale: number) => string
  /** Whether a planned meal's recipe is recorded as cooked for it on the day shown. */
  isMadeFor?: (slotId: string, recipeId: string) => boolean
  /** Whether a planned meal was already made on an earlier day (both mornings' oats made in one go): nothing left to prep. */
  madeEarlier?: (slotId: string) => boolean
  /** The cooked mark of a prep: the button to mark it made without cook mode, then when it was cooked and the way to undo that. With a scale, for several days made at once. */
  renderMade?: (slot: SlotWithMeal, scale?: number, startConfirming?: boolean, slotIds?: string[]) => ReactNode
}

const DONE_KEY = 'prep-done'

const timesText = (scale: number) => (Math.abs(scale - 1) >= 0.05 ? ` ×${Math.round(scale * 10) / 10}` : '')

/**
 * "Prep tonight" on the Today page: tomorrow's meals whose recipe is prepped
 * the night before (overnight oats), and the day after's, which can be done
 * in the same go. A recipe is marked on its own page ("Prep the night before").
 */
export function PrepAhead({ slots, weekStart, dayIndex, isToday, scaleBySlotId, renderMeal, cookLink, isMadeFor, madeEarlier, renderMade }: PrepAheadProps) {
  const { data: recipes = [] } = useRecipes()
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const queryClient = useQueryClient()
  // For a recipe prepped for several days: which of its two buttons is asking "for one day or all?"
  const [asking, setAsking] = useState<Record<string, 'make' | 'mark' | undefined>>({})
  // The amount chosen to mark as cooked, once chosen
  const [marking, setMarking] = useState<Record<string, 'one' | 'all' | undefined>>({})
  const shared = useDoneMarks('prep:')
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
    return prepNotices(slots, marked, dayIndex, weekStart, scaleBySlotId, startOnly)
      .filter(notice => !done.includes(`${weekStart}:${notice.slotId}`))
      // Ticked off on anyone's device: done for the household
      .filter(notice => !shared.keys.includes(`prep:${weekStart}:${notice.slotId}`))
      // Made on an earlier day, with another day's batch: it is not asked for again (L-097)
      .filter(notice => !madeEarlier?.(notice.slotId))
  }, [recipes, slots, dayIndex, weekStart, scaleBySlotId, done, shared.keys, madeEarlier])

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
    // Said on the board once, by the first to tick it
    shared.markDone(`prep:${weekStart}:${slotId}`).then(first => {
      if (!first) return
      postSystemNote(membership?.household_id, session?.user.id, `completed prep: ${meal}, for ${when}`)
        .then(() => queryClient.invalidateQueries({ queryKey: ['household-notes', membership?.household_id] }))
    })
  }

  if (notices.length === 0) return null
  // Made already tonight: kept here, set apart at the foot of the section
  const isMade = (notice: (typeof notices)[number]) => notice.kind === 'make' && !!isMadeFor?.(notice.slotId, notice.recipeId)
  const made = notices.filter(isMade)
  const toDo = notices.filter(notice => !isMade(notice))
  const tonight = toDo.filter(notice => notice.tonight)
  const alsoNow = toDo.filter(notice => !notice.tonight)
  // The same recipe on more than one of these days: it can be prepped once, for all of them
  const together = [...new Set(toDo.map(notice => notice.recipeId))]
    .map(recipeId => toDo.filter(notice => notice.recipeId === recipeId && notice.kind === 'make'))
    .filter(group => group.length > 1)
  const madeTogether = new Set(together.flat().map(notice => notice.slotId))
  const row = (notice: (typeof notices)[number]) => {
    const slot = slots.find(candidate => candidate.id === notice.slotId)
    return (
      <div key={notice.slotId} style={{ padding: '4px 0', fontSize: 14 }}>
        {slot ? renderMeal(slot) : notice.meal}
        <span style={{ color: 'var(--ink-dim)' }}>{timesText(notice.scale)}</span>
        <span className="block" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
          {notice.chosenDay === 'today' ? `made today, for ${notice.when}`
            : notice.chosenDay === 'late' ? `planned for ${notice.makeOn} and not made yet, for ${notice.when}`
            : notice.tonight
              ? (notice.kind === 'make' ? `made tonight, for ${notice.when}` : `start it tonight (marinate, soak); it is cooked for ${notice.when}`)
              // Two days out: its night is tomorrow's; tonight is only if it suits
              : notice.kind === 'make' ? `made ${planWeekday(weekStart, notice.dayIndex - 1)} night (or tonight, if easier), for ${notice.when}`
              : `start it ${planWeekday(weekStart, notice.dayIndex - 1)} night (marinate, soak); it is cooked for ${notice.when}`}
        </span>
        {notice.kind === 'start' && (
          <button type="button" className="btn btn-sm mt-1" onClick={() => markDone(notice.slotId, notice.meal, notice.when)} aria-label={`${notice.meal} is started`}>Done</button>
        )}
        {/* Made the evening before: making it is the cook. Only started: a reminder, the cook stays with its day.
            The same recipe on several days has its buttons once, below, for all of them */}
        {notice.kind === 'make' && slot && cookLink && slot.meal_id && !madeTogether.has(notice.slotId) && (
          <Link to={cookLink(slot, notice.scale)} className="btn btn-sm no-underline mt-1" style={{ display: 'inline-flex' }} aria-label={`Make ${notice.meal} for ${notice.when}`}>Make it →</Link>
        )}
        {/* Made without cook mode: marked here. One made for several days is marked once, below, for all of them */}
        {notice.kind === 'make' && slot && !madeTogether.has(notice.slotId) && renderMade?.(slot, undefined, false, [slot.id])}
      </div>
    )
  }

  return (
    <div data-testid="prep-ahead">
      <SectionHead label={isToday ? 'Prep tonight' : 'Prep the night before'} aux={`${toDo.length}`} />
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
        {together.map(group => {
          // One recipe on several days: Make it and Mark as cooked, each asking first whether it is for one day or all
          const first = slots.find(slot => slot.id === group[0].slotId)
          if (!first) return null
          const id = group[0].recipeId
          const one = group[0].scale
          const all = group.reduce((sum, notice) => sum + notice.scale, 0)
          const times = (scale: number) => `×${Math.round(scale * 10) / 10}`
          const allLabel = group.length === 2 ? 'both' : `all ${group.length}`
          const ask = (what: 'make' | 'mark') => setAsking(current => ({ ...current, [id]: current[id] === what ? undefined : what }))
          const canMake = !!cookLink && !!first.meal_id
          return (
            <div key={id} className="mt-2" data-testid="prep-together">
              {marking[id] != null ? (
                // The amount is chosen: the usual question before the ingredients leave the inventory
                renderMade?.(first, marking[id] === 'one' ? one : all, true, marking[id] === 'one' ? [first.id] : group.map(notice => notice.slotId))
              ) : (
                <>
                  <div className="flex gap-2 flex-wrap">
                    {canMake && <button type="button" className="btn btn-sm" aria-expanded={asking[id] === 'make'} onClick={() => ask('make')}>Make it →</button>}
                    {renderMade && <button type="button" className="btn btn-sm" aria-expanded={asking[id] === 'mark'} onClick={() => ask('mark')}>Mark as cooked</button>}
                  </div>
                  {asking[id] === 'make' && canMake && (
                    <div className="flex gap-2 flex-wrap items-center mt-2" data-testid="prep-make-choice">
                      <Link to={cookLink!(first, one)} className="btn btn-sm btn-primary no-underline">Make {times(one)}: just {group[0].when}</Link>
                      <Link to={`${cookLink!(first, all)}&also=${group.slice(1).map(notice => notice.slotId).join(',')}`} className="btn btn-sm btn-primary no-underline">Make {times(all)}: {allLabel}</Link>
                    </div>
                  )}
                  {asking[id] === 'mark' && (
                    <div className="flex gap-2 flex-wrap items-center mt-2" data-testid="prep-mark-choice">
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => setMarking(current => ({ ...current, [id]: 'one' }))}>Made {times(one)}: just {group[0].when}</button>
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => setMarking(current => ({ ...current, [id]: 'all' }))}>Made {times(all)}: {allLabel}</button>
                    </div>
                  )}
                </>
              )}
            </div>
          )
        })}
        {made.length > 0 && (
          <div data-testid="prep-cooked-already" style={{ marginTop: toDo.length > 0 ? 10 : 0, paddingTop: toDo.length > 0 ? 8 : 0, borderTop: toDo.length > 0 ? '1px dashed var(--rule-soft)' : undefined }}>
            <div className="eyebrow" style={{ marginBottom: 4 }}>Cooked already</div>
            {made.map(notice => {
              const slot = slots.find(candidate => candidate.id === notice.slotId)
              return (
                <div key={notice.slotId} style={{ padding: '4px 0' }}>
                  <span style={{ fontSize: 14, color: 'var(--ink-dim)' }}>
                    <span aria-hidden="true" style={{ color: 'var(--sage, var(--ink-dim))', marginRight: 6 }}>✓</span>
                    <span style={{ textDecoration: 'line-through' }}>{slot ? renderMeal(slot) : notice.meal}</span>
                    <span style={{ fontSize: 12, marginLeft: 6 }}>for {notice.when}</span>
                  </span>
                  {slot && renderMade?.(slot, undefined, false, [slot.id])}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
