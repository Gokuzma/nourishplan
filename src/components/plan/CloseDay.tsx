import type { Eater } from '../../utils/portionShares'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useHousehold } from '../../hooks/useHousehold'
import { useInventoryItems } from '../../hooks/useInventory'
import { useIngredientSwaps } from '../../hooks/useIngredientSwaps'
import { sidePeople, usePortionShares, useSlotSides, type SlotSide } from '../../hooks/useSlotSides'
import { cookedAlong, cookedWith } from '../../utils/sidesTogether'
import { planDate, planWeekday } from '../../utils/prepAhead'
import { applyIngredientSwaps, swapsForCook } from '../../utils/ingredientSwaps'
import { sameMealBefore, slotLabel, slotRecipeId } from '../../utils/slotStates'
import { CLOSE_DAY_GROUPS, closeDayLines, servingsInItemUnit, type CloseDayIngredient, type CloseDayLog } from '../../utils/closeDay'
import { SectionHead, Rule } from '../editorial'
import type { SlotWithMeal } from '../../hooks/useMealPlan'
import { postSystemNote } from '../../utils/systemNote'
import { SuggestInput } from '../SuggestInput'
import { matchesSearch } from '../../utils/search'
import { useWeekSides } from './weekSides'
import { localToday } from '../../utils/localDate'

