import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useHousehold, useHouseholdMembers, useMemberProfiles } from '../hooks/useHousehold'
import { useFoodLogs, useBulkInsertFoodLogs, useUpdateFoodLog, useDeleteFoodLog } from '../hooks/useFoodLogs'
import type { InsertFoodLogParams } from '../hooks/useFoodLogs'
import { useNutritionTarget } from '../hooks/useNutritionTargets'
import { useMealPlan, useMealPlanSlots, usePlanWeekStart } from '../hooks/useMealPlan'
import { usePlanSnacks } from '../hooks/usePlanSnacks'
import { withoutHiddenSnacks } from '../utils/mealPlan'
import { useNutritionGaps } from '../hooks/useNutritionGaps'
import { usePlanExtras, useUpdatePlanExtra } from '../hooks/usePlanExtras'
import { startBy } from '../utils/startBy'
import { isCookedSlot, isOpenSlot, slotRecipeId } from '../utils/slotStates'
import { makeDayOf, planWeekday } from '../utils/prepAhead'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { MemberSelector } from '../components/plan/MemberSelector'
import { DailyLogList } from '../components/log/DailyLogList'
import { NutrientBreakdown } from '../components/log/NutrientBreakdown'
import { LogMealModal } from '../components/log/LogMealModal'
import { LogRecipePicker } from '../components/log/LogRecipePicker'
import { MealPhotoLog } from '../components/log/MealPhotoLog'
import { nextPlanDue } from '../utils/planReminder'
import { PortionStepper } from '../components/log/PortionStepper'
import { FoodSearchOverlay } from '../components/food/FoodSearchOverlay'
import {
  calcLogEntryNutrition,
  calcDayNutrition,
  MICRONUTRIENT_DISPLAY_ORDER,
  MICRONUTRIENT_LABELS,
  MICRONUTRIENT_UNITS,
} from '../utils/nutrition'
import { getUnloggedSlots } from '../utils/foodLogs'
import { InventorySummaryWidget } from '../components/inventory/InventorySummaryWidget'
import { LeftoverNudge } from '../components/inventory/LeftoverNudge'
import { ThawNotices } from '../components/plan/ThawNotices'
import { EaterDots } from '../components/plan/EaterDots'
import { LoggedRecipeAmounts } from '../components/log/LoggedRecipeAmounts'
import { changedTotals, useLoggedRecipe } from '../hooks/useLoggedRecipe'
import { loggedRecipeTotals, type IngredientGrams } from '../utils/loggedRecipe'
import { MealAmountStepper } from '../components/log/MealAmountStepper'
import { cookBreakdown, type PortionGroup } from '../utils/cookBreakdown'
import { sandwichSlices } from '../utils/cookScale'
import { convertQuantity, unitsForLog } from '../utils/portionUnits'
import { PrepAhead } from '../components/plan/PrepAhead'
import { RecipePeek } from '../components/plan/RecipePeek'
import { HouseFoodNutritionCard } from '../components/plan/HouseFoodNutrition'
import { SideName } from '../components/plan/SideAmount'
import { WeekSidesContext } from '../components/plan/weekSides'
import { GuestTag } from '../components/plan/GuestTag'
import { guestCount, guestIds } from '../utils/guests'
import { useSlotSkips, useSkipSlot, useRestoreSlot } from '../hooks/useSlotSkips'
import { CloseDay } from '../components/plan/CloseDay'
import { UnclosedDayCard } from '../components/plan/UnclosedDayCard'
import { MarkCooked } from '../components/plan/MarkCooked'
import { ManagedMembersLog } from '../components/log/ManagedMembersLog'
import { RateMealsCard } from '../components/feedback/RateMealsCard'
import { ChildReactionsCard } from '../components/feedback/ChildReactionsCard'
import { Nameplate, StoryHead, SectionHead, Folio, Rule } from '../components/editorial'
import type { FoodLog } from '../types/database'
import type { SlotWithMeal } from '../hooks/useMealPlan'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useMicrosShown } from '../utils/microsPref'
import { WaterLogger } from '../components/log/WaterLogger'
import { NewNotesFlag, NoteBoard } from '../components/household/NoteBoard'
import { usePortionShares, useSlotSides } from '../hooks/useSlotSides'
import { useRecipes, useRecipeInstructions } from '../hooks/useRecipes'
import { PlainExtraTitle } from '../components/plan/AlsoMaking'
import { cookServingsSet, mealPerServing } from '../utils/planPortions'

function todayString(): string {
  const now = new Date()
  // The household's own date, not UTC's: in the evening UTC is already on tomorrow
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function getDayIndex(dateStr: string, weekStart: string): number {
  const [dy, dm, dd] = dateStr.split('-').map(Number)
  const [wy, wm, wd] = weekStart.split('-').map(Number)
  const dateMs = Date.UTC(dy, dm - 1, dd)
  const weekMs = Date.UTC(wy, wm - 1, wd)
  return Math.round((dateMs - weekMs) / 86400000)
}

function formatDateLong(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  const day = date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })
  const dayN = date.getUTCDate()
  const month = date.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })
  const year = date.getUTCFullYear()
  return `${day} · ${dayN} ${month} ${year}`.toUpperCase()
}

interface NBarProps {
  label: string
  value: number
  target: number
  unit: string
}

function NBar({ label, value, target, unit }: NBarProps) {
  const pct = target > 0 ? Math.min(100, (value / target) * 100) : 0
  const tickPct = target > 0 ? Math.min(100, (target / target) * 100) : 100
  return (
    <div className="nbar">
      <span className="nlabel">{label}</span>
      <div className="ntrack">
        <div className="nfill" style={{ width: `${pct}%` }} />
        {target > 0 && <div className="ntick" style={{ left: `${tickPct}%` }} />}
      </div>
      <span className="nvals tnum">
        {Math.round(value).toLocaleString()}
        {target > 0 && <span className="of"> / {Math.round(target).toLocaleString()} {unit}</span>}
        {target === 0 && <span className="of"> {unit}</span>}
      </span>
    </div>
  )
}

// ─── Edit Log Modal (unchanged behaviour, lightly restyled) ────────────────────

interface EditLogModalProps {
  log: FoodLog
  /** The recipe of the planned meal this entry logs, when it is one. */
  recipeId?: string | null
  planId?: string
  cookScale?: number
  onClose: () => void
}

