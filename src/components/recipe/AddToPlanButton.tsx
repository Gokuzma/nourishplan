import { useState } from 'react'
import { recallPlanSlot } from '../../utils/lastPlanSlot'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useAssignSlot, useMealPlan, useMealPlanSlots, usePlanWeekStart } from '../../hooks/useMealPlan'
import { useGetOrCreateMealForRecipe } from '../../hooks/useMeals'
import { DEFAULT_SLOTS } from '../../utils/mealPlan'
import { usePlanSnacks } from '../../hooks/usePlanSnacks'
import { slotLabel } from '../../utils/slotStates'
import { localToday } from '../../utils/localDate'

interface AddToPlanButtonProps {
  recipeId: string
  recipeName: string
  compact?: boolean
  /** Opens the day and meal choice as soon as the button is shown. */
  startOpen?: boolean
}

const DAY_INDEXES = [0, 1, 2, 3, 4, 5, 6]

function dayButtonLabel(weekStart: string, dayIndex: number): string {
  const date = new Date(weekStart + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + dayIndex)
  return `${date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })} ${date.getUTCDate()}`
}

function todayIndexIn(weekStart: string): number {
  const today = new Date(localToday() + 'T00:00:00Z')
  const start = new Date(weekStart + 'T00:00:00Z')
  const days = Math.round((today.getTime() - start.getTime()) / 86400000)
  return days >= 0 && days <= 6 ? days : 0
}

/**
 * "Add to plan" on a recipe: pick a day and a meal of this week's plan and put
 * the recipe there. The plan is only read once the dialog is open.
 */
export function AddToPlanButton({ recipeId, recipeName, compact, startOpen }: AddToPlanButtonProps) {
  const [open, setOpen] = useState(startOpen ?? false)

  return (
    <>
      <button
        type="button"
        onClick={e => { e.stopPropagation(); setOpen(true) }}
        className={compact ? 'btn btn-sm shrink-0' : 'btn w-full sm:w-[200px]'}
        aria-label={`Add ${recipeName} to the plan`}
      >
        {compact ? '+ Plan' : 'Add to plan'}
      </button>
      {open && <AddToPlanDialog recipeId={recipeId} recipeName={recipeName} onClose={() => setOpen(false)} />}
    </>
  )
}

function AddToPlanDialog({ recipeId, recipeName, onClose }: { recipeId: string; recipeName: string; onClose: () => void }) {
  const weekStart = usePlanWeekStart()
  const { data: plan, isPending: planPending } = useMealPlan(weekStart)
  const { data: slots = [] } = useMealPlanSlots(plan?.id)
  const assignSlot = useAssignSlot()
  const mealForRecipe = useGetOrCreateMealForRecipe()
  // No Snacks to add to while the household leaves snacks off the plan
  const { slotNames } = usePlanSnacks()
  // Starts on the meal last opened on the Plan page, when there is one for this week
  const remembered = recallPlanSlot(weekStart)
  const [chosenDay, setChosenDay] = useState<number | null>(remembered?.dayIndex ?? null)
  const [slotName, setSlotName] = useState<string>(remembered?.slotName ?? 'Dinner')
  const [failed, setFailed] = useState(false)
  const [addedTo, setAddedTo] = useState<string | null>(null)

  const dayIndex = chosenDay ?? todayIndexIn(weekStart)
  const current = slots.find(slot => slot.day_index === dayIndex && slot.slot_name === slotName)
  const blocked = !!current && (current.is_locked || current.leftover_of_day != null || current.is_placeholder)
  const label = slotLabel(weekStart, dayIndex, slotName)
  const busy = assignSlot.isPending || mealForRecipe.isPending

  async function confirm() {
    if (!plan || blocked) return
    setFailed(false)
    try {
      const mealId = await mealForRecipe.mutateAsync(recipeId)
      const slotOrder = DEFAULT_SLOTS.indexOf(slotName as typeof DEFAULT_SLOTS[number])
      await assignSlot.mutateAsync({
        planId: plan.id,
        dayIndex,
        slotName,
        slotOrder: slotOrder >= 0 ? slotOrder : DEFAULT_SLOTS.length,
        mealId,
        isOverride: true,
      })
      setAddedTo(label)
    } catch {
      setFailed(true)
    }
  }

  const pickClass = (active: boolean) =>
    `px-2.5 py-1.5 rounded-lg border text-sm font-sans transition-colors ${active ? 'border-primary bg-primary/10 text-text font-semibold' : 'border-accent/30 bg-surface text-text hover:bg-primary/5'}`

  return createPortal(
    // Clicks inside a portal still reach the recipe row this button sits in
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-label={`Add ${recipeName} to the plan`}
      onClick={e => e.stopPropagation()}
    >
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-sm max-h-[70vh] overflow-y-auto p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-text font-sans">Add {recipeName} to the plan</h3>
          <button onClick={onClose} aria-label="Close add to plan" className="text-text/40 hover:text-text transition-colors text-xl leading-none">&times;</button>
        </div>
        {planPending ? (
          <p className="text-sm text-text/60 font-sans mt-3">Loading this week's plan…</p>
        ) : !plan ? (
          <p className="text-sm text-text/70 font-sans mt-3">
            Start this week's plan on the Plan page first.{' '}
            <Link to="/plan" className="underline text-primary">Go to the plan</Link>
          </p>
        ) : addedTo ? (
          <div className="mt-3 flex flex-col gap-3">
            <p className="text-sm text-text font-sans">
              Added to {addedTo}.{' '}
              <Link to="/plan" className="underline text-primary">Open the plan</Link>
            </p>
            <button type="button" onClick={onClose} className="btn btn-sm self-start">Close</button>
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            <div>
              <p className="text-xs text-text/60 font-sans mb-1">Day</p>
              <div className="flex flex-wrap gap-1.5">
                {DAY_INDEXES.map(index => (
                  <button key={index} type="button" aria-pressed={index === dayIndex} onClick={() => setChosenDay(index)} className={pickClass(index === dayIndex)}>
                    {dayButtonLabel(weekStart, index)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs text-text/60 font-sans mb-1">Meal</p>
              <div className="flex flex-wrap gap-1.5">
                {slotNames.map(name => (
                  <button key={name} type="button" aria-pressed={name === slotName} onClick={() => setSlotName(name)} className={pickClass(name === slotName)}>
                    {name}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-text/60 font-sans" data-testid="add-to-plan-current">
              {blocked
                ? 'That meal is locked, leftovers or left open. Pick another.'
                : current?.meal_id ? `Replaces ${current.meals?.name ?? 'the meal there now'}` : 'Empty'}
            </p>
            <button
              type="button"
              onClick={confirm}
              disabled={blocked || busy}
              className="w-full bg-primary text-white rounded-[--radius-btn] px-4 py-2.5 text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed transition-colors hover:bg-primary/90"
            >
              Add to {label}
            </button>
            {failed && <p role="alert" className="text-xs text-red-600 font-sans">That could not be saved. Try again.</p>}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
