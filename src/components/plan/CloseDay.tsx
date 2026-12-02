import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useHousehold } from '../../hooks/useHousehold'
import { useInventoryItems } from '../../hooks/useInventory'
import { useIngredientSwaps } from '../../hooks/useIngredientSwaps'
import { applyIngredientSwaps } from '../../utils/ingredientSwaps'
import { slotRecipeId } from '../../utils/slotStates'
import { closeDayLines, type CloseDayIngredient, type CloseDayLog } from '../../utils/closeDay'
import { SectionHead, Rule } from '../editorial'
import type { SlotWithMeal } from '../../hooks/useMealPlan'

interface CloseDayProps {
  /** The day shown on the page (YYYY-MM-DD) and its meals. */
  date: string
  daySlots: SlotWithMeal[]
  planId: string | undefined
  weekStart: string
  /** How many people eat each slot, and how many times its recipe is cooked. */
  eatersBySlotId: Map<string, number>
  cookScaleBySlotId: Map<string, number>
}

interface Choice {
  ticked: boolean
  amount: string
}

/**
 * "Close the day" on the Today page. Logging what was eaten does not touch
 * the inventory, and a ready meal on the plan is never taken out of it, so
 * this gathers the day into one list (ready meals and snacks on the plan, the
 * ingredients of the meals cooked, food logged by hand) for the household to
 * check, change and confirm. Only then is the inventory changed.
 */
