import { useState } from 'react'
import { IssueRow } from './IssueRow'
import { SwapSuggestions } from './SwapSuggestions'
import type { SlotViolation } from '../../hooks/usePlanViolations'
import type { MonotonyWarning } from '../../utils/monotonyDetection'
import type { MissingIngredient } from '../../utils/missingIngredients'
import { SuggestInput } from '../SuggestInput'

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const timesText = (count: number) => (count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`)

interface IssuesPanelProps {
  violations: SlotViolation[]
  monotonyWarnings: MonotonyWarning[]
  hasAllergyViolation: boolean
  /** The week's plan: with it, a repeated meal can be swapped from its notice. */
  planId?: string
  weekStart?: string
  /** Foods taken off the grocery list that planned meals still need and the house does not have. */
  missing?: MissingIngredient[]
  onHaveIt?: (missing: MissingIngredient) => void
  onPutBack?: (missing: MissingIngredient) => void
  onDismissMissing?: (missing: MissingIngredient) => void
  /** The meals will be made without it, or with something else: saved as this week's change. */
  onLeaveOut?: (missing: MissingIngredient) => void
  onUseInstead?: (missing: MissingIngredient, withName: string) => void
  /** What is in the house, offered when picking what to use instead. */
  stockNames?: string[]
  missingBusy?: boolean
  /** False while the week has no meals on it: there is nothing to judge yet. */
  hasMeals?: boolean
}

export function IssuesPanel({ violations, monotonyWarnings, hasAllergyViolation, planId, weekStart, missing = [], onHaveIt, onPutBack, onDismissMissing, onLeaveOut, onUseInstead, stockNames = [], missingBusy, hasMeals = true }: IssuesPanelProps) {
  // The removed item for which "use something else" is open, and what is typed
  const [insteadFor, setInsteadFor] = useState<string | null>(null)
  const [insteadText, setInsteadText] = useState('')
  const totalCount = violations.length + monotonyWarnings.length + missing.length
  const [expanded, setExpanded] = useState(hasAllergyViolation)
  // Something needed and not in the house is worth showing without a tap; it
  // arrives after the first render, once the grocery list has loaded.
  const [missingCount, setMissingCount] = useState(0)
  if (missing.length !== missingCount) {
    setMissingCount(missing.length)
    if (missing.length > 0) setExpanded(true)
  }
  // The repeated meal whose replacements are showing
  const [swapMealId, setSwapMealId] = useState<string | null>(null)

  if (totalCount === 0) {
    // An empty week has no issues and no plan to praise either
    if (!hasMeals) return null
    return (
      <p className="serif-italic text-base py-3 px-4" style={{ color: 'var(--ink-dim)' }}>
        No issues this week. Your plan looks great.
      </p>
    )
  }

  return (
    <div className={expanded ? 'bg-secondary border border-accent/30 rounded-[--radius-card] p-2' : ''}>
      <button
        className="w-full py-3 px-4 bg-secondary rounded-[--radius-card] cursor-pointer flex items-center justify-between"
        onClick={() => setExpanded(e => !e)}
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-2">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-amber-500 shrink-0">
            <path d="M8 2L1 14h14L8 2z" />
            <path d="M8 6v4" strokeLinecap="round" />
            <circle cx="8" cy="12" r="0.5" fill="currentColor" stroke="none" />
          </svg>
          <span className="text-sm text-text">
            {totalCount} issue{totalCount !== 1 ? 's' : ''} this week
          </span>
        </div>
        <svg
          width="14"
          height="14"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          className={`transition-transform text-text/50 ${expanded ? 'rotate-180' : ''}`}
        >
          <path d="M2 4l4 4 4-4" />
        </svg>
      </button>

      {expanded && (
        <div role="list" className="mt-2 flex flex-col gap-1">
          {missing.map(m => (
            <div key={`missing-${m.item.id}`} data-testid="missing-ingredient">
              <IssueRow
                type="violation"
                strength="refuses"
                text={`${m.item.food_name} was taken off the grocery list and is not in your inventory.`}
                detail={`Needed for ${m.neededFor.map(n => `${n.meal} (${n.label})`).join(', ')}`}
              />
              <div className="pl-8 pr-3 pb-2 flex flex-wrap gap-2">
                <button type="button" className="btn btn-sm" disabled={missingBusy} onClick={() => onHaveIt?.(m)}>
                  We have it — add to inventory
                </button>
                <button type="button" className="btn btn-sm" disabled={missingBusy} onClick={() => onPutBack?.(m)}>
                  Put it back on the list
                </button>
                {onUseInstead && (
                  <button type="button" className="btn btn-sm" disabled={missingBusy} onClick={() => { setInsteadFor(insteadFor === m.item.id ? null : m.item.id); setInsteadText('') }}>
                    Using something else
                  </button>
                )}
                {onLeaveOut && (
                  <button type="button" className="btn btn-sm" disabled={missingBusy} onClick={() => onLeaveOut(m)}>
                    Leaving it out
                  </button>
                )}
                <button type="button" className="text-xs text-text/60 underline font-sans" disabled={missingBusy} onClick={() => onDismissMissing?.(m)}>
                  Dismiss
                </button>
              </div>
              {insteadFor === m.item.id && onUseInstead && (
                <div className="pl-8 pr-3 pb-2 flex flex-wrap items-center gap-2">
                  <SuggestInput
                    value={insteadText}
                    onValueChange={setInsteadText}
                    options={stockNames}
                    maxLength={200}
                    placeholder="What are you using?"
                    aria-label={`Use instead of ${m.item.food_name}`}
                    wrapperClassName="flex-1 min-w-[160px]"
                    className="w-full bg-transparent border border-accent/30 rounded-[--radius-btn] px-2 py-1 text-sm"
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={missingBusy || insteadText.trim() === ''}
                    onClick={() => { onUseInstead(m, insteadText.trim()); setInsteadFor(null) }}
                  >
                    Use this
                  </button>
                </div>
              )}
            </div>
          ))}
          {violations.map((v, i) => {
            const dayName = DAY_NAMES[v.dayIndex % 7] ?? `Day ${v.dayIndex}`
            return (
              <IssueRow
                key={`violation-${i}`}
                type="violation"
                text={v.pregnancyRule
                  ? `${v.recipeName} on ${dayName} ${v.mealType} has ${v.foodName}, which ${v.memberName}'s pregnancy rules avoid`
                  : `${v.foodName} in ${dayName} ${v.mealType} (${v.memberName} ${v.strength}s)`}
                detail={v.pregnancyRule
                  ? `Rule: ${v.pregnancyRule}. It can be switched off on ${v.memberName}'s profile.`
                  : `Contains: ${v.foodName}`}
                strength={v.strength}
              />
            )
          })}
          {monotonyWarnings.map((w, i) => (
            <div key={`monotony-${i}`}>
              <IssueRow
                type="monotony"
                text={w.sameDish
                  ? `${w.recipeName}: ${w.sameDish.kind} ${w.sameDish.keptNames.length === 1 ? 'is' : 'are'} already on this week as ${w.sameDish.keptNames.join(' and ')}. Consider a swap.`
                  : `${w.recipeName} is cooked ${timesText(w.count)} this week. Consider a swap.`}
              />
              {planId && weekStart && (
                <div className="pl-8 pr-3 pb-2">
                  <button
                    type="button"
                    className="text-xs text-primary underline font-sans"
                    aria-expanded={swapMealId === w.recipeId}
                    onClick={() => setSwapMealId(id => (id === w.recipeId ? null : w.recipeId))}
                  >
                    {swapMealId === w.recipeId ? 'Hide suggestions' : 'Suggest a swap'}
                  </button>
                  {swapMealId === w.recipeId && (
                    <SwapSuggestions planId={planId} weekStart={weekStart} mealId={w.recipeId} />
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
