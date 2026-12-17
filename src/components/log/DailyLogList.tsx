import { useState } from 'react'
import { LogEntryItem } from './LogEntryItem'
import type { FoodLog } from '../../types/database'
import type { SlotWithMeal } from '../../hooks/useMealPlan'
import type { SlotSide } from '../../hooks/useSlotSides'

interface DailyLogListProps {
  logs: FoodLog[]
  unloggedSlots: SlotWithMeal[]
  onLogMeal: (slot: SlotWithMeal) => void
  onEditLog: (log: FoodLog) => void
  onDeleteLog: (id: string) => void
  /**
   * The portion the plan gives the member whose journal this is, for a
   * planned meal: its wording ("Alex's portion: ½ serving"), or nothing when
   * the plan does not say.
   */
  plannedPortion?: (slot: SlotWithMeal) => string | null
  /** Puts a planned meal away for the day: from this journal, or from everyone's when nobody had it. */
  onSkip?: (slot: SlotWithMeal, forEveryone: boolean) => void
  /** Planned meals put away for the day, and the way to bring one back. */
  skippedSlots?: SlotWithMeal[]
  onRestore?: (slot: SlotWithMeal) => void
  /** Puts a planned meal away for this journal and logs something else in its place (leftovers from earlier in the week). */
  onHadSomethingElse?: (slot: SlotWithMeal) => void
  /** Logs a planned meal for everyone down to have it, each at their own portion; and how many people that is. */
  onLogForEveryone?: (slot: SlotWithMeal) => Promise<void>
  everyoneCount?: (slot: SlotWithMeal) => number
  /** What was added to the day's meals (fries) and not logged yet: each logged with one tap, at the planned amount. */
  unloggedSides?: SlotSide[]
  onLogSide?: (side: SlotSide) => void
  /** The side's portion line, worded as a planned meal's ("Alex's portion: 1 serving · 140 kcal"). */
  sidePortion?: (side: SlotSide) => string | null
}

/** "1 serving · 140 kcal": a side's amount when no portion line is given */
function sideServings(side: SlotSide): string {
  const each = Number(side.servings_each)
  const rounded = side.inventory_item_id && each > 0 ? Math.round(each * 100) / 100 : 1
  return `${rounded} serving${rounded === 1 ? '' : 's'} · ${Math.round(Number(side.calories) || 0)} kcal`
}

/**
 * Renders logged food entries sorted by created_at plus unlogged plan slot cards.
 * Logged entries first (chronological), then unlogged plan slots grouped at the bottom.
 */