interface CloseDayProps {
  /** Open on the list straight away, and brought into view. */
  startOpen?: boolean
  /** The day shown on the page (YYYY-MM-DD) and its meals. */
  date: string
  daySlots: SlotWithMeal[]
  /** The whole week's meals: a side can be cooked with an earlier day's, or for a later one's too. */
  weekSlots?: SlotWithMeal[]
  weekStart?: string
  planId: string | undefined
  /** How many people eat each slot, and how many times its recipe is cooked. */
  eatersBySlotId: Map<string, number>
  cookScaleBySlotId: Map<string, number>
  /** Slices of bread for the day's sandwich meals, by slot id. */
  breadSlicesBySlotId?: Map<string, number>
  /** Everyone each of the day's cooks feeds, by slot id. */
  tableBySlotId?: Map<string, Eater[]>
  /** Who eats each slot, for a side that goes by each person's share. */
  eaterIdsBySlotId?: Map<string, string[]>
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
export function CloseDay({ date, daySlots, weekSlots = daySlots, weekStart, planId, eatersBySlotId, cookScaleBySlotId, breadSlicesBySlotId, tableBySlotId, eaterIdsBySlotId, startOpen = false }: CloseDayProps) {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const { data: inventory = [] } = useInventoryItems()
  const { data: swaps = [] } = useIngredientSwaps(planId)
  const { data: slotSides = [] } = useSlotSides(planId)
  const shares = usePortionShares()
  const guestsBySlotId = useWeekSides()?.guestsBySlotId
  // Food from the house added to the day's meals, by the slot it goes with
  const sidesToday = slotSides.filter(side => daySlots.some(slot => slot.day_index === side.day_index && slot.slot_name === side.slot_name))
  // Today's leftovers of a side cooked on an earlier day: what that day's closing took says whether they came out with it
  const cookDays = [...new Set(sidesToday.flatMap(side => { const source = cookedWith(side, slotSides); return source ? [source.day_index] : [] }))]
  const cookDates = weekStart ? cookDays.map(day => planDate(weekStart, day)).sort() : []
  const { data: cookDayClosings = [] } = useQuery({
    queryKey: ['day-closings', householdId, 'cooked-on', cookDates.join(',')],
    queryFn: async (): Promise<{ day: string; taken: Record<string, number> }[]> => {
      const { data, error } = await supabase.from('day_closings').select('day, taken').eq('household_id', householdId!).in('day', cookDates)
      if (error) throw error
      return (data ?? []).map(row => ({ day: row.day, taken: (row.taken ?? {}) as Record<string, number> }))
    },
    enabled: !!householdId && cookDates.length > 0,
  })
  const sides = useMemo(() => {
    const slotOf = (side: SlotSide) => weekSlots.find(slot => slot.day_index === side.day_index && slot.slot_name === side.slot_name)
    const peopleAt = (side: SlotSide) => {
      const ids = eaterIdsBySlotId?.get(slotOf(side)?.id ?? '')
      return ids ? sidePeople(side, ids, shares) : undefined
    }
    return slotSides.flatMap(side => {
      const slot = daySlots.find(candidate => candidate.day_index === side.day_index && candidate.slot_name === side.slot_name)
      if (!slot || !side.inventory_item_id || !side.servings_each) return []
      const own = {
        slotId: slot.id, inventoryItemId: side.inventory_item_id, servingsEach: Number(side.servings_each), notForCount: side.not_for?.length ?? 0,
        people: side.by_share ? peopleAt(side) : undefined,
      }
      const source = cookedWith(side, slotSides)
      if (source && weekStart) {
        // Leftovers: out of the inventory with the day they were cooked on. When that day was closed
        // before the two were put together, only its own came out, so these still have to
        const item = inventory.find(candidate => candidate.id === side.inventory_item_id)
        const closed = cookDayClosings.filter(closing => closing.day === planDate(weekStart, source.day_index))
        const took = closed.reduce((sum, closing) => sum + Number(closing.taken[side.inventory_item_id!] ?? 0), 0)
        const sourceAlone = item ? servingsInItemUnit(item, Number(source.servings_each) * (peopleAt(source) ?? 1)) : null
        const cameOut = closed.length === 0 || sourceAlone === null || took > sourceAlone * 1.05
        return [{ ...own, outAlready: cameOut, forMeal: `${slot.slot_name}, leftovers cooked ${planWeekday(weekStart, source.day_index)}` }]
      }
      // Cooked in the same go for later meals: that comes out today too
      const along = cookedAlong(side, slotSides).flatMap(later => (later.servings_each ? [{
        slotId: slot.id, inventoryItemId: side.inventory_item_id!, servingsEach: Number(later.servings_each), notForCount: later.not_for?.length ?? 0,
        people: peopleAt(later), forMeal: weekStart ? `cooked for ${planWeekday(weekStart, later.day_index)} ${later.slot_name.toLowerCase()} too` : 'cooked for a later meal too',
      }] : []))
      return [own, ...along]
    })
  }, [slotSides, daySlots, weekSlots, weekStart, eaterIdsBySlotId, shares, inventory, cookDayClosings])
  const [open, setOpen] = useState(startOpen)
  // Come to from "Yesterday isn't closed yet": shown at once, and again when the page above it has filled in
  const sectionRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!startOpen) return
    const show = () => sectionRef.current?.scrollIntoView({ block: 'start' })
    show()
    const later = setTimeout(show, 700)
    return () => clearTimeout(later)
  }, [startOpen])
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [done, setDone] = useState<number | null>(null)
  // Things used that nobody logged (by the other parent, say): inventory items added to the list by hand
  const [alsoUsedIds, setAlsoUsedIds] = useState<string[]>([])
  const [alsoUsedText, setAlsoUsedText] = useState('')

  // Courses cooked from a recipe with the day's meals, and the people having each
  const courseSides = useMemo(() => slotSides.flatMap(side => {
    const slot = daySlots.find(candidate => candidate.day_index === side.day_index && candidate.slot_name === side.slot_name)
    if (!slot || !side.recipe_id) return []
    const people = eaterIdsBySlotId?.has(slot.id)
      ? sidePeople(side, eaterIdsBySlotId.get(slot.id)!, shares)
      : Math.max(1, (eatersBySlotId.get(slot.id) ?? 1) - (side.not_for?.length ?? 0))
    return people > 0 ? [{ slotId: slot.id, recipeId: side.recipe_id, name: side.description, people }] : []
  }), [slotSides, daySlots, eaterIdsBySlotId, eatersBySlotId, shares])
  const recipeIds = useMemo(
    () => [...new Set([...daySlots.map(slot => slotRecipeId(slot)), ...courseSides.map(course => course.recipeId)].filter((id): id is string => !!id))].sort(),
    [daySlots, courseSides],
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
  // How many servings each recipe makes as written: what a logged serving's share of an ingredient is
  const { data: recipeServings = [] } = useQuery({
    queryKey: ['close-day-recipe-servings', recipeIds.join(',')],
    queryFn: async (): Promise<{ id: string; servings: number; prep_ahead: boolean; prep_ahead_kind: string | null }[]> => {
      const { data, error } = await supabase.from('recipes').select('id, servings, prep_ahead, prep_ahead_kind').in('id', recipeIds)
      if (error) throw error
      return (data ?? []) as { id: string; servings: number; prep_ahead: boolean; prep_ahead_kind: string | null }[]
    },
    enabled: open && recipeIds.length > 0,
  })
  // Everything logged that day, by anyone in the household
  const { data: logs = [] } = useQuery({
    queryKey: ['close-day-logs', householdId, date],
    queryFn: async (): Promise<CloseDayLog[]> => {
      const { data, error } = await supabase
        .from('food_logs')
        .select('meal_id, item_type, item_name, servings_logged, serving_unit, serving_grams, ingredient_grams, ate_out')
        .eq('household_id', householdId!)
        .eq('log_date', date)
      if (error) throw error
      return (data ?? []) as unknown as CloseDayLog[]
    },
    enabled: open && !!householdId,
  })
  // Recipes recorded as cooked that day (cook mode, or "Mark as cooked"): their ingredients are out already
  const { data: cookRows = [] } = useQuery({
    queryKey: ['cooked-on', householdId, date, 'with-eve'],
    queryFn: async (): Promise<{ recipe_id: string; log_date: string }[]> => {
      const from = new Date(date + 'T00:00:00Z')
      from.setUTCDate(from.getUTCDate() - 2)
      const { data, error } = await supabase
        .from('spend_logs')
        .select('recipe_id, log_date')
        .eq('household_id', householdId!)
        .gte('log_date', from.toISOString().slice(0, 10))
        .lte('log_date', date)
        .eq('source', 'cook')
        .not('recipe_id', 'is', null)
      if (error) throw error
      return (data ?? []).map(row => ({ recipe_id: row.recipe_id!, log_date: row.log_date }))
    },
    enabled: open && !!householdId,
  })
  // Cooked that day; or made on one of the two evenings before, for a recipe that is made the night before
  const cookedRecipeIds = cookRows
    .filter(row => row.log_date === date || recipeServings.some(recipe => recipe.id === row.recipe_id && recipe.prep_ahead && recipe.prep_ahead_kind !== 'start') || daySlots.some(slot => slot.make_day_before && slotRecipeId(slot) === row.recipe_id))
    .map(row => row.recipe_id)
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
      // An amount typed for the whole cook stays what was typed, at the scale that meal is cooked at today
      swapsForCook(swaps.filter(swap => swap.recipe_id === recipeId), cookScaleBySlotId.get(daySlots.find(slot => slotRecipeId(slot) === recipeId && cookScaleBySlotId.has(slot.id))?.id ?? '')),
    ))
    const worked = closeDayLines({
      slots: daySlots,
      eatersBySlotId,
      guestServingsBySlotId: new Map([...(guestsBySlotId ?? [])].map(([slotId, guests]) => [slotId, guests.servings] as const)),
      cookScaleBySlotId,
      breadSlicesBySlotId,
      tableBySlotId,
      ingredients: adjusted,
      inventory,
      logs,
      cookedRecipeIds: new Set(cookedRecipeIds),
      recipeServings: new Map(recipeServings.map(recipe => [recipe.id, recipe.servings])),
      alreadyTaken,
      sides,
      // A serving each, over the servings the recipe makes
      courses: courseSides.flatMap(course => {
        const makes = recipeServings.find(recipe => recipe.id === course.recipeId)?.servings
        return makes && makes > 0 ? [{ slotId: course.slotId, recipeId: course.recipeId, name: course.name, scale: course.people / makes }] : []
      }),
    })
    // Then what was added by hand, when the list does not have it yet
    const byHand = alsoUsedIds
      .filter(itemId => !worked.some(line => line.itemId === itemId && line.ticked))
      .flatMap(itemId => {
        const item = inventory.find(candidate => candidate.id === itemId && candidate.removed_at === null)
        return item ? [{ key: `${itemId}|${CLOSE_DAY_GROUPS.alsoUsed}`, group: CLOSE_DAY_GROUPS.alsoUsed as string, itemId, itemName: item.food_name, unit: item.unit, have: Number(item.quantity_remaining), amount: 0, why: ['used, not logged'], ticked: true }] : []
      })
    return [...worked, ...byHand]
  }, [recipeIds, ingredients, swaps, daySlots, eatersBySlotId, guestsBySlotId, cookScaleBySlotId, breadSlicesBySlotId, tableBySlotId, inventory, logs, cookedRecipeIds, recipeServings, closings, alsoUsedIds, sides, courseSides])

  const stock = useMemo(
    () => inventory.filter(item => item.removed_at === null && item.quantity_remaining > 0 && !item.is_leftover).sort((a, b) => a.food_name.localeCompare(b.food_name)),
    [inventory],
  )
  function addAlsoUsed() {
    const typed = alsoUsedText.trim().toLowerCase()
    const item = stock.find(candidate => candidate.food_name.toLowerCase() === typed) ?? stock.find(candidate => candidate.food_name.toLowerCase().includes(typed)) ?? stock.find(candidate => matchesSearch(candidate.food_name, typed))
    if (!typed || !item) return
    setAlsoUsedIds(current => (current.includes(item.id) ? current : [...current, item.id]))
    setAlsoUsedText('')
  }

  // What the household has set for a line, or the list's own suggestion
  const choiceFor = (key: string): Choice => {
    const line = lines.find(candidate => candidate.key === key)!
    return choices[key] ?? { ticked: line.ticked, amount: line.amount > 0 ? String(line.amount) : '' }
  }
  const chosen = lines
    .map(line => ({ line, choice: choiceFor(line.key) }))
    .filter(({ choice }) => choice.ticked && Number(choice.amount) > 0)

  async function confirm() {
    if (!householdId) return
    setSaving(true)
    setFailed(false)
    let changed = 0
    const taken: Record<string, number> = {}
    let anyFailed = false
    const perItem = new Map<string, { line: (typeof lines)[number]; amount: number }>()
    for (const { line, choice } of chosen) {
      const entry = perItem.get(line.itemId) ?? { line, amount: 0 }
      entry.amount += Number(choice.amount)
      perItem.set(line.itemId, entry)
    }
    for (const { line, amount: wanted } of perItem.values()) {
      const takeOut = Math.min(wanted, line.have)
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
    // Recorded even with nothing taken out (all of it cooked already, or nothing in the house): the day is closed,
    // and the reminder to close it stops
    if (!anyFailed) {
      await supabase.from('day_closings').insert({ household_id: householdId, day: date, items_changed: changed, taken, closed_by: session!.user.id })
    }
    queryClient.invalidateQueries({ queryKey: ['inventory', householdId] })
    queryClient.invalidateQueries({ queryKey: ['day-closings', householdId] })
    setSaving(false)
    setFailed(anyFailed)
    if (!anyFailed) {
      // The household sees the day is closed, and by whom: every time it is closed
      const dayText = new Date(date + 'T00:00:00').toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric' })
      postSystemNote(householdId, session?.user.id, `closed the day: ${dayText} (${changed} item${changed === 1 ? '' : 's'} taken out of the inventory)`)
        .then(() => queryClient.invalidateQueries({ queryKey: ['household-notes', householdId] }))
      setDone(changed)
      setOpen(false)
      setChoices({})
      setAlsoUsedIds([])
    }
  }

  // The list under a heading for each meal: its ingredients together, then the
  // snacks and ready meals, what was eaten beyond the plan, and what was logged or added by hand
  const groups: { heading: string; lines: typeof lines }[] = []
  for (const line of lines) {
    const heading = line.group
    const group = groups.find(candidate => candidate.heading === heading)
    if (group) group.lines.push(line)
    else groups.push({ heading, lines: [line] })
  }
  const fixedOrder: string[] = [CLOSE_DAY_GROUPS.ready, CLOSE_DAY_GROUPS.beyond, CLOSE_DAY_GROUPS.hand, CLOSE_DAY_GROUPS.alsoUsed]
  groups.sort((a, b) => fixedOrder.indexOf(a.heading) - fixedOrder.indexOf(b.heading))
  // "units" says nothing: a count is shown as a bare number
  const unitText = (unit: string) => (unit === 'units' ? '' : ` ${unit}`)
  // An amount in the item's own unit put in plain terms, so it can be checked against what was used:
  // a share of a pack as grams or ml, a weight as pieces or servings when those are known
  const inWords = (itemId: string, amount: number): string => {
    const item = inventory.find(candidate => candidate.id === itemId)
    if (!item || !(amount > 0)) return ''
    const round1 = (value: number) => Math.round(value * 10) / 10
    const liquid = item.unit === 'ml' || item.unit === 'L' || item.unit_size_unit === 'ml'
    const measure = liquid ? 'ml' : 'g'
    let grams: number | null = null
    const parts: string[] = []
    if (item.unit === 'g' || item.unit === 'ml') grams = amount
    else if (item.unit === 'kg' || item.unit === 'L') { grams = amount * 1000; parts.push(`${Math.round(grams)} ${measure}`) }
    else if (item.unit_size && Number(item.unit_size) > 0) {
      grams = amount * Number(item.unit_size)
      parts.push(`${Math.round(grams)} ${measure}`)
      if (amount % 1 !== 0) parts.push(`${round1(amount)} of a ${Math.round(Number(item.unit_size))} ${measure} pack`)
    }
    if (grams != null && item.piece_grams && Number(item.piece_grams) > 0) parts.push(`about ${round1(grams / Number(item.piece_grams))} pieces`)
    else if (grams != null && item.serving_grams && Number(item.serving_grams) > 0) parts.push(`about ${round1(grams / Number(item.serving_grams))} servings of ${Math.round(Number(item.serving_grams))} ${measure}`)
    return parts.join(' · ')
  }
  // What the house holds, with the size of one when it is kept by count
  const haveInWords = (itemId: string, have: number, unit: string): string => {
    const item = inventory.find(candidate => candidate.id === itemId)
    const size = unit === 'units' && item?.unit_size && Number(item.unit_size) > 0
      ? ` (${Math.round(Number(item.unit_size))} ${item.unit_size_unit === 'ml' ? 'ml' : 'g'} each)`
      : ''
    return `have ${have}${unitText(unit)}${size}`
  }

  const lastClosed = closings[0]
    ? new Date(closings[0].closed_at).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })
    : null

  return (
    <div data-testid="close-day" ref={sectionRef}>
      <SectionHead label="Close the day" />
      <Rule />
      <div className="py-2">
        {!open && (
          <>
            <p style={{ fontSize: 13, color: 'var(--ink-dim)' }}>
              {done != null
                ? (done > 0 ? `Day closed: ${done} item${done === 1 ? '' : 's'} updated in the inventory.` : 'Day closed. Nothing needed taking out.')
                : lastClosed
                  ? `Already closed (${lastClosed}). Closing it again only takes out what was eaten or logged since then.`
                  : `Take what was eaten ${date === localToday() ? 'today' : 'that day'} out of the inventory. You check the list first.`}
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
                {lastClosed ? 'Nothing more to take out since the day was closed.' : 'Nothing planned or logged that day matches something in the inventory.'}
              </p>
            ) : (
              <div data-testid="close-day-lines">
              {groups.map(group => {
              // A meal whose amounts are all worked out is folded away: still there to open and change.
              // One with an amount to fill in, and what was added by hand, stays open
              const mealSlot = daySlots.find(slot => slot.meals?.name === group.heading)
              const cookedBefore = mealSlot ? sameMealBefore(weekSlots, mealSlot) : null
              const settled = group.heading !== CLOSE_DAY_GROUPS.alsoUsed && group.lines.every(line => line.amount > 0)
              return (
              <details key={group.heading} open={!settled || !!cookedBefore} style={{ marginBottom: 10 }} data-testid="close-day-group">
              <summary className="eyebrow" style={{ marginTop: 6, marginBottom: 2, cursor: 'pointer' }}>
                {group.heading}
                <span style={{ color: 'var(--ink-soft)', marginLeft: 8 }}>{group.lines.length} item{group.lines.length === 1 ? '' : 's'}{settled ? ' · all worked out' : ''}</span>
              </summary>
              {cookedBefore && weekStart && (
                <p data-testid="close-day-same-batch" style={{ fontSize: 13, color: 'var(--ink-dim)', margin: '2px 0 6px' }}>
                  {slotLabel(weekStart, cookedBefore.day_index, cookedBefore.slot_name)} was the same meal, and only that meal's share was counted for it. If one batch made both, leave these ticked so the rest comes out too.
                </p>
              )}
              <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8">
                {group.lines.map(line => {
                  const choice = choiceFor(line.key)
                  const set = (next: Partial<Choice>) => setChoices(current => ({ ...current, [line.key]: { ...choice, ...next } }))
                  return (
                    <li key={line.key} style={{ padding: '6px 0', borderBottom: '1px dashed var(--rule-softer)' }}>
                      <label className="flex items-start gap-2 cursor-pointer">
                        <input type="checkbox" className="mt-1" checked={choice.ticked} onChange={() => set({ ticked: !choice.ticked })} aria-label={`Take ${line.itemName} out of the inventory`} />
                        <span className="flex-1 min-w-0">
                          <span style={{ fontSize: 14 }}>{line.itemName}</span>
                          <span className="block" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                            {[...line.why, haveInWords(line.itemId, line.have, line.unit)].join(' · ')}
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
                        <span className="mono" style={{ fontSize: 11, color: 'var(--ink-dim)' }}>{unitText(line.unit).trim()}</span>
                      </div>
                      {inWords(line.itemId, Number(choice.amount)) && (
                        <p data-testid="close-day-in-words" style={{ fontSize: 12, color: 'var(--ink-dim)', paddingLeft: 24, marginTop: 2 }}>= {inWords(line.itemId, Number(choice.amount))}</p>
                      )}
                    </li>
                  )
                })}
              </ul>
              </details>
              )})}
              </div>
            )}
            <div className="mt-3" data-testid="close-day-also-used">
              <p style={{ fontSize: 12, color: 'var(--ink-soft)' }}>Something else got used that nobody logged? Add it here: it comes out of the inventory without going on anyone's journal.</p>
              <div className="flex items-center gap-2 flex-wrap mt-1">
                <SuggestInput
                  value={alsoUsedText}
                  onValueChange={setAlsoUsedText}
                  options={stock.map(item => item.food_name)}
                  onKeyDown={event => { if (event.key === 'Enter') addAlsoUsed() }}
                  placeholder="What was used…"
                  aria-label="Something else that was used"
                  wrapperClassName="flex-1 min-w-[150px] max-w-[360px]"
                  className="w-full"
                  style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '4px 6px', fontSize: 13, color: 'var(--ink)' }}
                />
                <button type="button" className="btn btn-sm" disabled={alsoUsedText.trim() === ''} onClick={addAlsoUsed}>Add to the list</button>
              </div>
            </div>
            <div className="flex gap-2 flex-wrap mt-3">
              <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={confirm}>
                {saving ? 'Updating…' : chosen.length === 0 ? 'Close the day, nothing to take out' : `Take ${new Set(chosen.map(({ line }) => line.itemId)).size} out and close the day`}
              </button>
              <button type="button" className="btn btn-sm" disabled={saving} onClick={() => setOpen(false)}>Not now</button>
            </div>
            {failed && <p role="alert" className="mt-2 text-xs text-red-600">Some items could not be updated. Check the Inventory, then try again.</p>}
            <p className="mt-2" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
              Spices and other jars with no weight are not listed. A meal already marked as cooked starts unticked.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