export function CloseDay({ date, daySlots, planId, weekStart, eatersBySlotId, cookScaleBySlotId }: CloseDayProps) {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const { data: inventory = [] } = useInventoryItems()
  const { data: swaps = [] } = useIngredientSwaps(planId)
  const [open, setOpen] = useState(false)
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [done, setDone] = useState<number | null>(null)

  const recipeIds = useMemo(
    () => [...new Set(daySlots.map(slot => slotRecipeId(slot)).filter((id): id is string => !!id))].sort(),
    [daySlots],
  )
  const { data: ingredients = [] } = useQuery({
    queryKey: ['close-day-ingredients', recipeIds.join(',')],
    queryFn: async (): Promise<CloseDayIngredient[]> => {
      const { data, error } = await supabase
        .from('recipe_ingredients')
        .select('recipe_id, ingredient_type, ingredient_id, ingredient_name, quantity_grams, display_amount, display_unit')
        .in('recipe_id', recipeIds)
      if (error) throw error
      return (data ?? []) as CloseDayIngredient[]
    },
    enabled: open && recipeIds.length > 0,
  })
  // Everything logged that day, by anyone in the household
  const { data: logs = [] } = useQuery({
    queryKey: ['close-day-logs', householdId, date],
    queryFn: async (): Promise<CloseDayLog[]> => {
      const { data, error } = await supabase
        .from('food_logs')
        .select('meal_id, item_name, servings_logged')
        .eq('household_id', householdId!)
        .eq('log_date', date)
      if (error) throw error
      return (data ?? []) as CloseDayLog[]
    },
    enabled: open && !!householdId,
  })
  // Recipes cooked through cook mode this week: their ingredients are out already
  const { data: cookedRecipeIds = [] } = useQuery({
    queryKey: ['close-day-cooked', householdId, weekStart],
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from('spend_logs')
        .select('recipe_id')
        .eq('household_id', householdId!)
        .eq('week_start', weekStart)
        .eq('source', 'cook')
        .not('recipe_id', 'is', null)
      if (error) throw error
      return (data ?? []).map(row => row.recipe_id!).filter(Boolean)
    },
    enabled: open && !!householdId,
  })
  const { data: closings = [] } = useQuery({
    queryKey: ['day-closings', householdId, date],
    queryFn: async (): Promise<{ closed_at: string; taken: Record<string, number> }[]> => {
      const { data, error } = await supabase
        .from('day_closings')
        .select('closed_at, taken')
        .eq('household_id', householdId!)
        .eq('day', date)
        .order('closed_at', { ascending: false })
      if (error) throw error
      return (data ?? []).map(row => ({ closed_at: row.closed_at, taken: (row.taken ?? {}) as Record<string, number> }))
    },
    enabled: !!householdId,
  })

  const lines = useMemo(() => {
    // What earlier closings of this day took out, so it is not taken twice
    const alreadyTaken = new Map<string, number>()
    for (const closing of closings) {
      for (const [itemId, amount] of Object.entries(closing.taken)) alreadyTaken.set(itemId, (alreadyTaken.get(itemId) ?? 0) + Number(amount))
    }
    const adjusted = recipeIds.flatMap(recipeId => applyIngredientSwaps(
      ingredients.filter(ingredient => ingredient.recipe_id === recipeId) as (CloseDayIngredient & { ingredient_type: 'food' | 'recipe'; ingredient_id: string })[],
      swaps.filter(swap => swap.recipe_id === recipeId),
    ))
    return closeDayLines({
      slots: daySlots,
      eatersBySlotId,
      cookScaleBySlotId,
      ingredients: adjusted,
      inventory,
      logs,
      cookedRecipeIds: new Set(cookedRecipeIds),
      alreadyTaken,
    })
  }, [recipeIds, ingredients, swaps, daySlots, eatersBySlotId, cookScaleBySlotId, inventory, logs, cookedRecipeIds, closings])

  // What the household has set for a line, or the list's own suggestion
  const choiceFor = (itemId: string): Choice => {
    const line = lines.find(candidate => candidate.itemId === itemId)!
    return choices[itemId] ?? { ticked: line.ticked, amount: line.amount > 0 ? String(line.amount) : '' }
  }
  const chosen = lines
    .map(line => ({ line, choice: choiceFor(line.itemId) }))
    .filter(({ choice }) => choice.ticked && Number(choice.amount) > 0)

  async function confirm() {
    if (!householdId) return
    setSaving(true)
    setFailed(false)
    let changed = 0
    const taken: Record<string, number> = {}
    let anyFailed = false
    for (const { line, choice } of chosen) {
      const takeOut = Math.min(Number(choice.amount), line.have)
      const left = Math.round((line.have - takeOut) * 100) / 100
      // Used up: out of the inventory, as "Used" does there
      const update = left <= 0
        ? { quantity_remaining: 0, removed_at: new Date().toISOString(), removed_reason: 'used' as const }
        : { quantity_remaining: left }
      const { error } = await supabase.from('inventory_items').update(update).eq('id', line.itemId)
      if (error) anyFailed = true
      else {
        changed += 1
        taken[line.itemId] = takeOut
      }
    }
    if (changed > 0) {
      await supabase.from('day_closings').insert({ household_id: householdId, day: date, items_changed: changed, taken, closed_by: session!.user.id })
    }
    queryClient.invalidateQueries({ queryKey: ['inventory', householdId] })
    queryClient.invalidateQueries({ queryKey: ['day-closings', householdId] })
    setSaving(false)
    setFailed(anyFailed)
    if (!anyFailed) {
      setDone(changed)
      setOpen(false)
      setChoices({})
    }
  }

  const lastClosed = closings[0]
    ? new Date(closings[0].closed_at).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })
    : null

  return (
    <div data-testid="close-day">
      <SectionHead label="Close the day" />
      <Rule />
      <div className="py-2">
        {!open && (
          <>
            <p style={{ fontSize: 13, color: 'var(--ink-dim)' }}>
              {done != null
                ? `Done: ${done} item${done === 1 ? '' : 's'} updated in the inventory.`
                : lastClosed
                  ? `Already closed (${lastClosed}). Closing it again only takes out what was eaten or logged since then.`
                  : 'Take what was eaten today out of the inventory. You check the list first.'}
            </p>
            <button type="button" className="btn btn-sm mt-2" onClick={() => { setDone(null); setOpen(true) }}>
              {lastClosed ? 'Close again for what was eaten since' : 'Close the day'}
            </button>
          </>
        )}
        {open && (
          <div>
            {lines.length === 0 ? (
              <p style={{ fontSize: 13, color: 'var(--ink-dim)' }}>
                {lastClosed ? 'Nothing more to take out since the day was closed.' : 'Nothing planned or logged today matches something in the inventory.'}
              </p>
            ) : (
              <ul data-testid="close-day-lines">
                {lines.map(line => {
                  const choice = choiceFor(line.itemId)
                  const set = (next: Partial<Choice>) => setChoices(current => ({ ...current, [line.itemId]: { ...choice, ...next } }))
                  return (
                    <li key={line.itemId} style={{ padding: '6px 0', borderBottom: '1px dashed var(--rule-softer)' }}>
                      <label className="flex items-start gap-2 cursor-pointer">
                        <input type="checkbox" className="mt-1" checked={choice.ticked} onChange={() => set({ ticked: !choice.ticked })} aria-label={`Take ${line.itemName} out of the inventory`} />
                        <span className="flex-1 min-w-0">
                          <span style={{ fontSize: 14 }}>{line.itemName}</span>
                          <span className="block" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                            {line.why.join(', ')} · have {line.have} {line.unit}
                          </span>
                        </span>
                      </label>
                      <div className="flex items-center gap-2 mt-1" style={{ paddingLeft: 24 }}>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          value={choice.amount}
                          onChange={event => set({ amount: event.target.value, ticked: Number(event.target.value) > 0 })}
                          aria-label={`How much ${line.itemName} to take out`}
                          placeholder="how much"
                          className="w-[96px] mono tnum"
                          style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '4px 6px', fontSize: 13, color: 'var(--ink)' }}
                        />
                        <span className="mono" style={{ fontSize: 11, color: 'var(--ink-dim)' }}>{line.unit}</span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            <div className="flex gap-2 flex-wrap mt-3">
              <button type="button" className="btn btn-primary btn-sm" disabled={saving || chosen.length === 0} onClick={confirm}>
                {saving ? 'Updating…' : `Take ${chosen.length} out of the inventory`}
              </button>
              <button type="button" className="btn btn-sm" disabled={saving} onClick={() => setOpen(false)}>Not now</button>
            </div>
            {failed && <p role="alert" className="mt-2 text-xs text-red-600">Some items could not be updated. Check the Inventory, then try again.</p>}
            <p className="mt-2" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
              Spices and other jars with no weight are not listed. A meal already cooked through cook mode starts unticked.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