export function DailyLogList({
  logs,
  unloggedSlots,
  onLogMeal,
  onEditLog,
  onDeleteLog,
  plannedPortion,
  onSkip,
  skippedSlots = [],
  onRestore,
  onHadSomethingElse,
  onLogForEveryone,
  everyoneCount,
  unloggedSides = [],
  onLogSide,
  sidePortion,
}: DailyLogListProps) {
  // The planned meal being put away: asked whether it is for this journal or for everyone
  const [skipping, setSkipping] = useState<string | null>(null)
  const sortedLogs = [...logs].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  )

  // The planned meal being logged for everyone, and one that could not be
  const [loggingEveryone, setLoggingEveryone] = useState<string | null>(null)
  const [everyoneFailed, setEveryoneFailed] = useState<string | null>(null)
  async function logForEveryone(slot: SlotWithMeal) {
    if (!onLogForEveryone) return
    setLoggingEveryone(slot.id)
    setEveryoneFailed(null)
    try {
      await onLogForEveryone(slot)
    } catch {
      setEveryoneFailed(slot.id)
    } finally {
      setLoggingEveryone(null)
    }
  }

  // A side tapped goes at once, so a second tap before the log reloads does not log it twice
  const [tappedSides, setTappedSides] = useState<string[]>([])
  const sidesShown = onLogSide ? unloggedSides.filter(side => !tappedSides.includes(side.id)) : []
  const hasContent = sortedLogs.length > 0 || unloggedSlots.length > 0 || skippedSlots.length > 0 || sidesShown.length > 0

  if (!hasContent) {
    return (
      <div className="text-center py-10 text-text/40 text-sm">
        Nothing logged yet. Tap “+ Log food or drink” above to get started.
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      {/* Logged entries */}
      {sortedLogs.map(log => (
        <LogEntryItem
          key={log.id}
          log={log}
          onEdit={onEditLog}
          onDelete={onDeleteLog}
        />
      ))}

      {/* Unlogged plan slots */}
      {(unloggedSlots.length > 0 || sidesShown.length > 0) && (
        <>
          {sortedLogs.length > 0 && (
            <p className="text-xs text-text/40 font-medium uppercase tracking-wide mt-2 mb-1">Planned (not logged)</p>
          )}
          {unloggedSlots.map(slot => (
            <div key={slot.id} className="bg-surface rounded-[--radius-card] border border-dashed border-secondary/60 hover:border-primary/50 transition-colors">
              <div className="flex items-stretch">
                <button
                  onClick={() => onLogMeal(slot)}
                  className="flex-1 min-w-0 text-left p-3"
                  aria-label={`Log planned meal: ${slot.meals?.name ?? 'Unknown'} for ${slot.slot_name}`}
                >
                  <div className="flex items-center justify-between">
                    <div className="min-w-0">
                      <span className="text-xs text-text/50">{slot.slot_name}</span>
                      <p className="text-sm text-text/70 font-medium mt-0.5">
                        {slot.meals?.name ?? 'Meal removed'}
                      </p>
                      {plannedPortion?.(slot) && (
                        <p className="text-xs text-text/50 mt-0.5" data-testid="planned-portion">{plannedPortion(slot)}</p>
                      )}
                    </div>
                    <span className="shrink-0 ml-3 w-5 h-5 border border-primary/40 text-primary flex items-center justify-center" aria-hidden="true"><svg width="9" height="9" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M7 1.5v11M1.5 7h11" /></svg></span>
                  </div>
                </button>
                {onSkip && (
                  <button
                    type="button"
                    onClick={() => setSkipping(skipping === slot.id ? null : slot.id)}
                    className="shrink-0 px-3 text-text/40 hover:text-text border-l border-dashed border-secondary/60"
                    aria-label={`Not eaten: put ${slot.meals?.name ?? 'this meal'} away`}
                  >
                    <svg width="10" height="10" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" /></svg>
                  </button>
                )}
              </div>
              {onLogForEveryone && (everyoneCount?.(slot) ?? 0) > 1 && (
                <div className="flex items-center gap-2 flex-wrap px-3 pb-3 text-xs" data-testid="log-for-everyone">
                  <button type="button" className="btn btn-sm" disabled={loggingEveryone !== null} onClick={() => logForEveryone(slot)}>
                    {loggingEveryone === slot.id ? 'Logging…' : `Log for everyone (${everyoneCount!(slot)})`}
                  </button>
                  <span className="text-text/50">each at their own portion</span>
                  {everyoneFailed === slot.id && <span role="alert" className="text-primary">That could not be logged. Try again.</span>}
                </div>
              )}
              {onSkip && skipping === slot.id && (
                <div className="flex items-center gap-2 flex-wrap px-3 pb-3 text-xs" data-testid="skip-choice">
                  <span className="text-text/60">Not eaten?</span>
                  <button type="button" className="btn btn-sm" onClick={() => { setSkipping(null); onSkip(slot, false) }}>Just this log</button>
                  <button type="button" className="btn btn-sm" onClick={() => { setSkipping(null); onSkip(slot, true) }}>Nobody had it</button>
                  {onHadSomethingElse && (
                    <button type="button" className="btn btn-sm" onClick={() => { setSkipping(null); onHadSomethingElse(slot) }} data-testid="had-something-else">Had something else</button>
                  )}
                  <button type="button" className="underline text-text/50" onClick={() => setSkipping(null)}>Cancel</button>
                </div>
              )}
            </div>
          ))}
          {sidesShown.map(side => (
            <div key={side.id} className="bg-surface rounded-[--radius-card] border border-dashed border-secondary/60 hover:border-primary/50 transition-colors flex items-stretch" data-testid="planned-side">
              <button
                type="button"
                onClick={() => { setTappedSides(current => [...current, side.id]); onLogSide?.(side) }}
                className="flex-1 min-w-0 text-left p-3"
                aria-label={`Log side: ${side.description} for ${side.slot_name}`}
              >
                <div className="flex items-center justify-between">
                  <div className="min-w-0">
                    <span className="text-xs text-text/50">{side.slot_name}</span>
                    <p className="text-sm text-text/70 font-medium mt-0.5">{side.description}</p>
                    <p className="text-xs text-text/50 mt-0.5">{sidePortion?.(side) ?? sideServings(side)}</p>
                  </div>
                  <span className="shrink-0 ml-3 w-5 h-5 border border-primary/40 text-primary flex items-center justify-center" aria-hidden="true"><svg width="9" height="9" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M7 1.5v11M1.5 7h11" /></svg></span>
                </div>
              </button>
              {/* The width of a planned meal's ✕, so the + lines up with theirs */}
              {onSkip && <span className="shrink-0 px-3 flex items-center invisible" aria-hidden="true"><svg width="10" height="10" viewBox="0 0 14 14" /></span>}
            </div>
          ))}
        </>
      )}

      {/* Put away for the day: still on the plan, and brought back with a tap */}
      {skippedSlots.length > 0 && (
        <div className="text-xs text-text/50 mt-1" data-testid="skipped-slots">
          <span className="uppercase tracking-wide font-medium text-text/40">Not eaten</span>
          {skippedSlots.map(slot => (
            <span key={slot.id} className="block mt-1">
              <span className="line-through">{slot.slot_name}: {slot.meals?.name ?? 'Meal'}</span>
              {onRestore && <button type="button" className="underline ml-2" onClick={() => onRestore(slot)}>Bring back</button>}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
