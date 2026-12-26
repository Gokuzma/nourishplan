import { StockCheckFirst } from './StockCheckFirst'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { DEFAULT_SLOTS, dayOfWeekFor } from '../../utils/mealPlan'
import { InventoryFocusSlider } from './InventoryFocusSlider'
import { NoAmountCheck } from './NoAmountCheck'
import type { InventoryFocus } from '../../../supabase/functions/_shared/planFocus'
import { ModalCloseButton } from '../ModalCloseButton'
import { guestCount, guestKey, guestsText, type MealGuests } from '../../utils/guests'

export interface GenerateOptions {
  inventoryFocus: InventoryFocus
  weekIdeas: string
  /** A new budget the user typed, in dollars; null when the saved budget is kept. */
  weeklyBudget: number | null
  /** Plan as if the things typed onto the grocery list and not yet bought are in the house. */
  includeShoppingList: boolean
  /** Also replace some of the planner's picks with cheaper recipes when that saves real money. */
  cheaperSwaps: boolean
}

interface ScheduleConfirmModalProps {
  weekStart: string
  /** The household's saved weekly grocery budget. */
  weeklyBudget?: number | null
  /** Per day-of-week, per slot: who is doing something other than cooking at home. */
  tooltipsByDay?: Map<number, Map<string, string>>
  /** This week's guests, by guestKey. */
  guestsByMeal?: Map<string, MealGuests>
  onEditDay: (dayIndex: number) => void
  onGenerate: (options: GenerateOptions) => void
  onClose: () => void
}

const FOCUS_LABELS = ['New recipes', 'Balanced', 'What we have', 'Only what we have']

const FOCUS_HELP: Record<InventoryFocus, string> = {
  0: 'About half the week is recipes you have not cooked yet, and what is in the pantry is not used to pick meals (it still counts towards the budget). Leftovers and ready meals are still used.',
  1: 'Uses your priority order and recipe mix as they are set on this page.',
  2: 'Using up what is in the house comes first, ahead of your other priorities.',
  3: 'Only meals the house already covers, with nothing to buy. Basics marked always on hand count as there. When two meals would need the same food, one is swapped for another the house covers; a meal is left empty, with what it is short of, only when nothing else fits.',
}

// Shopping-list food and cheaper swaps do not apply when nothing is to be bought
const usesShopping = (focus: InventoryFocus) => focus !== 0 && focus !== 3
// The shopping list also counts with "Only what we have": what is about to be bought is planned with
const usesList = (focus: InventoryFocus) => focus !== 0