function EditLogModal({ log, recipeId, planId, cookScale, onClose }: EditLogModalProps) {
  const [servings, setServings] = useState(log.servings_logged)
  // A food can be re-counted in another unit; a planned meal stays in servings
  const units = log.item_type === 'meal' ? null : unitsForLog(log)
  const loggedUnit = units?.find(candidate => candidate.description === log.serving_unit) ?? units?.[0]
  const [unit, setUnit] = useState(loggedUnit)
  // One of the chosen unit against one of the unit it was logged in
  const ratio = unit && loggedUnit ? unit.grams / loggedUnit.grams : 1
  const [isPrivate, setIsPrivate] = useState(log.is_private)
  const [ateOut, setAteOut] = useState(!!log.ate_out)

  // One ingredient of a recipe meal eaten in another amount than the servings give
  const [changed, setChanged] = useState<IngredientGrams>(log.ingredient_grams ?? {})
  const logged = useLoggedRecipe(recipeId, planId, cookScale)
  const eaten = changedTotals(logged, servings, changed)
  // Changes taken back off: the entry returns to the recipe's own values
  const restored = !eaten && log.ingredient_grams && logged ? loggedRecipeTotals(logged.ingredients, servings / logged.recipeServings, {}) : null
  const mealTotals = eaten ?? restored
  const updateLog = useUpdateFoodLog()
  const deleteLog = useDeleteFoodLog()

  async function handleSave() {
    try {
      await updateLog.mutateAsync({
        id: log.id,
        servings_logged: servings,
        is_private: isPrivate,
        ...(ateOut !== !!log.ate_out ? { ate_out: ateOut } : {}),
        ...(mealTotals && servings > 0
          ? {
              calories_per_serving: mealTotals.calories / servings,
              protein_per_serving: mealTotals.protein / servings,
              fat_per_serving: mealTotals.fat / servings,
              carbs_per_serving: mealTotals.carbs / servings,
              ingredient_grams: Object.keys(changed).length > 0 ? changed : null,
            }
          : {}),
        ...(unit && loggedUnit && unit.description !== loggedUnit.description
          ? {
              calories_per_serving: log.calories_per_serving * ratio,
              protein_per_serving: log.protein_per_serving * ratio,
              fat_per_serving: log.fat_per_serving * ratio,
              carbs_per_serving: log.carbs_per_serving * ratio,
              micronutrients: Object.fromEntries(Object.entries(log.micronutrients ?? {}).map(([key, value]) => [key, value * ratio])),
              serving_unit: unit.description,
              serving_grams: unit.grams,
              serving_is_liquid: !!log.serving_is_liquid || ['tsp', 'tbsp', 'cup', 'fl oz', 'ml', 'L'].includes(unit.description),
            }
          : {}),
      })
      onClose()
    } catch {
      // surfaced via updateLog.isError
    }
  }

  async function handleDelete() {
    try {
      await deleteLog.mutateAsync(log.id)
      onClose()
    } catch {
      // surfaced via deleteLog.isError
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-paper-2 w-full max-w-md p-5" style={{ border: '1.5px solid var(--rule-c)' }}>
        <div className="flex items-start justify-between mb-4">
          <div>
            <div className="kicker mono" style={{ color: 'var(--tomato)', fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase' }}>Edit entry</div>
            <h2 className="serif" style={{ fontSize: 22, marginTop: 4 }}>{log.item_name}</h2>
            {log.item_brand && <p style={{ fontSize: 13, color: 'var(--ink-dim)' }}>{log.item_brand}</p>}
            {log.slot_name && <p className="mono" style={{ fontSize: 10, color: 'var(--ink-soft)', letterSpacing: '0.14em', textTransform: 'uppercase', marginTop: 4 }}>{log.slot_name}</p>}
          </div>
          <button onClick={onClose} className="btn btn-ghost btn-sm" aria-label="Close">×</button>
        </div>

        <div className="grid grid-cols-4 gap-2 mb-4 py-3" style={{ borderTop: '1px dashed var(--rule-soft)', borderBottom: '1px dashed var(--rule-soft)' }}>
          <div className="text-center">
            <p className="mono" style={{ fontSize: 9, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>Cal</p>
            <p className="serif tnum" style={{ fontSize: 18, fontStyle: 'italic' }}>{Math.round(mealTotals ? mealTotals.calories : log.calories_per_serving * ratio * servings)}</p>
          </div>
          <div className="text-center">
            <p className="mono" style={{ fontSize: 9, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>Pro</p>
            <p className="serif tnum" style={{ fontSize: 18, fontStyle: 'italic' }}>{(mealTotals ? mealTotals.protein : log.protein_per_serving * ratio * servings).toFixed(1)}g</p>
          </div>
          <div className="text-center">
            <p className="mono" style={{ fontSize: 9, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>Carb</p>
            <p className="serif tnum" style={{ fontSize: 18, fontStyle: 'italic' }}>{(mealTotals ? mealTotals.carbs : log.carbs_per_serving * ratio * servings).toFixed(1)}g</p>
          </div>
          <div className="text-center">
            <p className="mono" style={{ fontSize: 9, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>Fat</p>
            <p className="serif tnum" style={{ fontSize: 18, fontStyle: 'italic' }}>{(mealTotals ? mealTotals.fat : log.fat_per_serving * ratio * servings).toFixed(1)}g</p>
          </div>
        </div>

        <div className="mb-4">
          <p className="mono" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--butter)', marginBottom: 8 }}>{units || recipeId ? 'Amount' : 'Servings'}</p>
          {recipeId && !units ? (
            <MealAmountStepper recipeId={recipeId} cookScale={cookScale} servings={servings} onChange={setServings} />
          ) : (
          <PortionStepper
            value={servings}
            onChange={setServings}
            units={units ?? undefined}
            selectedUnit={unit}
            onUnitChange={next => { if (unit) setServings(convertQuantity(servings, unit, next)); setUnit(next) }}
          />
          )}
        </div>

        {recipeId && <LoggedRecipeAmounts recipeId={recipeId} planId={planId} servings={servings} cookScale={cookScale} changed={changed} onChange={setChanged} />}

        <label className="flex items-center gap-2 mb-5 cursor-pointer">
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={e => setIsPrivate(e.target.checked)}
            className="accent-primary"
          />
          <span className="text-sm text-text/70">Mark as private</span>
        </label>

        {/* A planned meal is the plan's to take out; anything else can be marked eaten away from the house */}
        {log.item_type !== 'meal' && log.item_type !== 'side' && (
          <label className="flex items-center gap-2 -mt-3 mb-5 cursor-pointer">
            <input
              type="checkbox"
              checked={ateOut}
              onChange={e => setAteOut(e.target.checked)}
              className="accent-primary"
            />
            <span className="text-sm text-text/70">Ate out: nothing comes out of the inventory</span>
          </label>
        )}

        {(updateLog.isError || deleteLog.isError) && (
          <p className="text-sm text-red-500 mb-3">Operation failed. Please try again.</p>
        )}

        <div className="flex gap-2 flex-wrap">
          <button onClick={handleDelete} disabled={deleteLog.isPending} className="btn btn-sm" style={{ color: 'var(--tomato)', borderColor: 'var(--tomato)' }}>Delete</button>
          <button onClick={onClose} className="btn btn-sm">Cancel</button>
          <button onClick={handleSave} disabled={updateLog.isPending} className="btn btn-primary btn-sm" style={{ flex: 1, justifyContent: 'center' }}>
            {updateLog.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── HomePage ─────────────────────────────────────────────────────────────────

// The day kept over a refresh is restored once per page load: a later visit to the page starts on today
let keptDayRestored = false

export function HomePage() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const isOnline = useOnlineStatus()

  const householdId = membership?.household_id

  // The day being looked at is kept over a refresh, for the rest of the day it was chosen on:
  // the next morning the page opens on today again. Coming to the page from
  // the Today tab, or back to the app on a new day, opens on today.
  const [selectedDate, setSelectedDate] = useState(() => {
    if (keptDayRestored) return todayString()
    keptDayRestored = true
    try {
      const kept = JSON.parse(sessionStorage.getItem('today-day') ?? 'null') as { date?: string; chosenOn?: string } | null
      if (kept?.chosenOn === todayString() && typeof kept.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(kept.date)) return kept.date
    } catch {
      // nothing kept
    }
    return todayString()
  })
  useEffect(() => {
    try {
      sessionStorage.setItem('today-day', JSON.stringify({ date: selectedDate, chosenOn: todayString() }))
    } catch {
      // not kept (private window)
    }
  }, [selectedDate])
  // A day gone to from "Yesterday isn't closed yet": its closing list opens by itself
  const [closingDate, setClosingDate] = useState<string | null>(null)
  if (closingDate && closingDate !== selectedDate) setClosingDate(null)
  const location = useLocation()
  const firstLocation = useRef(location.key)
  useEffect(() => {
    // The Today tab tapped again while on another day
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the Today tab tapped again: compared with the first visit, kept in a ref
    if (location.key !== firstLocation.current) setSelectedDate(todayString())
  }, [location.key])
  const chosenOn = useRef(todayString())
  useEffect(() => { chosenOn.current = todayString() }, [selectedDate])
  useEffect(() => {
    // An app left open overnight shows the new day when it is opened again
    const onShow = () => {
      if (document.visibilityState === 'visible' && chosenOn.current !== todayString()) setSelectedDate(todayString())
    }
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [])
  const [selectedMemberId, setSelectedMemberId] = useState<string>(session?.user.id ?? '')
  const [selectedMemberType, setSelectedMemberType] = useState<'user' | 'profile'>('user')

  const [logMealSlot, setLogMealSlot] = useState<SlotWithMeal | null>(null)
  const [editLog, setEditLog] = useState<FoodLog | null>(null)
  const [searchOverlayOpen, setSearchOverlayOpen] = useState(false)
  const [recipePickerOpen, setRecipePickerOpen] = useState(false)
  const [photoLogOpen, setPhotoLogOpen] = useState(false)
  // A planned meal someone had something else in place of: logged in that meal's name
  const [insteadOfSlot, setInsteadOfSlot] = useState<SlotWithMeal | null>(null)
  const [showMicroDetail, setShowMicroDetail] = useState(false)
  // Micronutrients are off unless turned on in Settings
  const microsOn = useMicrosShown()

  const weekStart = usePlanWeekStart(selectedDate)

  const { data: allLogs = [], isPending: logsLoading } = useFoodLogs(householdId, selectedDate, selectedMemberId, selectedMemberType)
  // Water is kept as a log entry of its own kind: counted by the water row, not listed with the food
  const logs = useMemo(() => allLogs.filter(log => log.item_type !== 'water'), [allLogs])
  const waterLog = allLogs.find(log => log.item_type === 'water')
  const { data: target = null, isPending: targetLoading } = useNutritionTarget(householdId, selectedMemberId, selectedMemberType)
  const { data: mealPlan, isPending: planLoading } = useMealPlan(weekStart)
  const { data: weekSlots, isPending: slotsPending } = useMealPlanSlots(mealPlan?.id)
  // With snacks off the plan (households.plan_snacks) Today has no Snacks slot
  const { planSnacks } = usePlanSnacks()
  const allSlots = useMemo(() => withoutHiddenSnacks(weekSlots ?? [], planSnacks), [weekSlots, planSnacks])
  // Still being read: the page shows grey shapes where the log and the meals will be, so nothing pops in
  const planIsLoading = planLoading || (!!mealPlan?.id && slotsPending)
  const logIsLoading = logsLoading || planIsLoading
  // The week after, for looking ahead from the last days of this one: its
  // meals join this week's as days 7 to 13, so "tomorrow" on the week's last
  // day is next week's first
  const nextWeekStart = (() => {
    const date = new Date(weekStart + 'T00:00:00Z')
    date.setUTCDate(date.getUTCDate() + 7)
    return date.toISOString().slice(0, 10)
  })()
  const { data: nextPlan } = useMealPlan(nextWeekStart)
  const { data: nextWeekRows } = useMealPlanSlots(nextPlan?.id)
  const nextWeekSlots = useMemo(() => withoutHiddenSnacks(nextWeekRows ?? [], planSnacks), [nextWeekRows, planSnacks])
  const aheadSlots = useMemo(
    // Next week's days follow this week's; a day chosen to make a meal on moves with them (L-154)
    () => [...allSlots, ...nextWeekSlots.map(slot => ({ ...slot, day_index: slot.day_index + 7, make_on_day: slot.make_on_day != null ? slot.make_on_day + 7 : slot.make_on_day }))],
    [allSlots, nextWeekSlots],
  )

  // Today's week and the one after, whatever day the page shows: how far the plans run
  const currentWeekStart = usePlanWeekStart(todayString())
  const followingWeekStart = (() => {
    const date = new Date(currentWeekStart + 'T00:00:00Z')
    date.setUTCDate(date.getUTCDate() + 7)
    return date.toISOString().slice(0, 10)
  })()
  const { data: currentPlan, isFetched: currentPlanRead } = useMealPlan(currentWeekStart)
  const { data: currentWeekSlots = [] } = useMealPlanSlots(currentPlan?.id)
  const { data: followingPlan, isFetched: followingPlanRead } = useMealPlan(followingWeekStart)
  const { data: followingWeekSlots = [] } = useMealPlanSlots(followingPlan?.id)

  const bulkInsert = useBulkInsertFoodLogs()
  const deleteLog = useDeleteFoodLog()

  const totals = calcDayNutrition(logs.map(calcLogEntryNutrition))

  const microTotals = MICRONUTRIENT_DISPLAY_ORDER.reduce((acc, key) => {
    acc[key] = logs.reduce((sum, log) =>
      sum + ((log.micronutrients?.[key] ?? 0) * log.servings_logged), 0)
    return acc
  }, {} as Record<string, number>)

  const hasIncompleteMicroData = logs.length > 0 && logs.some(log =>
    Object.keys(log.micronutrients ?? {}).length === 0
  )

  const dayIndex = getDayIndex(selectedDate, weekStart)
  const daySlots = allSlots.filter(s => s.day_index === dayIndex && s.meal_id != null)
  // Planned meals put away for the day (nobody had the fig bars): off this journal's list, the plan untouched
  const { data: slotSkips = [] } = useSlotSkips(selectedDate)
  const skipSlot = useSkipSlot()
  const restoreSlot = useRestoreSlot()
  const skipsOf = (slotId: string) => slotSkips.filter(skip => skip.slot_id === slotId && (skip.member_id === null || skip.member_id === selectedMemberId))
  // Who eats each planned meal, by schedules, meals out and servings set to 0 (as on the Plan page)
  const { cookScaleBySlotId, plannedCookScaleBySlotId, eatersBySlotId, guestsBySlotId, guestsByMeal } = useNutritionGaps(mealPlan?.id, weekStart)
  // Meals this journal is not down for go straight to "Not eaten", until brought back here
  const [broughtBackSlotIds, setBroughtBackSlotIds] = useState<string[]>([])
  const notDownFor = (slotId: string) => {
    if (broughtBackSlotIds.includes(slotId)) return false
    const eaters = eatersBySlotId.get(slotId)
    if (!eaters) return false
    const eater = eaters.find(member => member.memberId === selectedMemberId)
    return !eater || eater.servings <= 0
  }
  const notLoggedSlots = getUnloggedSlots(daySlots, logs)
  const isPutAway = (slotId: string) => skipsOf(slotId).length > 0 || notDownFor(slotId)
  const unloggedSlots = notLoggedSlots.filter(slot => !isPutAway(slot.id))
  const skippedSlots = notLoggedSlots.filter(slot => isPutAway(slot.id))
  const bringBack = (slot: { id: string }) => {
    const skipIds = skipsOf(slot.id).map(skip => skip.id)
    if (skipIds.length > 0) restoreSlot.mutate(skipIds)
    setBroughtBackSlotIds(current => [...current, slot.id])
  }

  // Tonight — find dinner-ish slot for selected day, prefer Dinner > Supper > Lunch.
  // A dinner left open to decide on the day is tonight's meal too, with no recipe.
  const openDinner = allSlots.find(s => s.day_index === dayIndex && /dinner|supper/i.test(s.slot_name) && isOpenSlot(s))
  // On today's page the headline is the next meal still to come (breakfast in
  // the morning, dinner by the evening), by the household's cut-off hours
  const mealOverHours: Record<string, number> = { Breakfast: 10, Lunch: 14, Dinner: 20 }
  for (const [name, hour] of Object.entries((membership?.households?.meal_cutoff_hours ?? {}) as Record<string, unknown>)) {
    if (typeof hour === 'number') mealOverHours[name] = hour
  }
  // Recipes recorded as cooked on the day (Mark as cooked, or cook mode): those meals are done
  const { data: cookRows = [] } = useQuery({
    queryKey: ['cooked-on', householdId, selectedDate, 'recent'],
    queryFn: async (): Promise<{ recipe_id: string; log_date: string; slot_ids: string[] | null }[]> => {
      const from = new Date(selectedDate + 'T00:00:00Z')
      from.setUTCDate(from.getUTCDate() - 2)
      const { data, error } = await supabase
        .from('spend_logs')
        .select('recipe_id, log_date, slot_ids' as 'recipe_id, log_date')
        .eq('household_id', householdId!)
        .gte('log_date', from.toISOString().slice(0, 10))
        .lte('log_date', selectedDate)
        .eq('source', 'cook')
        .not('recipe_id', 'is', null)
      if (error) throw error
      return (data ?? []).map(row => ({ recipe_id: row.recipe_id!, log_date: row.log_date, slot_ids: (row as { slot_ids?: string[] | null }).slot_ids ?? null }))
    },
    enabled: !!householdId,
  })
  const { data: allRecipes = [] } = useRecipes()
  // The cookbook list carries no steps; a long cook's start time needs those of the planned recipes
  const plannedRecipeIds = useMemo(
    () => aheadSlots.map(slot => slotRecipeId(slot)).filter((id): id is string => !!id),
    [aheadSlots],
  )
  const { data: instructionsByRecipe } = useRecipeInstructions(plannedRecipeIds)
  // The date a recipe was cooked for the day shown: that day, or one of the two evenings
  // before when it is made ahead (the recipe says so, or the plan does for that meal or side)
  // A cook that names the planned meals it was for counts only for those; one that names none counts for any
  const cookFor = (row: (typeof cookRows)[number], recipeId: string, slotId?: string) =>
    row.recipe_id === recipeId && (!slotId || !row.slot_ids?.length || row.slot_ids.includes(slotId))
  const cookedDate = (recipeId: string, madeAhead: boolean, slotId?: string): string | null => {
    if (cookRows.some(row => cookFor(row, recipeId, slotId) && row.log_date === selectedDate)) return selectedDate
    if (!madeAhead) return null
    return cookRows.filter(row => cookFor(row, recipeId, slotId)).map(row => row.log_date).sort().at(-1) ?? null
  }
  const recipeMadeAhead = (recipeId: string) => allRecipes.some(recipe => recipe.id === recipeId && recipe.prep_ahead && recipe.prep_ahead_kind !== 'start')
  const cookedOn = (slot: (typeof allSlots)[number]): string | null => {
    const recipeId = slotRecipeId(slot)
    return recipeId && isCookedSlot(slot) ? cookedDate(recipeId, !!slot.make_day_before || recipeMadeAhead(recipeId), slot.id) : null
  }
  const isCookedAlready = (slot: (typeof allSlots)[number]) => cookedOn(slot) !== null
  const weekdayOf = (date: string) => new Date(date + 'T00:00:00Z').toLocaleDateString('en-CA', { weekday: 'long', timeZone: 'UTC' })
  const nextUpSlot = selectedDate === todayString()
    // A meal already logged or put away for the day is past, whatever the hour
    ? [...daySlots].sort((a, b) => a.slot_order - b.slot_order).find(s => s.slot_name in mealOverHours && new Date().getHours() < mealOverHours[s.slot_name] && !isCookedAlready(s) && unloggedSlots.some(open => open.id === s.id))
    : undefined
  // With nothing still ahead today, the evening's meal heads the page, unless it is cooked: then it is listed with what is cooked
  const eveningSlot = openDinner
    ?? daySlots.find(s => /dinner|supper/i.test(s.slot_name))
    ?? daySlots.find(s => /lunch/i.test(s.slot_name))
    ?? daySlots[0]
    ?? null
  const tonightSlot = nextUpSlot ?? (eveningSlot && isCookedAlready(eveningSlot) ? null : eveningSlot)
  // Cook Mode deducts the plan's "Make xN" for tonight's meal, as from the Plan page
  const { data: mealSides = [] } = useSlotSides(mealPlan?.id)
  const shares = usePortionShares()
  // The day's sides this journal has and has not logged yet (fries with the nuggets), each with its own + in the log
  const unloggedSides = daySlots
    .filter(slot => skipsOf(slot.id).length === 0)
    .flatMap(slot => mealSides
      .filter(side => side.plan_id === slot.plan_id && side.day_index === slot.day_index && side.slot_name === slot.slot_name && !(side.not_for ?? []).includes(selectedMemberId))
      .filter(side => !logs.some(log => log.item_type === 'side' && log.slot_name === side.slot_name && log.item_name === side.description)))
  const { cookScaleBySlotId: nextWeekScales, plannedCookScaleBySlotId: nextWeekPlannedScales, guestsBySlotId: nextWeekGuests } = useNutritionGaps(nextPlan?.id, nextWeekStart)
  // The guests at this week's meals and next week's
  const aheadGuests = useMemo(() => new Map([...(guestsBySlotId ?? []), ...(nextWeekGuests ?? [])]), [guestsBySlotId, nextWeekGuests])
  // How much of each recipe is cooked, for this week's meals and next week's
  const aheadScales = useMemo(() => new Map([...cookScaleBySlotId, ...nextWeekScales]), [cookScaleBySlotId, nextWeekScales])
  // The same as the plan works it out, before servings set by hand on a meal's card
  const aheadPlannedScales = useMemo(() => new Map([...(plannedCookScaleBySlotId ?? []), ...(nextWeekPlannedScales ?? [])]), [plannedCookScaleBySlotId, nextWeekPlannedScales])
  // A meal's name opens its recipe over the page, as "view recipe" does on the Plan page
  const navigate = useNavigate()
  const [peekRecipeId, setPeekRecipeId] = useState<string | null>(null)
  // For a recipe that is not a planned meal (something also being made, a side): how much is made
  const [peekScale, setPeekScale] = useState<number | undefined>(undefined)
  // A planned meal's card is worked out afresh from the plan each time, so a servings
  // change made on it shows at once, and the card knows which meal the slot has
  const [peekMealSlotId, setPeekMealSlotId] = useState<string | null>(null)
  const [houseFoodSlotId, setHouseFoodSlotId] = useState<string | null>(null)
  const peekMealSlot = peekMealSlotId ? aheadSlots.find(slot => slot.id === peekMealSlotId) : undefined
  const houseFoodSlot = houseFoodSlotId ? allSlots.find(slot => slot.id === houseFoodSlotId) : undefined
  const houseFoodSlotItem = houseFoodSlot?.meals?.meal_items.find(item => item.item_id?.startsWith('ready:'))
  const peekBreakdown = peekMealSlot ? cookBreakdown(peekMealSlot, aheadSlots, eatersBySlotId, weekStart, aheadGuests) : null
  const peekCooked = peekBreakdown?.cooked
  const peekPortions: PortionGroup[] = peekBreakdown?.groups ?? []
  const peekSlot = peekCooked && isCookedSlot(peekCooked) ? peekCooked : null
  const peekCookScale = peekCooked ? aheadScales.get(peekCooked.id) : peekScale
  const peekPlannedScale = peekCooked ? aheadPlannedScales.get(peekCooked.id) : undefined
  const mealTitle = (slot: (typeof allSlots)[number], fallback = '—') => {
    const recipeId = slotRecipeId(slot)
    const name = slot.meals?.name ?? fallback
    // A ready meal or snack from the house: its card, with the amount to use
    if (!recipeId && slot.meals?.meal_items.some(item => item.item_id?.startsWith('ready:'))) {
      return (
        <button
          type="button"
          onClick={() => setHouseFoodSlotId(slot.id)}
          aria-label={`View ${name}`}
          style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit', letterSpacing: 'inherit', lineHeight: 'inherit', textAlign: 'left', cursor: 'pointer' }}
        >
          {name}
        </button>
      )
    }
    if (!recipeId) return name
    return (
      <button
        type="button"
        onClick={() => {
          // The whole cook: this meal and the meals that eat its leftovers (worked out above)
          setPeekScale(undefined)
          setPeekMealSlotId(slot.id)
          setPeekRecipeId(recipeId)
        }}
        aria-label={`View recipe for ${name}`}
        style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit', letterSpacing: 'inherit', lineHeight: 'inherit', textAlign: 'left', cursor: 'pointer' }}
      >
        {name}
      </button>
    )
  }

  const cookLinkFor = (slot: (typeof allSlots)[number]) => {
    const scale = cookScaleBySlotId.get(slot.id)
    const freezer = isCookedSlot(slot) ? slot.freezer_portions ?? 0 : 0
    return `/cook/${slot.meal_id}?slotId=${slot.id}${scale ? `&scale=${scale.toFixed(2)}` : ''}${freezer > 0 ? `&freezer=${freezer}` : ''}`
  }
  const tonightCookLink = tonightSlot ? cookLinkFor(tonightSlot) : ''
  // How many times the plan makes the recipe a meal eats, cooked at that meal or as leftovers of an earlier one
  const cookScaleOf = (slot: (typeof allSlots)[number] | undefined) =>
    slot ? aheadScales.get(cookBreakdown(slot, aheadSlots, eatersBySlotId, weekStart).cooked.id) : undefined
  // Who is eating a meal (the bubbles of the Plan page) and how much to make:
  // how many times the recipe for a cooked meal, how many servings for a
  // ready meal or leftovers
  const whoAndHowMuch = (slot: (typeof allSlots)[number]) => {
    const who = eatersAndAmount(slot)
    const sides = withTheMeal(slot)
    const start = startLine(slot)
    return who || sides || start ? <>{start}{who}{sides}</> : null
  }
  // A long cook (a slow cooker) to start in good time for its meal
  const startLine = (slot: (typeof allSlots)[number]) => {
    const recipeId = slotRecipeId(slot)
    if (!recipeId || !isCookedSlot(slot) || slot.make_day_before || isCookedAlready(slot)) return null
    const when = startBy(instructionsByRecipe?.[recipeId], slot.slot_name)
    if (!when) return null
    const hours = Math.floor(when.totalMinutes / 60)
    const minutes = when.totalMinutes % 60
    return (
      <div data-testid="start-by" style={{ marginTop: 6, fontSize: 13, color: 'var(--tomato)' }}>
        Start by {when.start}: about {hours} h{minutes > 0 ? ` ${minutes} min` : ''} in all, for {slot.slot_name.toLowerCase()} at {when.eatAt}
      </div>
    )
  }
  // What was added to the meal (a protein shake), with the people having it
  const withTheMeal = (slot: (typeof allSlots)[number]) => {
    const sides = mealSides.filter(side => side.plan_id === slot.plan_id && side.day_index === slot.day_index && side.slot_name === slot.slot_name)
    if (sides.length === 0) return null
    const eaters = eatersBySlotId.get(slot.id) ?? []
    return sides.map(side => (
      <div key={side.id} className="flex items-center gap-2 flex-wrap" data-testid="today-side" style={{ marginTop: 6, fontSize: 13 }}>
        <span>+ <SideName side={side} eaterIds={eaters.map(eater => eater.memberId)} /></span>
        <EaterDots eaters={eaters.filter(eater => !(side.not_for ?? []).includes(eater.memberId)).map(eater => ({ id: eater.memberId, name: eater.memberName }))} />
      </div>
    ))
  }
  const eatersAndAmount = (slot: (typeof allSlots)[number]) => {
    // Cooked already: nothing left to make
    if (isCookedAlready(slot)) return null
    const eaters = eatersBySlotId.get(slot.id) ?? []
    const scale = cookScaleBySlotId.get(slot.id)
    // A ready meal: servings set by hand for the whole meal, or everyone's added up
    const servingsInAll = cookServingsSet(slot) ?? eaters.reduce((sum, eater) => sum + eater.servings, aheadGuests.get(slot.id)?.servings ?? 0)
    const amount = scale != null
      ? (Math.abs(scale - 1) < 0.05 ? 'Make the recipe once' : `Make the recipe ×${Math.round(scale * 10) / 10}`)
      : eaters.length > 0
        ? `${Math.round(servingsInAll * 10) / 10} servings in all`
        : null
    if (eaters.length === 0 && !amount && !aheadGuests.has(slot.id)) return null
    // A food from the house (frozen waffles): each person's servings, tapped to change them on its card
    const houseFood = !slotRecipeId(slot) && !!slot.meals?.meal_items.some(item => item.item_id?.startsWith('ready:'))
    const each = eaters.map(eater => `${eater.memberName} ${Math.round(eater.servings * 100) / 100}`).join(' · ')
    return (
      <>
        <div className="flex items-center gap-2 flex-wrap" data-testid="who-and-how-much" style={{ marginTop: 6 }}>
          <EaterDots eaters={eaters.map(eater => ({ id: eater.memberId, name: eater.memberName }))} />
          <GuestTag dayIndex={slot.day_index} slotName={slot.slot_name} style={{ fontSize: 12, color: 'var(--ink-soft)' }} />
          {amount && <span className="mono" style={{ fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>{amount}</span>}
        </div>
        {houseFood && eaters.length > 0 && (
          <button
            type="button"
            onClick={() => setHouseFoodSlotId(slot.id)}
            data-testid="servings-each"
            aria-label={`Change each person's servings of ${slot.meals?.name ?? 'this meal'}`}
            style={{ background: 'none', border: 0, padding: 0, marginTop: 4, font: 'inherit', fontSize: 13, color: 'var(--ink-soft)', textAlign: 'left', cursor: 'pointer' }}
          >
            Servings: {each} · <span style={{ textDecoration: 'underline' }}>change</span>
          </button>
        )}
      </>
    )
  }

  // A sandwich meal's bread: two slices each, one for a child, over everyone the cook feeds
  const breadSlicesOf = (slot: (typeof allSlots)[number]) => {
    const { cooked, groups } = cookBreakdown(slot, aheadSlots, eatersBySlotId, weekStart, aheadGuests)
    return sandwichSlices(slot.meals?.name, groups.flatMap(group => group.people), { scale: aheadScales.get(cooked.id), plannedScale: aheadPlannedScales.get(cooked.id) })
  }
  // Everyone a meal's cook feeds, the leftovers' eaters too: a dish of eggs is counted out for them
  const tableOf = (slot: (typeof allSlots)[number]) => cookBreakdown(slot, aheadSlots, eatersBySlotId, weekStart, aheadGuests).groups.flatMap(group => group.people)
  // Marking a meal cooked without cook mode: today's meals cooked from a recipe
  // A meal that eats the leftovers of an earlier one: nothing to cook. The day its batch was cooked, when that is on record
  const leftoversOf = (slot: (typeof allSlots)[number]) => {
    if (!slot.meal_id || isCookedSlot(slot) || !(slot.fill_source === 'leftover' || slot.leftover_of_day != null)) return null
    // Cooked the week before: the date is on the meal itself
    if (slot.cooked_on) return { cookedDate: slot.cooked_on <= todayString() ? slot.cooked_on : null }
    const source = cookBreakdown(slot, aheadSlots, eatersBySlotId, weekStart).cooked
    const recipeId = source.id !== slot.id ? slotRecipeId(source) : slotRecipeId(slot)
    const dates = recipeId ? cookRows.filter(row => cookFor(row, recipeId, source.id !== slot.id ? source.id : undefined)).map(row => row.log_date).sort() : []
    return { cookedDate: dates.at(-1) ?? null }
  }
  const markCookedFor = (slot: (typeof allSlots)[number]) => {
    const recipeId = slotRecipeId(slot)
    const leftovers = leftoversOf(slot)
    if (leftovers) {
      return (
        <p data-testid="cooked-earlier" style={{ fontSize: 12, color: 'var(--ink-dim)', marginTop: 6 }}>
          {leftovers.cookedDate ? `Leftovers: cooked on ${weekdayOf(leftovers.cookedDate)} ✓` : 'Leftovers: nothing to cook'}
        </p>
      )
    }
    if (!recipeId || !isCookedSlot(slot)) return null
    // Made on an evening before: said so, whichever day is shown
    const cooked = cookedOn(slot)
    if (cooked && cooked !== selectedDate) {
      return <p data-testid="cooked-earlier" style={{ fontSize: 12, color: 'var(--ink-dim)', marginTop: 6 }}>Cooked on {weekdayOf(cooked)} ✓</p>
    }
    if (selectedDate !== todayString()) return null
    return (
      <MarkCooked
        recipeId={recipeId}
        mealName={slot.meals?.name ?? 'this meal'}
        planId={mealPlan?.id}
        date={selectedDate}
        scale={cookScaleBySlotId.get(slot.id)}
        breadSlices={breadSlicesOf(slot)}
        eaters={tableOf(slot)}
        slotIds={[slot.id]}
      />
    )
  }
  // The day's other meals cooked from a recipe: any of them can be the one being cooked
  const otherCookSlots = daySlots.filter(slot => slot.id !== tonightSlot?.id && isCookedSlot(slot) && !!slotRecipeId(slot))
  // Still to cook first; what is cooked already goes to the end, set apart
  const stillToCook = otherCookSlots.filter(slot => !isCookedAlready(slot))
  const cookedAlready = otherCookSlots.filter(isCookedAlready)
  // Everything of tonight's is cooked: what comes tomorrow is the thing to read first
  // (a meal whose hour has gone by without being cooked does not hold it back)
  const tonightAllCooked = selectedDate === todayString() && !tonightSlot && cookedAlready.length > 0
    && stillToCook.every(slot => slot.slot_name in mealOverHours && new Date().getHours() >= mealOverHours[slot.slot_name])
  // The day's foods from the house (frozen waffles): nothing to cook, but who has how much
  const readySlots = daySlots.filter(slot => slot.id !== tonightSlot?.id && !!slot.meal_id && !slotRecipeId(slot) && !!slot.meals?.meal_items.some(item => item.item_id?.startsWith('ready:')))
  const otherCooking = (otherCookSlots.length > 0 || readySlots.length > 0) && (
    <div className="py-2" data-testid="other-cooking">
      {readySlots.length > 0 && <div className="eyebrow" style={{ marginBottom: 4 }}>Ready to serve</div>}
      {readySlots.map(slot => (
        <div key={slot.id} data-testid="ready-to-serve" style={{ padding: '4px 0', marginBottom: 6 }}>
          <span style={{ fontSize: 14 }}>
            <span className="mono" style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--ink-dim)', marginRight: 6 }}>{slot.slot_name}</span>
            {mealTitle(slot)}
          </span>
          <div>{whoAndHowMuch(slot)}</div>
        </div>
      ))}
      {stillToCook.length > 0 && <div className="eyebrow" style={{ marginBottom: 4 }}>Or cook</div>}
      {stillToCook.map(slot => (
        <div key={slot.id} className="flex items-baseline justify-between gap-3 flex-wrap" style={{ padding: '4px 0' }}>
          <span style={{ fontSize: 14 }}>
            <span className="mono" style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--ink-dim)', marginRight: 6 }}>{slot.slot_name}</span>
            {mealTitle(slot)}
          </span>
          {/* Who eats it and how much to make, then the two ways to say it is cooked, side by side */}
          <div style={{ flexBasis: '100%' }}>{whoAndHowMuch(slot)}</div>
          <div className="flex items-start gap-2 flex-wrap" style={{ flexBasis: '100%' }}>
            <Link to={cookLinkFor(slot)} className="btn btn-sm no-underline shrink-0" style={{ marginTop: 6 }} aria-label={`Cook ${slot.meals?.name}`}>Cook →</Link>
            {markCookedFor(slot)}
          </div>
        </div>
      ))}
      {cookedAlready.length > 0 && (
        <div data-testid="cooked-already" style={{ marginTop: stillToCook.length > 0 ? 10 : 0, paddingTop: stillToCook.length > 0 ? 8 : 0, borderTop: stillToCook.length > 0 ? '1px dashed var(--rule-soft)' : undefined }}>
          <div className="eyebrow" style={{ marginBottom: 4 }}>Cooked already</div>
          {cookedAlready.map(slot => (
            <div key={slot.id} style={{ padding: '4px 0' }}>
              <span style={{ fontSize: 14, color: 'var(--ink-dim)' }}>
                <span aria-hidden="true" style={{ color: 'var(--sage, var(--ink-dim))', marginRight: 6 }}>✓</span>
                <span className="mono" style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', marginRight: 6 }}>{slot.slot_name}</span>
                <span style={{ textDecoration: 'line-through' }}>{mealTitle(slot)}</span>
              </span>
              {markCookedFor(slot)}
            </div>
          ))}
        </div>
      )}
    </div>
  )

  // Logs every planned meal of the day not yet logged, in one go; beside the button that logs a single food
  const logAllButton = unloggedSlots.length > 0 && (
    <button type="button" onClick={handleLogAll} disabled={!isOnline || bulkInsert.isPending} className="btn btn-sm">
      {bulkInsert.isPending ? 'Logging…' : `Log all planned (${unloggedSlots.length})`}
    </button>
  )
  // The page goes forward only as far as there are plans (never short of today): where they stop is where it stops.
  // Counted from today's week and the next, whatever day is shown, and from the shown week and the one after it,
  // so the days ahead stay within reach from a past week and a third planned week is reached from the second
  const lastDayPlanned = (start: string, slots: { day_index: number; meal_id: string | null; is_placeholder: boolean }[]): string => {
    const lastIndex = Math.max(-1, ...slots.filter(slot => slot.meal_id != null || slot.is_placeholder).map(slot => slot.day_index))
    if (lastIndex < 0) return ''
    const date = new Date(start + 'T00:00:00Z')
    date.setUTCDate(date.getUTCDate() + lastIndex)
    return date.toISOString().slice(0, 10)
  }
  const lastPlannedDate = [
    todayString(),
    lastDayPlanned(weekStart, aheadSlots),
    lastDayPlanned(currentWeekStart, currentWeekSlots),
    lastDayPlanned(followingWeekStart, followingWeekSlots),
  ].sort().at(-1)!
  // Until the plans have been read there is no limit to show
  const plansRead = currentPlanRead && followingPlanRead
  const atPlansEnd = plansRead && selectedDate >= lastPlannedDate
  // The page can show another day: its headings say which
  const dayOffset = Math.round((new Date(selectedDate + 'T00:00:00Z').getTime() - new Date(todayString() + 'T00:00:00Z').getTime()) / 86400000)
  const weekdayName = new Date(selectedDate + 'T00:00:00Z').toLocaleDateString('en-CA', { weekday: 'long', timeZone: 'UTC' })
  const journalLabel = dayOffset === 0 ? "Today's log" : dayOffset === 1 ? "Tomorrow's log" : dayOffset === -1 ? "Yesterday's log" : `${weekdayName}'s log`
  const eveningLabel = dayOffset === 0 ? 'Tonight' : dayOffset === 1 ? 'Tomorrow night' : dayOffset === -1 ? 'Last night' : `${weekdayName} night`
  // The headline is called for what it is: "Next up" for a breakfast or lunch still to come
  const headlineLabel = dayOffset === 0 && tonightSlot && !/dinner|supper/i.test(tonightSlot.slot_name) ? 'Next up' : eveningLabel

  // From the day before this week's plan ends, while next week has none: a
  // reminder to make it, which opens the Plan on next week
  const daysLeft = plansRead && currentPlan ? nextPlanDue(todayString(), currentWeekStart, !!followingPlan, currentPlan.reminder_day ?? null) : null
  const planLastDay = new Date(currentWeekStart + 'T00:00:00Z')
  planLastDay.setUTCDate(planLastDay.getUTCDate() + 6)
  const planEnds = daysLeft === null ? null
    : daysLeft === 0 ? 'today'
    : daysLeft === 1 ? 'tomorrow'
    : `on ${planLastDay.toLocaleDateString('en-CA', { weekday: 'long', timeZone: 'UTC' })}`
  const nextPlanReminder = planEnds && (
    <div
      role="status"
      data-testid="next-plan-reminder"
      className="flex items-center justify-between gap-3 flex-wrap mt-3"
      style={{ border: '1.5px solid var(--rule-c)', padding: '8px 12px', background: 'var(--paper-2)' }}
    >
      <span style={{ fontSize: 14 }}>
        This week's plan ends {planEnds}, and next week has no plan yet.
      </span>
      <button
        type="button"
        className="btn btn-sm btn-primary"
        onClick={() => {
          try { localStorage.setItem('plan-chosen-week', followingWeekStart) } catch { /* the Plan opens on this week instead */ }
          navigate('/plan')
        }}
      >
        Make next week's plan
      </button>
    </div>
  )

  function handleMemberSelect(id: string, type: 'user' | 'profile') {
    setSelectedMemberId(id)
    setSelectedMemberType(type)
  }

  // What the children were given today, whoever logged it
  const managedLogSection = (
    <ManagedMembersLog date={selectedDate} shownMemberId={selectedMemberId} onLogFor={profileId => handleMemberSelect(profileId, 'profile')} onEdit={log => setEditLog(log)} />
  )

  const bone = (height: number, width: string = '100%') => (
    <div className="animate-pulse" aria-hidden="true" style={{ height, width, background: 'var(--paper-hi)', opacity: 0.7 }} />
  )
  const logSkeleton = (
    <div className="flex flex-col gap-2" role="status" aria-label="Loading the log" data-testid="log-skeleton">
      {bone(72)}{bone(72)}{bone(72)}
    </div>
  )
  const tonightSkeleton = (
    <div role="status" aria-label="Loading the plan" data-testid="tonight-skeleton">
      <SectionHead label={eveningLabel} />
      <Rule />
      <div className="py-3 flex flex-col gap-3">
        {bone(12, '30%')}{bone(28, '80%')}{bone(12, '45%')}{bone(34, '40%')}
      </div>
    </div>
  )

  // What has to be prepped the night before, for tomorrow and the day after
  const prepSection = (
    <PrepAhead slots={aheadSlots} weekStart={weekStart} dayIndex={dayIndex} isToday={dayOffset === 0} scaleBySlotId={aheadScales} renderMeal={slot => mealTitle(slot)}
      cookLink={(slot, scale) => `/cook/${slot.meal_id}?slotId=${slot.id}&scale=${scale.toFixed(2)}`}
      isMadeFor={(slotId, recipeId) => cookRows.some(row => row.log_date === selectedDate && cookFor(row, recipeId, slotId))}
      madeEarlier={slotId => cookRows.some(row => row.log_date < selectedDate && !!row.slot_ids?.includes(slotId))}
      renderMade={(slot, scale, startConfirming, slotIds) => (selectedDate === todayString() && slotRecipeId(slot)
        ? <MarkCooked recipeId={slotRecipeId(slot)!} mealName={slot.meals?.name ?? 'this meal'} planId={mealPlan?.id} date={selectedDate} scale={scale ?? aheadScales.get(slot.id)} startConfirming={startConfirming} slotIds={slotIds} eaters={tableOf(slot)} />
        : null)}
    />
  )

  // What the freezer has to give up for the meals of the next two days
  const thawSection = (
    <ThawNotices slots={aheadSlots} planId={mealPlan?.id} nextPlanId={nextPlan?.id} weekStart={weekStart} dayIndex={dayIndex} isToday={dayOffset === 0} scaleBySlotId={aheadScales} />
  )

  // Taking the day's food out of the inventory: today and days gone by, not days ahead
  const eaterCounts = new Map([...eatersBySlotId].map(([slotId, eaters]) => [slotId, eaters.length + guestCount(aheadGuests.get(slotId))] as const))
  const eaterIdsBySlotId = new Map([...eatersBySlotId].map(([slotId, eaters]) => [slotId, [...eaters.map(eater => eater.memberId), ...guestIds(aheadGuests.get(slotId))]] as [string, string[]]))
  const closeDaySection = dayOffset <= 0 && (
    <CloseDay
      key={selectedDate}
      startOpen={closingDate === selectedDate}
      date={selectedDate}
      daySlots={daySlots}
      weekSlots={allSlots}
      weekStart={weekStart}
      planId={mealPlan?.id}
      eatersBySlotId={eaterCounts}
      eaterIdsBySlotId={eaterIdsBySlotId}
      cookScaleBySlotId={cookScaleBySlotId}
      breadSlicesBySlotId={new Map(daySlots.flatMap(slot => { const slices = breadSlicesOf(slot); return slices != null ? [[slot.id, slices] as [string, number]] : [] }))}
      tableBySlotId={new Map(daySlots.map(slot => [slot.id, tableOf(slot)] as const))}
    />
  )

  // Once dinner time has passed, today's page also shows what tomorrow holds
  const savedCutoffs = membership?.households?.meal_cutoff_hours as Record<string, unknown> | null | undefined
  const dinnerOverHour = typeof savedCutoffs?.Dinner === 'number' ? savedCutoffs.Dinner : 20
  const tomorrowSlots = dayOffset === 0 && new Date().getHours() >= dinnerOverHour
    ? aheadSlots.filter(slot => slot.day_index === dayIndex + 1 && slot.meals).sort((a, b) => a.slot_order - b.slot_order)
    : []
  const tomorrowSection = tomorrowSlots.length > 0 && (
    <div data-testid="tomorrow-preview">
      <SectionHead label="Tomorrow" aux={`${tomorrowSlots.length}`} />
      <Rule />
      <div className="py-2">
        {tomorrowSlots.map(slot => (
          <div key={slot.id} className="flex items-baseline gap-2 flex-wrap" style={{ padding: '4px 0', fontSize: 14 }}>
            <span className="mono" style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--ink-dim)', minWidth: 70 }}>{slot.slot_name}</span>
            <span>{mealTitle(slot)}</span>
            {startLine(slot) && <div style={{ flexBasis: '100%', paddingLeft: 78 }}>{startLine(slot)}</div>}
          </div>
        ))}
      </div>
    </div>
  )

  // Cooking planned for the day that is not a meal ("Also making" on the Plan page)
  const { data: planExtras = [] } = usePlanExtras(mealPlan?.id)
  const updatePlanExtra = useUpdatePlanExtra()
  const dayExtras = planExtras.filter(extra => extra.day_index === dayIndex)
  // Sides cooked from a recipe: those of the day's meals, and those of tomorrow's meals marked as made the day before
  const { data: weekSides = [] } = useSlotSides(mealPlan?.id)
  const { data: nextWeekSides = [] } = useSlotSides(nextPlan?.id)
  const sidesToCook = [...weekSides, ...nextWeekSides.map(side => ({ ...side, day_index: side.day_index + 7, make_on_day: side.make_on_day != null ? side.make_on_day + 7 : side.make_on_day }))]
    // Made on its own day, the day before, or a day chosen earlier in the week
    .filter(side => !!side.recipe_id && makeDayOf(side) === dayIndex)
    .map(side => {
      // One serving for everyone eating the meal it goes with
      const meal = aheadSlots.find(slot => slot.day_index === side.day_index && slot.slot_name === side.slot_name)
      const eaters = meal ? (eatersBySlotId.get(meal.id) ?? []).filter(eater => !(side.not_for ?? []).includes(eater.memberId)).length + guestCount(aheadGuests.get(meal.id)) : 0
      const makes = allRecipes.find(recipe => recipe.id === side.recipe_id)?.servings ?? 0
      return {
        side,
        recipeId: side.recipe_id!,
        scale: eaters > 0 && makes > 0 ? eaters / makes : 1,
        forMeal: `${side.slot_name.toLowerCase()}${side.day_index === dayIndex ? '' : side.day_index === dayIndex + 1 ? ' tomorrow' : ` on ${planWeekday(weekStart, side.day_index)}`}`,
        cooked: cookedDate(side.recipe_id!, false),
      }
    })
  const alsoMakingSection = (dayExtras.length > 0 || sidesToCook.length > 0) && (
    <>
      <SectionHead label={selectedDate === todayString() ? 'Also making today' : 'Also making'} />
      <Rule />
      <div className="py-2">
        {dayExtras.map(extra => (
          <div key={extra.id} className="flex items-center gap-2 flex-wrap py-1" style={{ fontSize: 14 }}>
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={!!extra.made_at}
                onChange={e => updatePlanExtra.mutate({ id: extra.id, updates: { made_at: e.target.checked ? new Date().toISOString() : null } })}
                aria-label={`${extra.recipes?.name ?? extra.title ?? 'Recipe'} made`}
              />
              Made
            </label>
            {/* A plain thing to make (a veggie tray) has only its words and its tick; a recipe has the rest */}
            {(() => {
              const recipeId = extra.recipe_id
              if (!recipeId) return <PlainExtraTitle entry={extra} icons />
              return (
                <>
                  <span className={extra.made_at ? 'line-through' : undefined}>
                    <button
                      type="button"
                      onClick={() => { setPeekScale(extra.batches); setPeekMealSlotId(null); setPeekRecipeId(recipeId) }}
                      aria-label={`View recipe for ${extra.recipes?.name ?? 'Recipe'}`}
                      style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'var(--ink)', textDecoration: 'underline', cursor: 'pointer' }}
                    >
                      {extra.recipes?.name ?? 'Recipe'}
                    </button>{' '}
                    <span className="tnum">×{Number(extra.batches.toFixed(2))}</span>
                    {extra.note ? ` · ${extra.note}` : ''}
                  </span>
                  {/* Cooking it step by step, or marking it made (today: that takes its batches out of the inventory): side by side */}
                  <div className="flex items-start gap-2 flex-wrap" style={{ flexBasis: '100%' }}>
                    {!extra.made_at && (
                    <Link to={`/cook/${recipeId}?source=recipe&scale=${extra.batches}&extraId=${extra.id}`} className="btn btn-sm no-underline shrink-0" style={{ marginTop: 6 }} aria-label={`Cook ${extra.recipes?.name ?? 'recipe'}`}>Cook →</Link>
                    )}
                    {selectedDate === todayString() && (
                      <MarkCooked
                        recipeId={recipeId}
                        mealName={extra.recipes?.name ?? 'this recipe'}
                        planId={mealPlan?.id}
                        date={selectedDate}
                        scale={extra.batches}
                        onCooked={() => updatePlanExtra.mutate({ id: extra.id, updates: { made_at: new Date().toISOString() } })}
                        onUndone={() => updatePlanExtra.mutate({ id: extra.id, updates: { made_at: null } })}
                      />
                    )}
                  </div>
                </>
              )
            })()}
          </div>
        ))}
        {sidesToCook.map(({ side, recipeId, scale, forMeal, cooked }) => (
          <div key={side.id} className="flex items-center gap-2 flex-wrap py-1" style={{ fontSize: 14 }} data-testid="side-to-cook">
            <span className={cooked ? 'line-through' : undefined}>
              <button
                type="button"
                onClick={() => { setPeekScale(scale); setPeekMealSlotId(null); setPeekRecipeId(recipeId) }}
                aria-label={`View recipe for ${side.description}`}
                style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'var(--ink)', textDecoration: 'underline', cursor: 'pointer' }}
              >
                {side.description}
              </button>{' '}
              {Math.abs(scale - 1) >= 0.05 && <span className="tnum">×{Math.round(scale * 10) / 10}</span>}
              {` · side for ${forMeal}`}
            </span>
            <div className="flex items-start gap-2 flex-wrap" style={{ flexBasis: '100%' }}>
              {!cooked && (
                <Link to={`/cook/${recipeId}?source=recipe&scale=${scale.toFixed(2)}`} className="btn btn-sm no-underline shrink-0" style={{ marginTop: 6 }} aria-label={`Cook ${side.description}`}>Cook →</Link>
              )}
              {selectedDate === todayString() && (
                <MarkCooked recipeId={recipeId} mealName={side.description} planId={mealPlan?.id} date={selectedDate} scale={scale} />
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  )

  // The portion the plan gives the member whose journal is open, for a planned
  // meal: each person's share differs (a child's is smaller), so logging starts
  // from theirs and not from one flat serving
  const plannedPortionOf = (slot: SlotWithMeal) => {
    const eaters = eatersBySlotId.get(slot.id)
    if (!eaters) return undefined
    const eater = eaters.find(member => member.memberId === selectedMemberId)
    return eater ? { name: eater.memberName, servings: Math.round(eater.servings * 10) / 10 } : null
  }
  // A side's line, worded as its meal's: whose portion, how many servings, the calories
  const sidePortionText = (side: (typeof mealSides)[number]) => {
    const slot = daySlots.find(candidate => candidate.plan_id === side.plan_id && candidate.slot_name === side.slot_name)
    const name = slot ? plannedPortionOf(slot)?.name : undefined
    const each = Number(side.servings_each)
    const servings = side.inventory_item_id && each > 0 ? Math.round(each * 100) / 100 : 1
    const amount = `${servings} serving${servings === 1 ? '' : 's'} · ${Math.round(Number(side.calories) || 0)} kcal`
    return name ? `${name}'s portion: ${amount}` : amount
  }
  const plannedPortionText = (slot: SlotWithMeal) => {
    const portion = plannedPortionOf(slot)
    // The calories of that portion, from the meal as planned: what logging it as shown would count
    const perServing = slot.meals ? mealPerServing(slot.meals).calories : 0
    const calories = (servings: number) => (perServing > 0 ? ` · ${Math.round(perServing * servings)} kcal` : '')
    if (portion === undefined) return perServing > 0 ? `1 serving${calories(1)}` : null
    if (portion === null) return 'Not down to eat this meal in the plan'
    return `${portion.name}'s portion: ${portion.servings} serving${portion.servings === 1 ? '' : 's'}${calories(portion.servings)}`
  }

  // Whose journal is open, when it is not the person's own: what is logged
  // here goes on that member, so the page says so and offers the way back
  const { data: householdMembers = [] } = useHouseholdMembers()
  const { data: managedProfiles = [] } = useMemberProfiles()
  const viewingChildId = selectedMemberType === 'profile' && managedProfiles.some(profile => profile.id === selectedMemberId && profile.is_child)
    ? selectedMemberId
    : undefined
  const ownId = session?.user.id ?? ''
  const otherJournalName = selectedMemberId && selectedMemberId !== ownId
    ? (selectedMemberType === 'user'
        ? householdMembers.find(member => member.user_id === selectedMemberId)?.profiles?.display_name
        : managedProfiles.find(profile => profile.id === selectedMemberId)?.name) ?? 'another member'
    : null
  const otherJournalNotice = otherJournalName && (
    <div
      role="status"
      data-testid="other-journal-notice"
      className="flex items-center justify-between gap-3 flex-wrap mt-3"
      style={{ border: '1.5px solid var(--tomato)', padding: '8px 12px', background: 'var(--paper-2)' }}
    >
      <span style={{ fontSize: 14 }}>
        You are on <strong>{otherJournalName}'s</strong> log. Anything logged here is logged for {otherJournalName}.
      </span>
      <button type="button" className="btn btn-sm" onClick={() => handleMemberSelect(ownId, 'user')}>Back to mine</button>
    </div>
  )

  // Something else in place of a planned meal (Greg's leftover oats): the meal
  // is put away for this journal and the picker opens on it, the meals planned
  // earlier this week first, at this person's planned portion. Nothing in the
  // stock changes
  function handleHadSomethingElse(slot: SlotWithMeal) {
    skipSlot.mutate({ slotId: slot.id, date: selectedDate, memberId: selectedMemberId ?? null })
    setInsteadOfSlot(slot)
  }
  const earlierThisWeek = (() => {
    if (!insteadOfSlot) return []
    const seen = new Set<string>()
    return [...allSlots]
      .filter(slot => slot.meal_id && slot.meals && slot.id !== insteadOfSlot.id && (slot.day_index < dayIndex || (slot.day_index === dayIndex && slot.slot_order < insteadOfSlot.slot_order)))
      .sort((a, b) => b.day_index - a.day_index || b.slot_order - a.slot_order)
      .filter(slot => (seen.has(slot.meal_id!) ? false : (seen.add(slot.meal_id!), true)))
      .map(slot => ({ mealId: slot.meal_id!, name: slot.meals!.name, servings: plannedPortionOf(slot)?.servings }))
  })()

  /** A side logged on its own line, at the planned amount: Close the day does not take it out again. */
  function sideLogRow(side: (typeof mealSides)[number]): InsertFoodLogParams {
    return {
      ...(selectedMemberType === 'user' ? { member_user_id: selectedMemberId } : { member_profile_id: selectedMemberId }),
      log_date: selectedDate,
      slot_name: side.slot_name,
      meal_id: null,
      item_type: 'side',
      item_id: side.inventory_item_id ?? side.recipe_id ?? side.id,
      item_name: side.description,
      // Their share of a side that goes by share (a child's half), else all of it
      servings_logged: side.by_share ? shares.get(selectedMemberId) ?? 1 : 1,
      calories_per_serving: Number(side.calories) || 0,
      protein_per_serving: Number(side.protein_g) || 0,
      fat_per_serving: Number(side.fat_g) || 0,
      carbs_per_serving: Number(side.carbs_g) || 0,
      micronutrients: {},
      serving_unit: 'serving',
      is_private: false,
    }
  }

  async function handleLogAll() {
    if (!isOnline || unloggedSlots.length === 0) return

    const rows: InsertFoodLogParams[] = unloggedSlots
      .filter(slot => slot.meals != null)
      .map(slot => {
        const meal = slot.meals!
        const totalCal = meal.meal_items.reduce((s, i) => s + i.calories_per_100g * i.quantity_grams / 100, 0)
        const totalPro = meal.meal_items.reduce((s, i) => s + i.protein_per_100g * i.quantity_grams / 100, 0)
        const totalFat = meal.meal_items.reduce((s, i) => s + i.fat_per_100g * i.quantity_grams / 100, 0)
        const totalCarb = meal.meal_items.reduce((s, i) => s + i.carbs_per_100g * i.quantity_grams / 100, 0)

        return {
          ...(selectedMemberType === 'user'
            ? { member_user_id: selectedMemberId }
            : { member_profile_id: selectedMemberId }),
          log_date: selectedDate,
          slot_name: slot.slot_name,
          meal_id: meal.id,
          item_type: 'meal' as const,
          item_id: meal.id,
          item_name: meal.name,
          servings_logged: plannedPortionOf(slot)?.servings ?? 1.0,
          calories_per_serving: totalCal,
          protein_per_serving: totalPro,
          fat_per_serving: totalFat,
          carbs_per_serving: totalCarb,
          micronutrients: {},
          serving_unit: 'serving',
          is_private: false,
        }
      })
    // The sides with the day's meals not logged yet, at the planned amount (as in LogMealModal)
    rows.push(...unloggedSides.map(sideLogRow))

    if (rows.length > 0) {
      await bulkInsert.mutateAsync(rows)
    }
  }

  // A planned meal logged for everyone down to have it, each at their own portion, with one tap.
  // Anyone who logged it already, or put it away for the day, is left out
  const everyoneFor = (slot: SlotWithMeal) => {
    const awayIds = slotSkips.filter(skip => skip.slot_id === slot.id && skip.member_id !== null).map(skip => skip.member_id)
    return (eatersBySlotId.get(slot.id) ?? []).filter(eater => eater.servings > 0 && !awayIds.includes(eater.memberId))
  }
  async function handleLogForEveryone(slot: SlotWithMeal) {
    const meal = slot.meals
    if (!isOnline || !meal || !householdId) return
    const { data: logged, error } = await supabase
      .from('food_logs')
      .select('member_user_id, member_profile_id')
      .eq('household_id', householdId)
      .eq('log_date', selectedDate)
      .eq('meal_id', meal.id)
      .eq('slot_name', slot.slot_name)
    if (error) throw error
    const loggedIds = new Set((logged ?? []).map(row => row.member_user_id ?? row.member_profile_id))
    const perServing = mealPerServing(meal)
    const rows: InsertFoodLogParams[] = everyoneFor(slot)
      .filter(eater => !loggedIds.has(eater.memberId))
      .map(eater => ({
        ...(eater.memberType === 'user' ? { member_user_id: eater.memberId } : { member_profile_id: eater.memberId }),
        log_date: selectedDate,
        slot_name: slot.slot_name,
        meal_id: meal.id,
        item_type: 'meal' as const,
        item_id: meal.id,
        item_name: meal.name,
        servings_logged: Math.round(eater.servings * 100) / 100,
        calories_per_serving: perServing.calories,
        protein_per_serving: perServing.protein,
        fat_per_serving: perServing.fat,
        carbs_per_serving: perServing.carbs,
        micronutrients: {},
        serving_unit: 'serving',
        is_private: false,
      }))
    if (rows.length > 0) await bulkInsert.mutateAsync(rows)
  }

  async function handleDeleteLog(id: string) {
    await deleteLog.mutateAsync(id)
  }

  const calPct = target?.calories ? Math.round((totals.calories / target.calories) * 100) : null

  return (
    <WeekSidesContext.Provider value={{ planId: mealPlan?.id, weekStart, slots: allSlots, eaterIdsBySlotId, guestsBySlotId: aheadGuests, guestsByMeal }}>
    <div className="paper px-4 md:px-8 pt-4 md:pt-6 pb-24 md:pb-8 font-sans">
      {/* Nameplate — full on desktop, compact on mobile */}
      <div className="hidden md:block">
        <Nameplate
          left={formatDateLong(todayString())}
          title={<>The <span className="amp">Daily</span></>}
          right="Meal planning for the household"
        />
      </div>
      {/* Story head */}
      <StoryHead
        kicker={dayOffset === 0 ? 'TODAY' : `${dayOffset === 1 ? 'TOMORROW · ' : dayOffset === -1 ? 'YESTERDAY · ' : ''}${new Date(selectedDate + 'T00:00:00Z').toLocaleDateString('en-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).toUpperCase()}`}
        headline="The Daily"
        byline={calPct != null ? `${Math.round(totals.calories).toLocaleString()} of ${Math.round(target?.calories ?? 0).toLocaleString()} kcal\n${calPct}% to target` : null}
        size="sm"
      />

      {/* A note someone else left since this device last looked */}
      <NewNotesFlag />

      {/* How was what was cooked today: asked of everyone, until they answer */}
      {/* A child's reactions: at the top of that child's view all day; on everyone
          else's view only from dinner's end time, and only while a meal is unanswered */}
      {dayOffset === 0 && (
        <div className="px-4 pt-3">
          <UnclosedDayCard onClose={date => { setClosingDate(date); setSelectedDate(date) }} />
          <RateMealsCard />
          {viewingChildId
            ? <ChildReactionsCard key={viewingChildId} childId={viewingChildId} />
            : <ChildReactionsCard showFromHour={dinnerOverHour} />}
        </div>
      )}

      {/* Date picker + member selector — controls row */}
      <div className="flex items-center justify-between gap-3 flex-wrap mt-4 mb-2 no-print">
        <div className="flex items-center gap-3">
          <label className="mono" style={{ fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>Date</label>
          <button
            type="button"
            onClick={() => {
              const d = new Date(selectedDate + 'T00:00:00Z')
              d.setUTCDate(d.getUTCDate() - 1)
              setSelectedDate(d.toISOString().slice(0, 10))
            }}
            aria-label="Previous day"
            className="btn btn-sm"
          >
            ‹
          </button>
          <input
            type="date"
            value={selectedDate}
            max={plansRead ? lastPlannedDate : undefined}
            onChange={e => { if (e.target.value) setSelectedDate(plansRead && e.target.value > lastPlannedDate ? lastPlannedDate : e.target.value) }}
            className="mono tnum"
            style={{
              background: 'transparent',
              border: '1.5px solid var(--rule-c)',
              padding: '6px 10px',
              color: 'var(--ink)',
              fontSize: 12,
              letterSpacing: '0.04em',
              outline: 'none',
            }}
            aria-label="Select date"
          />
          <button
            type="button"
            onClick={() => {
              const d = new Date(selectedDate + 'T00:00:00Z')
              d.setUTCDate(d.getUTCDate() + 1)
              setSelectedDate(d.toISOString().slice(0, 10))
            }}
            aria-label="Next day"
            disabled={atPlansEnd}
            title={atPlansEnd ? 'Nothing is planned after this day' : undefined}
            className="btn btn-sm"
            style={atPlansEnd ? { opacity: 0.35, cursor: 'not-allowed' } : undefined}
          >
            ›
          </button>
          {atPlansEnd && selectedDate > todayString() && (
            <span className="mono" data-testid="plans-end" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>the plan ends here</span>
          )}
        </div>
        {session?.user.id && (
          <MemberSelector selectedMemberId={selectedMemberId} onSelect={handleMemberSelect} />
        )}
      </div>

      {otherJournalNotice}
      {nextPlanReminder}

      {/* 3-column editorial layout (desktop) — single column on mobile */}
      <div
        className="grid gap-0 md:gap-8 mt-4"
        style={{ gridTemplateColumns: '1fr' }}
      >
        <div className="hidden lg:grid lg:gap-8" style={{ gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 0.9fr)' }}>
          {/* COL 1 — Nutrition lead */}
          <div>
            <SectionHead
              label="Nutrition"
              aux={calPct != null ? `${calPct}% to target` : targetLoading ? '' : 'no target set'}
            />
            <Rule />
            {calPct == null && selectedMemberId && !targetLoading && (
              <Link to={`/members/${selectedMemberId}/targets`} className="text-sm no-underline block mt-2" style={{ color: 'var(--tomato)' }}>
                Set this member&apos;s targets →
              </Link>
            )}
            <div className="py-3">
              <NBar label="CAL" value={totals.calories} target={target?.calories ?? 0} unit="kcal" />
              <NBar label="PRO" value={totals.protein} target={target?.protein_g ?? 0} unit="g" />
              <NBar label="CRB" value={totals.carbs} target={target?.carbs_g ?? 0} unit="g" />
              <NBar label="FAT" value={totals.fat} target={target?.fat_g ?? 0} unit="g" />
              <WaterLogger log={waterLog} goalMl={target?.custom_goals?.Water_ml ?? null} date={selectedDate} memberId={selectedMemberId} memberType={selectedMemberType} />
              {microsOn && target?.micronutrients?.fiber != null && (
                <NBar label="FIB" value={microTotals.fiber ?? 0} target={target.micronutrients.fiber} unit="g" />
              )}
            </div>
            <Rule />
            <button
              type="button"
              onClick={() => setShowMicroDetail(v => !v)}
              className="mono"
              style={{
                background: 'transparent',
                border: 0,
                padding: '12px 0 0',
                color: 'var(--butter)',
                fontSize: 10,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                cursor: 'pointer',
                display: microsOn ? 'flex' : 'none',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {showMicroDetail ? '— Hide micros' : '+ Show micros'}
              {hasIncompleteMicroData && <span style={{ color: 'var(--ink-soft)' }}>· partial data</span>}
            </button>
            {microsOn && showMicroDetail && (
              <div className="py-2">
                {MICRONUTRIENT_DISPLAY_ORDER.map(key => (
                  <NBar
                    key={key}
                    label={MICRONUTRIENT_LABELS[key]?.slice(0, 4).toUpperCase() ?? key.toUpperCase()}
                    value={microTotals[key] ?? 0}
                    target={target?.micronutrients?.[key] ?? 0}
                    unit={MICRONUTRIENT_UNITS[key] ?? ''}
                  />
                ))}
                <div style={{ marginTop: 8 }}>
                  <NutrientBreakdown logs={logs} target={target} />
                </div>
              </div>
            )}

            <LeftoverNudge />

            <NoteBoard />

            <div style={{ marginTop: 16 }}>
              <SectionHead label="Inventory pulse" />
              <Rule />
              <div className="py-2">
                <InventorySummaryWidget />
              </div>
            </div>
          </div>

          {/* COL 2 — Journal */}
          <div style={{ borderLeft: '1px solid var(--rule-soft)', borderRight: '1px solid var(--rule-soft)', paddingLeft: 24, paddingRight: 24 }}>
            <SectionHead label={journalLabel} aux={`${logs.length} ${logs.length === 1 ? 'entry' : 'entries'}`} />
            <Rule />
            <div className="flex gap-2 flex-wrap" style={{ marginTop: 10 }}>
              <button
                type="button"
                onClick={() => setSearchOverlayOpen(true)}
                disabled={!isOnline}
                className="btn btn-sm"
                style={{ color: 'var(--tomato)', borderColor: 'var(--tomato)', cursor: isOnline ? 'pointer' : 'not-allowed', opacity: isOnline ? 1 : 0.5 }}
              >
                + Log food or drink
              </button>
              <button type="button" onClick={() => setRecipePickerOpen(true)} disabled={!isOnline} className="btn btn-sm" data-testid="log-recipe">
                + Log a recipe
              </button>
              <button type="button" onClick={() => setPhotoLogOpen(true)} disabled={!isOnline} className="btn btn-sm" data-testid="log-photo">
                + From a photo
              </button>
              {logAllButton}
            </div>
            <div className="py-2">
              {logIsLoading ? logSkeleton : (<DailyLogList
                logs={logs}
                unloggedSlots={unloggedSlots}
                skippedSlots={skippedSlots}
                onSkip={(slot, forEveryone) => skipSlot.mutate({ slotId: slot.id, date: selectedDate, memberId: forEveryone ? null : selectedMemberId ?? null })}
                onRestore={bringBack}
                onLogMeal={slot => setLogMealSlot(slot)}
                onEditLog={log => setEditLog(log)}
                onDeleteLog={handleDeleteLog}
                plannedPortion={plannedPortionText}
                onHadSomethingElse={handleHadSomethingElse}
                onLogForEveryone={isOnline ? handleLogForEveryone : undefined}
                everyoneCount={slot => everyoneFor(slot).length}
                unloggedSides={unloggedSides}
                sidePortion={sidePortionText}
                onLogSide={side => { if (isOnline) bulkInsert.mutate([sideLogRow(side)]) }}
              />)}
            </div>
            {!logIsLoading && logs.length === 0 && unloggedSlots.length === 0 && (
              <p className="serif-italic" style={{ fontSize: 14, color: 'var(--ink-soft)', paddingTop: 12 }}>
                — nothing logged yet —
              </p>
            )}

            {managedLogSection}
          </div>

          {/* COL 3 — Marginalia: tonight + inventory */}
          <div>
            {prepSection}

            {thawSection}

            {planIsLoading && !tonightSlot && tonightSkeleton}
            {tonightAllCooked && tomorrowSection}
            {tonightSlot && (
              <>
                <SectionHead label={headlineLabel} aux={tonightSlot.slot_name.toUpperCase()} />
                <Rule />
                <div className="py-3">
                  <div className="eyebrow" style={{ marginBottom: 6 }}>{isOpenSlot(tonightSlot) ? 'Left open —' : tonightSlot.is_locked ? 'Locked in —' : 'Planned —'}</div>
                  <div className="serif" style={{ fontSize: 24, lineHeight: 1.05, letterSpacing: '-0.02em' }}>
                    {mealTitle(tonightSlot, isOpenSlot(tonightSlot) ? 'Decide on the day' : '—')}
                  </div>
                  {tonightSlot.meals && (
                    <div className="mono tnum" style={{ fontSize: 10, color: 'var(--ink-dim)', letterSpacing: '0.1em', textTransform: 'uppercase', marginTop: 10 }}>
                      {Math.round(tonightSlot.meals.meal_items.reduce((s, i) => s + i.calories_per_100g * i.quantity_grams / 100, 0))} kcal
                    </div>
                  )}
                  {whoAndHowMuch(tonightSlot)}
                  <div className="flex items-start gap-2 flex-wrap mt-3">
                    {tonightSlot.meal_id && !isCookedAlready(tonightSlot) && !leftoversOf(tonightSlot) && (
                      <Link to={tonightCookLink} className="btn btn-primary btn-sm inline-flex no-underline" style={{ marginTop: 6 }}>
                        Cook this →
                      </Link>
                    )}
                    {markCookedFor(tonightSlot)}
                  </div>
                </div>
                {otherCooking}
              </>
            )}
            {!tonightSlot && otherCooking && (
              <>
                <SectionHead label={eveningLabel} aux="COOKED" />
                <Rule />
                {otherCooking}
              </>
            )}

            {alsoMakingSection}

            {!tonightAllCooked && tomorrowSection}

          </div>
        </div>

        {/* MOBILE — single stack */}
        <div className="lg:hidden">
          <SectionHead
            label="Nutrition"
            aux={calPct != null ? `${calPct}% to target` : ''}
          />
          <Rule />
          {calPct == null && selectedMemberId && !targetLoading && (
            <Link to={`/members/${selectedMemberId}/targets`} className="text-sm no-underline block mt-2" style={{ color: 'var(--tomato)' }}>
              Set this member&apos;s targets →
            </Link>
          )}
          <div className="py-3">
            <NBar label="CAL" value={totals.calories} target={target?.calories ?? 0} unit="kcal" />
            <NBar label="PRO" value={totals.protein} target={target?.protein_g ?? 0} unit="g" />
            <NBar label="CRB" value={totals.carbs} target={target?.carbs_g ?? 0} unit="g" />
            <NBar label="FAT" value={totals.fat} target={target?.fat_g ?? 0} unit="g" />
              <WaterLogger log={waterLog} goalMl={target?.custom_goals?.Water_ml ?? null} date={selectedDate} memberId={selectedMemberId} memberType={selectedMemberType} />
          </div>
          <Rule />

          <SectionHead label={journalLabel} aux={`${logs.length}`} />
          <Rule />
          <div className="flex gap-2 flex-wrap" style={{ marginTop: 10 }}>
            <button
              type="button"
              onClick={() => setSearchOverlayOpen(true)}
              disabled={!isOnline}
              className="btn btn-sm"
              style={{ color: 'var(--tomato)', borderColor: 'var(--tomato)', cursor: isOnline ? 'pointer' : 'not-allowed', opacity: isOnline ? 1 : 0.5 }}
            >
              + Log food or drink
            </button>
            <button type="button" onClick={() => setRecipePickerOpen(true)} disabled={!isOnline} className="btn btn-sm" data-testid="log-recipe">
              + Log a recipe
            </button>
            <button type="button" onClick={() => setPhotoLogOpen(true)} disabled={!isOnline} className="btn btn-sm" data-testid="log-photo">
              + From a photo
            </button>
            {logAllButton}
          </div>
          <div className="py-2">
            {logIsLoading ? logSkeleton : (<DailyLogList
              logs={logs}
              unloggedSlots={unloggedSlots}
              skippedSlots={skippedSlots}
              onSkip={(slot, forEveryone) => skipSlot.mutate({ slotId: slot.id, date: selectedDate, memberId: forEveryone ? null : selectedMemberId ?? null })}
              onRestore={bringBack}
              onLogMeal={slot => setLogMealSlot(slot)}
              onEditLog={log => setEditLog(log)}
              onDeleteLog={handleDeleteLog}
              plannedPortion={plannedPortionText}
              onHadSomethingElse={handleHadSomethingElse}
                onLogForEveryone={isOnline ? handleLogForEveryone : undefined}
                everyoneCount={slot => everyoneFor(slot).length}
              unloggedSides={unloggedSides}
              sidePortion={sidePortionText}
              onLogSide={side => { if (isOnline) bulkInsert.mutate([sideLogRow(side)]) }}
            />)}
          </div>

          {managedLogSection}

          {prepSection}

          {thawSection}

          {planIsLoading && !tonightSlot && tonightSkeleton}
          {tonightAllCooked && tomorrowSection}
          {tonightSlot && (
            <>
              <SectionHead label={headlineLabel} aux={tonightSlot.slot_name.toUpperCase()} />
              <Rule />
              <div className="py-3">
                <div className="serif" style={{ fontSize: 22, lineHeight: 1.05 }}>
                  {mealTitle(tonightSlot, isOpenSlot(tonightSlot) ? 'Decide on the day' : '—')}
                </div>
                {whoAndHowMuch(tonightSlot)}
                <div className="flex items-start gap-2 flex-wrap mt-3">
                  {tonightSlot.meal_id && !isCookedAlready(tonightSlot) && !leftoversOf(tonightSlot) && (
                    <Link to={tonightCookLink} className="btn btn-primary btn-sm inline-flex no-underline" style={{ marginTop: 6 }}>
                      Cook this →
                    </Link>
                  )}
                  {markCookedFor(tonightSlot)}
                </div>
              </div>
              {otherCooking}
            </>
          )}
          {!tonightSlot && otherCooking && (
            <>
              <SectionHead label={eveningLabel} aux="COOKED" />
              <Rule />
              {otherCooking}
            </>
          )}

          {alsoMakingSection}

          {!tonightAllCooked && tomorrowSection}

          <LeftoverNudge />

          <NoteBoard />

          <div style={{ marginTop: 16 }}>
            <SectionHead label="Inventory pulse" />
            <Rule />
            <div className="py-2">
              <InventorySummaryWidget />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowMicroDetail(v => !v)}
            className="mono"
            style={{
              background: 'transparent',
              border: 0,
              padding: '20px 0',
              color: 'var(--butter)',
              fontSize: 10,
              letterSpacing: '0.18em',
              textTransform: 'uppercase',
              cursor: 'pointer',
              width: '100%',
              textAlign: 'left',
              display: microsOn ? undefined : 'none',
            }}
          >
            {showMicroDetail ? '— Hide micronutrients' : '+ Micronutrients'}
          </button>
          {microsOn && showMicroDetail && (
            <div className="pb-4">
              {MICRONUTRIENT_DISPLAY_ORDER.map(key => (
                <NBar
                  key={key}
                  label={MICRONUTRIENT_LABELS[key]?.slice(0, 4).toUpperCase() ?? key.toUpperCase()}
                  value={microTotals[key] ?? 0}
                  target={target?.micronutrients?.[key] ?? 0}
                  unit={MICRONUTRIENT_UNITS[key] ?? ''}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Closing the day: a band across the foot of the page, for both layouts */}
      {closeDaySection && <div className="mt-8">{closeDaySection}</div>}

      {/* Folio — desktop only */}
      <div className="hidden md:block">
        <Folio
          num="01"
          title="The Daily"
          tagline={target?.calories ? `Targets for ${selectedMemberId === session?.user.id ? 'you' : 'member'}.` : '—'}
          pageOf="PAGE 1 OF 10"
        />
      </div>

      {/* What the old welcome page was for: a way into the guide */}
      <div className="mt-8">
        <Rule variant="dashed" />
        <Link
          to="/guide"
          className="mono inline-flex items-center gap-2 mt-4 no-underline"
          style={{ fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--tomato)' }}
        >
          New here? Read the full guide →
        </Link>
      </div>

      {/* Modals — unchanged behaviour */}
      {logMealSlot?.meals && (
        <LogMealModal
          isOpen
          onClose={() => setLogMealSlot(null)}
          meal={logMealSlot.meals}
          slotName={logMealSlot.slot_name}
          logDate={selectedDate}
          memberId={selectedMemberId}
          memberType={selectedMemberType}
          suggestedServings={plannedPortionOf(logMealSlot)?.servings}
          planId={mealPlan?.id}
          cookScale={cookScaleOf(allSlots.find(slot => slot.id === logMealSlot.id))}
          sides={mealSides.filter(side => side.plan_id === logMealSlot.plan_id && side.day_index === logMealSlot.day_index && side.slot_name === logMealSlot.slot_name)}
          sideShare={shares.get(selectedMemberId)}
        />
      )}

      {editLog && (
        <EditLogModal
          log={editLog}
          recipeId={slotRecipeId(allSlots.find(slot => slot.meal_id != null && slot.meal_id === editLog.meal_id))}
          planId={mealPlan?.id}
          cookScale={cookScaleOf(allSlots.find(slot => slot.meal_id != null && slot.meal_id === editLog.meal_id))}
          onClose={() => setEditLog(null)}
        />
      )}

      {insteadOfSlot && (
        <LogRecipePicker
          logDate={selectedDate}
          memberId={selectedMemberId}
          memberType={selectedMemberType}
          planId={mealPlan?.id}
          slotName={insteadOfSlot.slot_name}
          earlier={earlierThisWeek}
          onClose={() => setInsteadOfSlot(null)}
        />
      )}
      {recipePickerOpen && (
        <LogRecipePicker
          logDate={selectedDate}
          memberId={selectedMemberId}
          memberType={selectedMemberType}
          planId={mealPlan?.id}
          onClose={() => setRecipePickerOpen(false)}
        />
      )}

      {photoLogOpen && (
        <MealPhotoLog
          logDate={selectedDate}
          memberId={selectedMemberId}
          memberType={selectedMemberType}
          planId={mealPlan?.id}
          onClose={() => setPhotoLogOpen(false)}
        />
      )}
      {searchOverlayOpen && (
        <FoodSearchOverlay
          mode="log"
          logDate={selectedDate}
          memberId={selectedMemberId}
          memberType={selectedMemberType}
          onClose={() => setSearchOverlayOpen(false)}
        />
      )}
      {peekRecipeId && (
        <RecipePeek
          recipeId={peekRecipeId}
          planId={mealPlan?.id}
          cookScale={peekCookScale}
          plannedCookScale={peekPlannedScale}
          portionGroups={peekPortions}
          slot={peekSlot}
          weekStart={weekStart}
          onOpenFull={() => navigate(`/recipes/${peekRecipeId}`)}
          onClose={() => setPeekRecipeId(null)}
        />
      )}
      {houseFoodSlot && houseFoodSlotItem && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-label={houseFoodSlot.meals?.name ?? 'Food'} data-testid="house-food-dialog">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setHouseFoodSlotId(null)} />
          <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-md max-h-[80vh] overflow-y-auto p-4">
            <div className="flex justify-end">
              <button type="button" onClick={() => setHouseFoodSlotId(null)} aria-label="Close" className="text-text/60 text-lg leading-none">×</button>
            </div>
            <HouseFoodNutritionCard
              item={houseFoodSlotItem}
              name={houseFoodSlot.meals?.name ?? ''}
              slot={houseFoodSlot}
              eaters={eatersBySlotId.get(houseFoodSlot.id)}
            />
          </div>
        </div>
      )}
    </div>
    </WeekSidesContext.Provider>
  )
}