function dayTitle(weekStart: string, dayIndex: number): string {
  const d = new Date(weekStart + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + dayIndex)
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/**
 * Shown before a plan is generated: this week's schedule, day by day, so the
 * household can confirm it or change a day first (e.g. going out for dinner),
 * then what to lean towards, anything they would like to eat this week, and
 * the grocery budget.
 * Schedule changes are saved as this week's exceptions by the day editor; the
 * usual weekly schedule is never touched. Portaled to body (L-054).
 */
export function ScheduleConfirmModal({
  weekStart,
  weeklyBudget,
  tooltipsByDay,
  guestsByMeal,
  onEditDay,
  onGenerate,
  onClose,
}: ScheduleConfirmModalProps) {
  const [inventoryFocus, setInventoryFocus] = useState<InventoryFocus>(1)
  const [weekIdeas, setWeekIdeas] = useState('')
  const [includeShoppingList, setIncludeShoppingList] = useState(true)
  const [cheaperSwaps, setCheaperSwaps] = useState(false)
  const [budgetText, setBudgetText] = useState(weeklyBudget != null ? String(weeklyBudget) : '')
  // Only a valid amount that differs from the saved one counts as a change;
  // confirming, clearing the field or typing 0 leaves the saved budget alone.
  const typedBudget = Number(budgetText)
  const validBudget = budgetText.trim() !== '' && isFinite(typedBudget) && typedBudget > 0
  const changedBudget = validBudget && typedBudget !== weeklyBudget ? typedBudget : null

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm px-4">
      <div className="w-full max-w-lg rounded-[--radius-card] border border-accent/30 bg-surface p-6 shadow-lg max-h-[85vh] overflow-y-auto">
        <ModalCloseButton onClose={onClose} />
        <StockCheckFirst weekStart={weekStart}>
        <h3 className="text-base font-bold text-primary mb-1">Is this week&apos;s schedule right?</h3>
        <p className="text-sm text-text/60 mb-4">
          The plan is built around who is eating where. Change any day that is different this week,
          or add guests to a meal; the usual weekly schedule on the Household page stays as is.
        </p>

        <ul className="flex flex-col divide-y divide-accent/20">
          {Array.from({ length: 7 }, (_, dayIndex) => {
            const dayTooltips = tooltipsByDay?.get(dayOfWeekFor(weekStart, dayIndex))
            const guestsAt = (slotName: string) => guestsByMeal?.get(guestKey(dayIndex, slotName))
            const notes = DEFAULT_SLOTS.filter(slotName => dayTooltips?.get(slotName) || guestCount(guestsAt(slotName)) > 0)
            return (
              <li key={dayIndex} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-text">{dayTitle(weekStart, dayIndex)}</p>
                  {notes.length === 0 ? (
                    <p className="text-xs text-text/50">Everyone home, cooking as usual</p>
                  ) : (
                    notes.map(slotName => (
                      <p key={slotName} className="text-xs text-text/70">
                        <span className="font-semibold">{slotName}</span> — {[dayTooltips?.get(slotName), guestCount(guestsAt(slotName)) > 0 ? `Guests: ${guestsText(guestsAt(slotName)!)}.` : ''].filter(Boolean).join(' ')}
                      </p>
                    ))
                  )}
                </div>
                <button
                  onClick={() => onEditDay(dayIndex)}
                  className="shrink-0 rounded-[--radius-btn] border border-secondary px-3 py-1 text-xs font-semibold text-text/70 hover:text-text transition-colors"
                  aria-label={`Change schedule for ${dayTitle(weekStart, dayIndex)}`}
                >
                  Change
                </button>
              </li>
            )
          })}
        </ul>

        <h4 className="text-sm font-bold text-primary mt-5 mb-2">This week, lean towards</h4>
        <InventoryFocusSlider value={inventoryFocus} onChange={setInventoryFocus} labels={FOCUS_LABELS} />
        <p className="text-xs text-text/60 mt-1">
          {FOCUS_HELP[inventoryFocus]} Budget is always taken into account.
        </p>
        {inventoryFocus === 3 && <NoAmountCheck />}

        <label className="flex items-start gap-2 mt-4 cursor-pointer">
          <input
            type="checkbox"
            checked={includeShoppingList && usesList(inventoryFocus)}
            disabled={!usesList(inventoryFocus)}
            onChange={e => setIncludeShoppingList(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            <span className="block text-sm font-semibold text-text">Count my shopping list as food we&apos;ll have</span>
            <span className="block text-xs text-text/60">
              Things you added to the grocery list yourself and have not ticked off (eggs you are about to buy)
              are planned with as if they were in the pantry. They still count towards the budget.
              {inventoryFocus === 0 ? ' Not used with "New recipes".' : inventoryFocus === 3 ? ' With "Only what we have", meals may use them as if they were in the house. Untick to plan only from what is in the house now.' : ' Untick to plan only from what is in the house now.'}
            </span>
          </span>
        </label>

        <label className="flex items-start gap-2 mt-4 cursor-pointer">
          <input
            type="checkbox"
            checked={cheaperSwaps && usesShopping(inventoryFocus)}
            disabled={!usesShopping(inventoryFocus)}
            onChange={e => setCheaperSwaps(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            <span className="block text-sm font-semibold text-text">Look for cheaper swaps</span>
            <span className="block text-xs text-text/60">
              After planning, up to four of the costliest meals are swapped for cheaper recipes of yours when a swap
              saves at least $1.50. Favourites (cooked before and rated 4 or more) and locked meals are never swapped.
              {inventoryFocus === 0 ? ' Not used with "New recipes".' : inventoryFocus === 3 ? ' Not used with "Only what we have".' : ' Left unticked, meals are only swapped when the week is over your budget.'}
            </span>
          </span>
        </label>

        <label htmlFor="week-ideas" className="block text-sm font-bold text-primary mt-5 mb-1">
          Anything you&apos;d like to eat this week?
        </label>
        <input
          id="week-ideas"
          type="text"
          value={weekIdeas}
          onChange={e => setWeekIdeas(e.target.value)}
          maxLength={300}
          placeholder="e.g. tacos one night, something with salmon"
          className="w-full rounded-[--radius-btn] border border-secondary bg-background px-3 py-2 text-sm text-text"
        />
        <p className="text-xs text-text/60 mt-1">
          Optional. Matching recipes from your cookbook are worked in; anything else comes back as an idea to add.
        </p>

        <label htmlFor="week-budget" className="block text-sm font-bold text-primary mt-5 mb-1">
          Grocery budget for the week
        </label>
        <div className="flex items-center gap-2">
          <span className="text-sm text-text/70">$</span>
          <input
            id="week-budget"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={budgetText}
            onChange={e => setBudgetText(e.target.value)}
            placeholder="No budget set"
            className="w-32 rounded-[--radius-btn] border border-secondary bg-background px-3 py-2 text-sm text-text"
          />
        </div>
        <p className="text-xs text-text/60 mt-1">
          {changedBudget !== null
            ? 'The planner aims to keep what you would need to buy, after what is in the house, within this. The new amount is saved as your weekly budget, for this and later weeks.'
            : validBudget
              ? 'The planner aims to keep what you would need to buy, after what is in the house, within this.'
              : weeklyBudget != null
                ? `Enter an amount to change it. Your saved budget of $${weeklyBudget} stays as it is.`
                : 'No budget is set. Enter an amount to plan within one.'}
        </p>

        <div className="flex justify-end gap-2 mt-4">
          <button
            onClick={onClose}
            className="rounded-[--radius-btn] px-4 py-2 text-sm text-text/60 hover:text-text transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => onGenerate({ inventoryFocus, weekIdeas: weekIdeas.trim(), weeklyBudget: changedBudget, includeShoppingList: includeShoppingList && usesList(inventoryFocus), cheaperSwaps: cheaperSwaps && usesShopping(inventoryFocus) })}
            className="rounded-[--radius-btn] bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90 transition-colors"
          >
            Looks right — generate plan
          </button>
        </div>
        </StockCheckFirst>
      </div>
    </div>,
    document.body
  )
}
