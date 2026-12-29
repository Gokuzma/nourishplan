import { Fragment, useState, useMemo, useCallback, useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import type { DragStartEvent, DragEndEvent } from '@dnd-kit/core'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useMealPlanSlots, useAssignSlot, useSwapSlots, useClearSlot, useHoldSlot, useToggleLock, useLockWeek, type SlotHold } from '../../hooks/useMealPlan'
import { useMeals, useGetOrCreateMealForRecipe } from '../../hooks/useMeals'
import { useInventoryItems } from '../../hooks/useInventory'
import { useAssignInventoryItem } from '../../hooks/useAssignInventoryItem'
import { useRecipes, useRecipeMacros } from '../../hooks/useRecipes'
import { useNutritionTargets } from '../../hooks/useNutritionTargets'
import { useHouseholdMembers, useMemberProfiles } from '../../hooks/useHousehold'
import { usePlanSnacks } from '../../hooks/usePlanSnacks'
import { GenerationRefused, useGeneratePlan, useGenerationJob, useLatestGeneration, useTypicalGenerationSeconds } from '../../hooks/usePlanGeneration'
import { useNutritionGaps } from '../../hooks/useNutritionGaps'
import { useHouseholdSchedules, useScheduleExceptions } from '../../hooks/useSchedule'
import { applyExceptions, buildHouseholdGrid, buildHouseholdTooltips } from '../../utils/schedule'
import { groupRecipesForSlot, orderHouseFoodsForSlot, typedMealName } from '../../utils/recipePicker'
import { computeSwapSuggestions } from '../../utils/swapSuggestions'
import { planBudgetNote, shoppingListNote } from '../../utils/planBudgetNote'
import { onlyWhatWeHaveNote } from '../../utils/onlyWhatWeHaveNote'
import { HouseSwapsNote } from './HouseSwapsNote'
import { cookServingsSet } from '../../utils/planPortions'
import { LogMealModal } from '../log/LogMealModal'
import { DayCard } from './DayCard'
import { DayPills } from './DayPills'
import { DesktopPlanGrid } from './DesktopPlanGrid'
import { WeekList } from './WeekList'
import { SlotCard } from './SlotCard'
import { SlotShimmer } from './SlotShimmer'
import { GeneratePlanButton } from './GeneratePlanButton'
import { GenerationProgressBar } from './GenerationProgressBar'
import { isCurrentlyPregnant } from '../../../supabase/functions/_shared/pregnancySafety'
import { houseFoods, type HouseFood } from '../../../supabase/functions/_shared/houseFood'
import { BatchPrepButton } from './BatchPrepButton'
import { BatchPrepModal } from './BatchPrepModal'
import { DayScheduleModal } from './DayScheduleModal'
import { ScheduleConfirmModal, type GenerateOptions } from './ScheduleConfirmModal'
import { getPriorityOrder } from '../../utils/planSettings'
import { NutritionGapCard } from './NutritionGapCard'
import { RecipePeek } from './RecipePeek'
import { AwayMealEditor } from './AwayMealEditor'
import { SideEditor, SideForm } from './SideEditor'
import { WeekSidesContext } from './weekSides'
import { guestIds } from '../../utils/guests'
import { sidePeople, usePortionShares, useSlotSides, useRemoveSlotSide, type SlotSide } from '../../hooks/useSlotSides'
import { FreezerPortions } from './FreezerPortions'
import { useSetSlotFreezerPortions } from '../../hooks/useSlotFreezerPortions'
import { AlsoMaking } from './AlsoMaking'
import { usePlanExtras, useUpdatePlanExtra, type PlanExtraWithRecipe } from '../../hooks/usePlanExtras'
import { awayMealMemberId, useAwayMeals } from '../../hooks/useAwayMeals'
import { SwapSuggestions } from './SwapSuggestions'
import { PlanChatPanel } from './PlanChatPanel'
import { RecipeSuggestionCard } from './RecipeSuggestionCard'
import { addIdeaToRecipes } from '../../hooks/useRecipeIdeas'
import { GenerationJobBadge } from './GenerationJobBadge'
import { DEFAULT_SLOTS, dayOfWeekFor, todayIndexInWeek } from '../../utils/mealPlan'
import { isCookedSlot, isOpenSlot, lastWeekLeftoverSources, leftoverSources, leftoversFedBy, slotLabel, slotRecipeId, LEFTOVER_MAX_DAYS, type LastWeekSource, type LeftoverSource } from '../../utils/slotStates'
import { rememberPlanSlot } from '../../utils/lastPlanSlot'
import { useQueryClient } from '@tanstack/react-query'
import type { NutritionTarget, Meal, MealItem, MacroSummary, ScheduleStatus } from '../../types/database'
import type { SlotWithMeal } from '../../hooks/useMealPlan'
import { useLastWeekMeals } from '../../hooks/useLastWeekMeals'
import type { PortionResult } from '../../utils/portionSuggestions'
import type { SwapSuggestion } from './NutritionGapCard'
import { localToday } from '../../utils/localDate'
import { cookBreakdown, type PortionGroup } from '../../utils/cookBreakdown'

const DAY_COUNT = 7

function todayString(): string {
  const now = new Date()
  // The household's own date, not UTC's: in the evening UTC is already on tomorrow
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function weekOfYear(dateStr: string): number {
  const d = new Date(dateStr + 'T00:00:00Z')
  const startOfYear = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const days = Math.floor((d.getTime() - startOfYear.getTime()) / 86400000)
  return Math.ceil((days + startOfYear.getUTCDay() + 1) / 7)
}

function shortWeekRange(weekStart: string): string {
  const start = new Date(weekStart + 'T00:00:00Z')
  const end = new Date(weekStart + 'T00:00:00Z')
  end.setUTCDate(start.getUTCDate() + 6)
  const startMonth = start.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
  const endMonth = end.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
  if (startMonth === endMonth) {
    return `${startMonth} ${start.getUTCDate()}—${end.getUTCDate()}`
  }
  return `${startMonth} ${start.getUTCDate()} — ${endMonth} ${end.getUTCDate()}`
}

type LastWeekOption = LastWeekSource & { label: string; toCome: boolean; pack?: HouseFood }

interface RecipePickerProps {
  recipes: { id: string; name: string; servings: number; meal_types: string[] }[]
  /** True until the recipes have been read: no "No recipes yet" before then. */
  recipesLoading?: boolean
  slotName: string
  macrosById?: Map<string, MacroSummary>
  onSelect: (recipeId: string) => void
  /** Ready meals and snacks in the house that can go in the slot as they are. */
  houseFoods: HouseFood[]
  onSelectHouseFood: (inventoryItemId: string) => void
  /** Makes a recipe from a typed meal name and puts it in the slot. Rejects when it could not be made. */
  onCreate: (name: string) => Promise<void>
  /** Leaves the slot open to decide on the day. */
  onHoldOpen: () => void
  /** Earlier meals whose leftovers this slot could eat, each with its label ("Mon dinner"). */
  leftoverOptions: (LeftoverSource & { label: string })[]
  onLeftover: (source: LeftoverSource) => void
  /** Meals of the week before that this slot could eat, each with its label ("Sun dinner, last week"), whether it is still to be cooked, and the pack of it kept in the inventory. */
  lastWeekOptions: LastWeekOption[]
  onLastWeek: (source: LastWeekOption) => void
  /** When changing a planned meal: a few close recipes to pick from, shown on asking. */
  alternatives?: { mealName: string; content: ReactNode }
  /** What was tapped is being saved: nothing else can be picked until it is. */
  saving?: boolean
  /** The last choice could not be saved. */
  saveFailed?: boolean
  onClose: () => void
}

function RecipePickerRow({
  recipe,
  macros,
  onSelect,
}: {
  recipe: { id: string; name: string; servings: number }
  macros?: MacroSummary
  onSelect: (recipeId: string) => void
}) {
  return (
    <button
      onClick={() => onSelect(recipe.id)}
      className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-primary/5 text-sm text-text font-sans transition-colors"
    >
      <span className="block">{recipe.name}</span>
      <span className="block text-xs text-text/50 mt-0.5">
        {macros && macros.calories > 0
          ? `${Math.round(macros.calories)} kcal · P ${Math.round(macros.protein)}g · F ${Math.round(macros.fat)}g · C ${Math.round(macros.carbs)}g / serving`
          : `${recipe.servings} serving${recipe.servings !== 1 ? 's' : ''}`}
      </span>
    </button>
  )
}

function RecipePicker({ recipes, recipesLoading, slotName, macrosById, onSelect, houseFoods, onSelectHouseFood, onCreate, onHoldOpen, leftoverOptions, onLeftover, lastWeekOptions, onLastWeek, alternatives, saving = false, saveFailed = false, onClose }: RecipePickerProps) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [showAlternatives, setShowAlternatives] = useState(false)
  const [showLeftovers, setShowLeftovers] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const groups = useMemo(() => groupRecipesForSlot(recipes, slotName, query), [recipes, slotName, query])
  const primary = [...groups.slotMatch, ...groups.untagged]
  const total = primary.length + groups.rest.length
  const fromTheHouse = useMemo(() => orderHouseFoodsForSlot(houseFoods, slotName, query), [houseFoods, slotName, query])

  const typedName = typedMealName(query)
  const alreadyARecipe = recipes.some(r => r.name.toLowerCase() === typedName.toLowerCase())
  const canCreate = typedName.length >= 3 && !alreadyARecipe

  async function handleCreate() {
    setCreating(true)
    setCreateError(null)
    try {
      await onCreate(typedName)
    } catch {
      setCreateError(`“${typedName}” could not be made. Try again, or change the name.`)
      setCreating(false)
    }
  }

  // Portaled to body: fixed overlays inside PlanPage content get trapped
  // under later z-index:1 stacking contexts (L-054).
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-sm max-h-[70vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-accent/20">
          <h3 className="font-semibold text-text font-sans">Choose a Meal{slotName ? ` — ${slotName}` : ''}</h3>
          <button
            onClick={onClose}
            className="text-text/40 hover:text-text transition-colors text-xl leading-none"
          >
            &times;
          </button>
        </div>
        <div className="px-3 pt-3">
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search recipes, or type a new meal…"
            autoFocus
            disabled={creating}
            className="w-full px-3 py-2 text-sm rounded-lg border border-accent/20 bg-transparent text-text font-sans"
          />
        </div>
        {saving && <p role="status" className="px-6 pt-3 text-sm text-text/70 font-sans">Saving…</p>}
        {saveFailed && !saving && (
          <p role="alert" className="px-6 pt-3 text-sm text-red-600 font-sans">That could not be saved. Tap it again in a moment.</p>
        )}
        <div className={`overflow-y-auto flex-1 p-3 space-y-1 ${saving ? 'opacity-50 pointer-events-none' : ''}`} aria-busy={saving}>
          {query.trim() === '' && (
            <div className="pb-2 mb-1 border-b border-accent/20 space-y-1" data-testid="slot-holds">
              {alternatives && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowAlternatives(show => !show)}
                    aria-expanded={showAlternatives}
                    data-testid="suggest-alternatives"
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-primary/5 text-sm text-text font-sans transition-colors"
                  >
                    <span className="block">Suggest alternatives</span>
                    <span className="block text-xs text-text/50 mt-0.5">
                      A few recipes and foods from the house close to {alternatives.mealName} in calories and protein, that everyone can eat.
                    </span>
                  </button>
                  {showAlternatives && <div className="px-3 pb-2" data-testid="alternatives-list">{alternatives.content}</div>}
                </>
              )}
              <button
                type="button"
                onClick={onHoldOpen}
                className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-primary/5 text-sm text-text font-sans transition-colors"
              >
                <span className="block">Decide on the day</span>
                <span className="block text-xs text-text/50 mt-0.5">
                  Holds the spot with no recipe. Nothing is bought for it, and it shows what the meal should provide.
                </span>
              </button>
              {(leftoverOptions.length > 0 || lastWeekOptions.length > 0) && (
                <button
                  type="button"
                  onClick={() => setShowLeftovers(s => !s)}
                  aria-expanded={showLeftovers}
                  className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-primary/5 text-sm text-text font-sans transition-colors"
                >
                  <span className="block">Leftovers from an earlier meal</span>
                  <span className="block text-xs text-text/50 mt-0.5">
                    {leftoverOptions.length > 0
                      ? 'That meal is cooked with enough for this one too, and shopping buys for it once.'
                      : 'From last week. Nothing is bought for it.'}
                  </span>
                </button>
              )}
              {showLeftovers && leftoverOptions.map(option => (
                <button
                  key={`${option.dayIndex}:${option.slotName}`}
                  type="button"
                  onClick={() => onLeftover(option)}
                  className="w-full text-left pl-6 pr-3 py-2 rounded-lg hover:bg-primary/5 text-sm text-text font-sans transition-colors"
                >
                  <span className="block">{option.label}</span>
                  <span className="block text-xs text-text/50 mt-0.5">
                    {option.mealName ?? 'Nothing planned there yet. This meal will follow whatever is chosen.'}
                  </span>
                </button>
              ))}
              {showLeftovers && lastWeekOptions.map(option => (
                <button
                  key={`${option.cookedOn}:${option.slotName}`}
                  type="button"
                  onClick={() => onLastWeek(option)}
                  className="w-full text-left pl-6 pr-3 py-2 rounded-lg hover:bg-primary/5 text-sm text-text font-sans transition-colors"
                >
                  <span className="block">{option.label}</span>
                  <span className="block text-xs text-text/50 mt-0.5">
                    {option.pack
                      ? `${option.pack.name} · ${option.pack.left}, comes out of the inventory`
                      : `${option.mealName} · ${option.toCome ? 'make enough for this meal too: nothing is bought for it here' : 'already cooked, nothing to buy'}`}
                  </span>
                </button>
              ))}
            </div>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={handleCreate}
              disabled={creating}
              className="w-full text-left px-3 py-2.5 rounded-lg border border-dashed border-primary/40 hover:bg-primary/5 text-sm text-text font-sans transition-colors disabled:opacity-60"
            >
              <span className="block">{creating ? `Making “${typedName}”…` : `Make “${typedName}”`}</span>
              <span className="block text-xs text-text/50 mt-0.5">
                {creating
                  ? 'Working out the ingredients and macros. This takes about 10 seconds.'
                  : 'A new meal. The app works out its ingredients and macros.'}
              </span>
            </button>
          )}
          {createError && (
            <p role="alert" className="text-xs text-red-600 font-sans px-3 py-1">{createError}</p>
          )}
          {fromTheHouse.length > 0 && (
            <div className="pb-2 mb-1 border-b border-accent/20 space-y-1" data-testid="house-foods">
              <p className="px-3 pt-1 text-xs text-text/50 font-sans select-none">From the house</p>
              {fromTheHouse.map(food => (
                <button
                  key={food.id}
                  type="button"
                  onClick={() => onSelectHouseFood(food.id)}
                  className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-primary/5 text-sm text-text font-sans transition-colors"
                >
                  <span className="block">{food.name}</span>
                  <span className="block text-xs text-text/50 mt-0.5">{food.kind === 'leftover' ? `leftover · ${food.left}` : food.left}</span>
                </button>
              ))}
            </div>
          )}
          {recipesLoading ? (
            <p className="text-sm text-text/50 font-sans text-center py-8">Loading recipes…</p>
          ) : recipes.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-sm text-text/50 font-sans">No recipes yet.</p>
              <button
                type="button"
                onClick={() => navigate('/recipes')}
                className="btn btn-primary btn-sm mt-3"
              >
                Discover recipes
              </button>
            </div>
          ) : total === 0 ? (
            <p className="text-sm text-text/50 text-center py-8 font-sans">No recipes match "{query}".</p>
          ) : (
            <>
              {primary.map(recipe => (
                <RecipePickerRow key={recipe.id} recipe={recipe} macros={macrosById?.get(recipe.id)} onSelect={onSelect} />
              ))}
              {primary.length > 0 && groups.rest.length > 0 && (
                <p className="text-xs text-text/40 text-center py-1.5 font-sans select-none">— other slots —</p>
              )}
              {groups.rest.map(recipe => (
                <RecipePickerRow key={recipe.id} recipe={recipe} macros={macrosById?.get(recipe.id)} onSelect={onSelect} />
              ))}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}

interface PlanGridProps {
  planId: string
  weekStart: string
  weekStartDay: number
  memberTarget: NutritionTarget | null
  householdId?: string
  currentUserId?: string
  selectedMemberId?: string
  selectedMemberType?: 'user' | 'profile'
  logDate?: string
  slotViolationsByDay?: Map<number, Map<string, { count: number; hasAllergy: boolean }>>
  /** The household's saved weekly grocery budget, confirmed or changed before generating. */
  weeklyBudget?: number | null
  onEditBudget?: (budget: number | null) => Promise<void>
}

/**
 * Week grid orchestrating DayCards.
 * Mobile: horizontal DayCarousel with scroll-snap.
 * Desktop (md+): vertical scrollable stack of all 7 DayCards.
 *
 * Each slot shows the portions of the people eating it (useNutritionGaps).
 */
export function PlanGrid({
  planId,
  weekStart,
  weekStartDay,
  memberTarget,
  householdId,
  currentUserId,
  selectedMemberId,
  selectedMemberType,
  logDate,
  slotViolationsByDay,
  weeklyBudget,
  onEditBudget,
}: PlanGridProps) {
  // The meals shown: no Snacks row when the household does not plan snacks
  const { slotNames } = usePlanSnacks()
  const { data: slots = [] } = useMealPlanSlots(planId)
  const { data: meals = [] } = useMeals()
  const { data: allRecipes = [], isPending: recipesLoading } = useRecipes()
  const { data: recipeMacros } = useRecipeMacros()
  const { data: inventoryItems = [] } = useInventoryItems()
  const pickerHouseFoods = useMemo(() => houseFoods(inventoryItems, todayString()), [inventoryItems])
  // What is left of a recipe in the inventory, to be used before the meal is taken as just eaten up
  const packOf = (recipeId: string | null) => recipeId === null ? undefined : pickerHouseFoods.find(food =>
    food.kind === 'leftover' && inventoryItems.some(item => item.id === food.id && item.leftover_from_recipe_id === recipeId))
  const navigate = useNavigate()
  const assignSlot = useAssignSlot()
  const swapSlots = useSwapSlots()
  const assignInventoryItem = useAssignInventoryItem(weekStart)
  const clearSlot = useClearSlot()
  const holdSlot = useHoldSlot()
  const toggleLock = useToggleLock()
  const lockWeek = useLockWeek()
  const lockableSlots = slots.filter(s => s.meal_id && s.leftover_of_day == null && !s.cooked_on)
  const weekLocked = lockableSlots.length > 0 && lockableSlots.every(s => s.is_locked)
  const getOrCreateMealForRecipe = useGetOrCreateMealForRecipe()
  const queryClient = useQueryClient()

  const recipeById = useMemo(() => new Map(allRecipes.map(r => [r.id, r])), [allRecipes])

  function getSlotFreezerFriendly(slot: SlotWithMeal): boolean {
    if (!slot.meals) return false
    const recipeItem = slot.meals.meal_items?.find(mi => mi.item_type === 'recipe')
    if (!recipeItem) return false
    return recipeById.get(recipeItem.item_id)?.freezer_friendly === true
  }

  // Generation hooks
  const generatePlan = useGeneratePlan()
  const { data: latestGeneration } = useLatestGeneration(planId, generatePlan.isPending)
  const pregnancySafety = (latestGeneration?.constraint_snapshot as { pregnancySafety?: { active?: boolean; checked?: boolean } } | null | undefined)?.pregnancySafety
  const pregnancyUnchecked = !!pregnancySafety?.active && !pregnancySafety.checked
  const { gaps, lightMeals = [], members: memberPortions, eatersBySlotId, cookScaleBySlotId, plannedCookScaleBySlotId, targetsBySlotId, awaySlotsByMember, guestsBySlotId, guestsByMeal } = useNutritionGaps(planId, weekStart)

  const swapSuggestions = useMemo(() => {
    if (gaps.length === 0 || !slots.length || !meals.length) return []
    const slotMeals = slots
      .filter(s => s.meals)
      .map(s => s.meals!)
    const allMeals = [...slotMeals, ...meals.filter(m => !slotMeals.some(sm => sm.id === m.id))] as (Meal & { meal_items: MealItem[] })[]
    return computeSwapSuggestions(gaps, slots, allMeals, weekStart, weekStartDay)
  }, [gaps, slots, meals, weekStart, weekStartDay])

  const handleApplySwap = useCallback((swap: SwapSuggestion) => {
    const slotOrder = DEFAULT_SLOTS.indexOf(swap.slotName as typeof DEFAULT_SLOTS[number])
    const order = slotOrder >= 0 ? slotOrder : DEFAULT_SLOTS.length
    assignSlot.mutate({
      planId,
      dayIndex: swap.dayIndex,
      slotName: swap.slotName,
      slotOrder: order,
      mealId: swap.mealId,
      isOverride: true,
    })
  }, [planId, assignSlot])

  const [activeJobId, setActiveJobId] = useState<string | null>(null)
  const [generationError, setGenerationError] = useState<string | null>(null)
  const [batchPrepOpen, setBatchPrepOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [reassignmentToast, setReassignmentToast] = useState<string | null>(null)
  const [priorityOrder] = useState<string[]>(() =>
    householdId ? getPriorityOrder(householdId) : []
  )

  const { data: activeJob } = useGenerationJob(activeJobId)

  // While the invoke request is still open the client has no jobId yet;
  // the polled latest row is the only view of the running job's progress.
  const liveJob = activeJob
    ?? (generatePlan.isPending && latestGeneration?.status === 'running' ? latestGeneration : null)

  const isGenerating = activeJob?.status === 'running' || generatePlan.isPending
  const isGenerationComplete = activeJob?.status === 'done' || activeJob?.status === 'partial'
  const isTimeout = activeJob?.status === 'timeout'

  // On job completion: refresh slot data and clear job
  useEffect(() => {
    if (activeJob?.status === 'done' || activeJob?.status === 'partial' || activeJob?.status === 'timeout' || activeJob?.status === 'error') {
      queryClient.invalidateQueries({ queryKey: ['meal-plan-slots', planId] })
      queryClient.invalidateQueries({ queryKey: ['plan-generation'] })
      if (activeJob.status === 'error') {
        setGenerationError('Plan generation failed. Try again.')
      }
      setTimeout(() => setActiveJobId(null), 2000)
    }
  }, [activeJob?.status, planId, queryClient])

  // Safety net: if the edge function hard-crashes it never writes a terminal
  // status, leaving the row stuck in 'running' and the progress bar spinning
  // forever. Fail it once it exceeds the wall-clock budget with margin.
  const MAX_GENERATION_MS = 5 * 60 * 1000
  // A plan still being made (the app was reloaded or put away mid-run) is
  // followed again, so the page shows its progress instead of a Generate
  // button that would start a second run.
  const followedJobIds = useRef(new Set<string>())
  useEffect(() => {
    if (activeJobId) followedJobIds.current.add(activeJobId)
  }, [activeJobId])
  useEffect(() => {
    if (activeJobId || latestGeneration?.status !== 'running') return
    if (followedJobIds.current.has(latestGeneration.id)) return
    if (Date.now() - new Date(latestGeneration.created_at).getTime() > 160 * 1000) return
    setActiveJobId(latestGeneration.id)
  }, [activeJobId, latestGeneration?.status, latestGeneration?.created_at, latestGeneration?.id])
  useEffect(() => {
    if (activeJob?.status !== 'running' || !activeJob.created_at) return
    const age = Date.now() - new Date(activeJob.created_at).getTime()
    const remaining = Math.max(0, MAX_GENERATION_MS - age)
    const t = setTimeout(() => {
      setGenerationError('Plan generation timed out. Try again.')
      setActiveJobId(null)
    }, remaining + 1000)
    return () => clearTimeout(t)
  }, [activeJob?.status, activeJob?.created_at, activeJob?.id, MAX_GENERATION_MS])

  const handleGenerate = useCallback(async (options?: GenerateOptions) => {
    if (!planId) return
    setGenerationError(null)
    try {
      const result = await generatePlan.mutateAsync({
        planId,
        weekStart,
        priorityOrder: householdId ? getPriorityOrder(householdId) : priorityOrder,
        inventoryFocus: options?.inventoryFocus,
        weekIdeas: options?.weekIdeas,
        weeklyBudget: options?.weeklyBudget ?? undefined,
        includeShoppingList: options?.includeShoppingList,
        cheaperSwaps: options?.cheaperSwaps,
      })
      setActiveJobId(result.jobId)
    } catch (err) {
      if (err instanceof GenerationRefused) {
        setGenerationError(err.message)
        return
      }
      // The gateway often returns 502 while the job keeps running — or even
      // finishes — in the background. Adopt the latest job whether it's still
      // running OR already succeeded; only show an error if it truly failed or
      // no job row exists (a retry would burn a rate-limit slot).
      const { data: latestJob } = await supabase
        .from('plan_generations')
        .select('id, status')
        .eq('plan_id', planId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (latestJob && latestJob.status !== 'error') {
        setActiveJobId(latestJob.id)
      } else {
        setGenerationError('Plan generation failed. Try again.')
      }
    }
  }, [planId, weekStart, householdId, priorityOrder, generatePlan])

  const suggestedRecipes = useMemo(() => {
    const snapshot = latestGeneration?.constraint_snapshot as Record<string, unknown> | undefined
    return (snapshot?.suggestedRecipes as { name: string; prepMinutes: number; description: string; mealType?: string }[] | undefined) ?? []
  }, [latestGeneration])

  const budgetNote = useMemo(() => {
    const snapshot = latestGeneration?.constraint_snapshot as Record<string, unknown> | null | undefined
    return planBudgetNote(snapshot?.budget)
  }, [latestGeneration])

  const listNote = useMemo(() => {
    const snapshot = latestGeneration?.constraint_snapshot as Record<string, unknown> | null | undefined
    return shoppingListNote(snapshot?.shoppingListCounted, snapshot?.shoppingListUsed)
  }, [latestGeneration])

  const stockNote = useMemo(() => {
    const snapshot = latestGeneration?.constraint_snapshot as Record<string, unknown> | null | undefined
    return onlyWhatWeHaveNote(snapshot?.onlyWhatWeHave, weekStart, (dayIndex, slotName) =>
      slots.some(slot => slot.day_index === dayIndex && slot.slot_name.toLowerCase() === slotName.toLowerCase() && !!slot.meal_id))
  }, [latestGeneration, weekStart, slots])

  // Suggestion data — fetched once for the whole grid
  const today = logDate ?? localToday()
  const { data: targets } = useNutritionTargets(householdId)
  const typicalSeconds = useTypicalGenerationSeconds()
  const anyonePregnant = (targets ?? []).some(row => isCurrentlyPregnant(row, new Date()))
  const { data: householdMembers } = useHouseholdMembers()
  const { data: memberProfiles } = useMemberProfiles()
  const { data: scheduleSlots } = useHouseholdSchedules(householdId)
  const { data: scheduleExceptions } = useScheduleExceptions(householdId, weekStart)

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const hm of householdMembers ?? []) {
      const name = hm.profiles?.display_name ?? hm.user_id.slice(0, 8)
      map.set(hm.user_id, name)
    }
    for (const mp of memberProfiles ?? []) {
      map.set(mp.id, mp.name ?? mp.id.slice(0, 8))
    }
    return map
  }, [householdMembers, memberProfiles])

  // Base weekly pattern with this week's date-specific overrides applied
  const effectiveScheduleSlots = useMemo(
    () => applyExceptions(scheduleSlots ?? [], scheduleExceptions ?? []),
    [scheduleSlots, scheduleExceptions]
  )

  const slotSchedulesByDay = useMemo(() => {
    // Both lists must be loaded: a roster of only children would read as nobody home to cook
    if (!effectiveScheduleSlots.length || !householdMembers || !memberProfiles) return undefined
    const roster = [
      ...householdMembers.map(hm => ({ id: hm.user_id, isChild: false })),
      ...memberProfiles.map(mp => ({ id: mp.id, isChild: !!mp.is_child })),
    ]
    const grid = buildHouseholdGrid(effectiveScheduleSlots, roster)
    const byDay = new Map<number, Map<string, ScheduleStatus>>()
    for (const [key, status] of grid) {
      const [dayStr, ...slotParts] = key.split(':')
      const dayOfWeek = Number(dayStr)
      if (!byDay.has(dayOfWeek)) byDay.set(dayOfWeek, new Map())
      // Normalise 'Snack' → 'Snacks' to match DEFAULT_SLOTS in src/utils/mealPlan.ts (D-09, cdf039b baseline)
      const slotName = slotParts.join(':')
      byDay.get(dayOfWeek)!.set(slotName === 'Snack' ? 'Snacks' : slotName, status)
    }
    return byDay
  }, [effectiveScheduleSlots, householdMembers, memberProfiles])

  const slotTooltipsByDay = useMemo(() => {
    if (!effectiveScheduleSlots.length) return undefined
    const tooltips = buildHouseholdTooltips(effectiveScheduleSlots, memberNameById)
    const byDay = new Map<number, Map<string, string>>()
    for (const [key, text] of tooltips) {
      const [dayStr, ...slotParts] = key.split(':')
      const dayOfWeek = Number(dayStr)
      if (!byDay.has(dayOfWeek)) byDay.set(dayOfWeek, new Map())
      const slotName = slotParts.join(':')
      byDay.get(dayOfWeek)!.set(slotName === 'Snack' ? 'Snacks' : slotName, text)
    }
    return byDay
  }, [effectiveScheduleSlots, memberNameById])

  // A phone opens on today's day; another week opens on its first day
  const [currentDayIndex, setCurrentDayIndex] = useState(() => todayIndexInWeek(weekStart, todayString()))
  const [shownWeekStart, setShownWeekStart] = useState(weekStart)
  if (shownWeekStart !== weekStart) {
    setShownWeekStart(weekStart)
    setCurrentDayIndex(todayIndexInWeek(weekStart, todayString()))
  }
  // On a phone: one day at a time, or the whole week as a list
  const [phoneView, setPhoneViewState] = useState<'day' | 'week'>(() => {
    try {
      return localStorage.getItem('plan-phone-view') === 'week' ? 'week' : 'day'
    } catch {
      return 'day'
    }
  })
  function setPhoneView(view: 'day' | 'week') {
    setPhoneViewState(view)
    try {
      localStorage.setItem('plan-phone-view', view)
    } catch {
      // Storage refused: the choice lasts this visit
    }
  }
  const [dayEditorIndex, setDayEditorIndex] = useState<number | null>(null)
  // The one meal the household asked for alternatives to
  const [alternativeFor, setAlternativeFor] = useState<{ slotId: string; mealId: string; mealName: string } | null>(null)
  // The planned meal whose recipe is shown in a card over the page
  const [peekRecipeId, setPeekRecipeId] = useState<string | null>(null)
  const [peekScale, setPeekScale] = useState<number | undefined>(undefined)
  // The slot whose portions the card shows, worked out afresh so a change made on the card shows at once
  const [peekPortionSlotId, setPeekPortionSlotId] = useState<string | null>(null)
  const peekPortionSlot = peekPortionSlotId ? slots.find(slot => slot.id === peekPortionSlotId) : undefined
  const peekPortions: PortionGroup[] = peekPortionSlot && eatersBySlotId ? cookBreakdown(peekPortionSlot, slots, eatersBySlotId, weekStart, guestsBySlotId).groups : []
  const [peekSlot, setPeekSlot] = useState<{ id: string; make_day_before?: boolean } | null>(null)
  // A course opened from the plan: its make day is kept on it
  const [peekCourseId, setPeekCourseId] = useState<string | null>(null)
  // Opening a meal's recipe also remembers the meal, for "Add to plan" on a recipe
  const viewRecipe = (recipeId: string) => {
    const planned = slots.filter(slot => slotRecipeId(slot) === recipeId)
    const slot = planned.find(candidate => isCookedSlot(candidate)) ?? planned[0]
    if (slot) rememberPlanSlot({ weekStart, dayIndex: slot.day_index, slotName: slot.slot_name })
    setPeekScale(slot ? cookScaleBySlotId?.get(slot.id) : undefined)
    setPeekPortionSlotId(slot?.id ?? null)
    // The meal cooked from it: where "make it the day before" is kept
    setPeekSlot(slot && isCookedSlot(slot) ? { id: slot.id, make_day_before: slot.make_day_before } : null)
    setPeekCourseId(null)
    setPeekRecipeId(recipeId)
  }
  const portionShares = usePortionShares()
  // A course of a meal: its own recipe, changed for this week like the meal's, made for the people having it
  const viewCourse = (side: SlotSide) => {
    if (!side.recipe_id) return
    const slot = slots.find(candidate => candidate.day_index === side.day_index && candidate.slot_name === side.slot_name)
    const makes = allRecipes.find(recipe => recipe.id === side.recipe_id)?.servings
    const eaterIds = slot ? [...(eatersBySlotId?.get(slot.id) ?? []).map(eater => eater.memberId), ...guestIds(guestsBySlotId?.get(slot.id))] : []
    const people = sidePeople(side, eaterIds, portionShares)
    setPeekScale(makes && makes > 0 && people > 0 ? people / makes : undefined)
    setPeekPortionSlotId(null)
    setPeekSlot(null)
    setPeekCourseId(side.id)
    setPeekRecipeId(side.recipe_id)
  }
  const [confirmScheduleOpen, setConfirmScheduleOpen] = useState(false)
  const [pickerState, setPickerState] = useState<{
    dayIndex: number
    slotName: string
    isSwap: boolean
  } | null>(null)

  // The first days of a week can eat what the week before cooked last
  const { data: lastWeek } = useLastWeekMeals(householdId, weekStart, pickerState !== null && pickerState.dayIndex < LEFTOVER_MAX_DAYS)

  const [logModalState, setLogModalState] = useState<{
    slot: SlotWithMeal
    suggestedServings?: number
  } | null>(null)

  // Drag-and-drop state
  const [activeSlot, setActiveSlot] = useState<SlotWithMeal | null>(null)
  // An "Also making" entry being dragged to another day
  const [activeExtra, setActiveExtra] = useState<PlanExtraWithRecipe | null>(null)
  const updateExtra = useUpdatePlanExtra()
  const [pendingSlots, setPendingSlots] = useState<SlotWithMeal[] | null>(null)
  const [pendingDrop, setPendingDrop] = useState<{
    sourceSlot: SlotWithMeal
    targetSlot: SlotWithMeal
    targetDayIndex: number
    targetSlotName: string
  } | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { distance: 8 } }),
  )

  // Use optimistic slots when available, with the values worked out for each
  // card (SlotDisplay): how many times its recipe has to be made, the later
  // meals that eat its leftovers, and what a meal left open should provide.
  const displaySlots = useMemo(
    () => {
      const shown = pendingSlots ?? slots
      return shown.map(slot => ({
        ...slot,
        cook_scale: cookScaleBySlotId?.get(slot.id),
        cook_servings_set: cookServingsSet(slot),
        leftover_for: slot.meal_id ? leftoversFedBy(shown, slot, weekStart) : [],
        open_targets: targetsBySlotId?.get(slot.id),
      }))
    },
    [pendingSlots, slots, cookScaleBySlotId, targetsBySlotId, weekStart],
  )
  const openMealCount = slots.filter(slot => isOpenSlot(slot)).length

  // Changing a planned (not leftover) meal: the picker can suggest close alternatives
  const pickerAlternativeSlot = pickerState?.isSwap
    ? slots.find(slot => slot.day_index === pickerState.dayIndex && slot.slot_name === pickerState.slotName && slot.meal_id && slot.leftover_of_day == null)
    : undefined
  // A snack can be suggested anywhere: empty, or eating an earlier snack's leftovers
  const pickerSnackSlot = pickerState && pickerState.slotName === 'Snacks' && !pickerAlternativeSlot
    ? slots.find(slot => slot.day_index === pickerState.dayIndex && slot.slot_name === 'Snacks') ?? null
    : undefined

  // Saving what was tapped in the picker: it says so, and says when it could not
  const [pickerSave, setPickerSave] = useState<'idle' | 'saving' | 'failed'>('idle')
  async function saveChoice(save: () => Promise<void>) {
    if (pickerSave === 'saving') return
    setPickerSave('saving')
    try {
      await save()
      setPickerSave('idle')
    } catch {
      setPickerSave('failed')
    }
  }

  function openPicker(dayIndex: number, slotName: string, isSwap: boolean) {
    setPickerSave(state => (state === 'saving' ? state : 'idle'))
    setPickerState({ dayIndex, slotName, isSwap })
  }

  async function handleRecipeSelect(recipeId: string) {
    if (!pickerState) return
    const { dayIndex, slotName, isSwap } = pickerState

    const slotOrder = DEFAULT_SLOTS.indexOf(slotName as typeof DEFAULT_SLOTS[number])
    const order = slotOrder >= 0 ? slotOrder : DEFAULT_SLOTS.length

    const mealId = await getOrCreateMealForRecipe.mutateAsync(recipeId)
    await assignSlot.mutateAsync({
      planId,
      dayIndex,
      slotName,
      slotOrder: order,
      mealId,
      isOverride: isSwap,
    })
    setPickerState(null)
  }

  async function handleHouseFoodSelect(inventoryItemId: string) {
    if (!pickerState) return
    const { dayIndex, slotName, isSwap } = pickerState
    const slotOrder = DEFAULT_SLOTS.indexOf(slotName as typeof DEFAULT_SLOTS[number])
    await assignInventoryItem.mutateAsync({
      planId,
      dayIndex,
      slotName,
      slotOrder: slotOrder >= 0 ? slotOrder : DEFAULT_SLOTS.length,
      inventoryItemId,
      isOverride: isSwap,
    })
    setPickerState(null)
  }

  async function handleHold(hold: SlotHold) {
    if (!pickerState) return
    const { dayIndex, slotName } = pickerState
    const slotOrder = DEFAULT_SLOTS.indexOf(slotName as typeof DEFAULT_SLOTS[number])
    await holdSlot.mutateAsync({
      planId,
      dayIndex,
      slotName,
      slotOrder: slotOrder >= 0 ? slotOrder : DEFAULT_SLOTS.length,
      hold,
    })
    setPickerState(null)
  }

  function handleLeftover(source: LeftoverSource) {
    const sourceSlot = slots.find(s => s.day_index === source.dayIndex && s.slot_name === source.slotName)
    return handleHold({
      kind: 'leftover',
      sourceDayIndex: source.dayIndex,
      sourceSlotName: source.slotName,
      sourceMealId: sourceSlot?.meal_id ?? null,
      note: `from ${slotLabel(weekStart, source.dayIndex, source.slotName)}`,
    })
  }

  function handleLastWeek(source: LastWeekOption) {
    // Kept in the inventory (a frozen pack): planned from there, so it is counted down and thawed
    if (source.pack) return handleHouseFoodSelect(source.pack.id)
    return handleHold({
      kind: 'last_week',
      cookedOn: source.cookedOn,
      mealId: source.mealId,
      note: `from last week's ${slotLabel(source.cookedOn, 0, source.slotName)}`,
    })
  }

  async function handleCreateTypedMeal(name: string) {
    if (!pickerState) return
    const slotName = pickerState.slotName === 'Snack' ? 'Snacks' : pickerState.slotName
    const { data, error } = await supabase.functions.invoke('create-recipe-from-suggestion', {
      body: { name, mealTypes: [slotName] },
    })
    if (error || !data?.success || data.warning) {
      // A recipe saved without its ingredients would sit in the slot at 0 kcal
      if (data?.recipeId) await supabase.from('recipes').delete().eq('id', data.recipeId)
      throw new Error(data?.error ?? data?.warning ?? 'The meal could not be made')
    }
    queryClient.invalidateQueries({ queryKey: ['recipes'] })
    await handleRecipeSelect(data.recipeId)
  }

  function handleDragStart(event: DragStartEvent) {
    const extra = event.active.data.current?.extra as PlanExtraWithRecipe | undefined
    if (extra) {
      setActiveExtra(extra)
      return
    }
    const slot = event.active.data.current?.slot as SlotWithMeal
    setActiveSlot(slot)
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    setActiveSlot(null)
    setActiveExtra(null)
    if (!over) return

    // Something to make, dropped on any meal of a day: it moves to that day
    const extra = active.data.current?.extra as PlanExtraWithRecipe | undefined
    if (extra) {
      const dayIndex = (over.data.current as { dayIndex?: number } | undefined)?.dayIndex
      if (dayIndex != null && dayIndex !== extra.day_index) updateExtra.mutate({ id: extra.id, updates: { day_index: dayIndex } })
      return
    }

    const sourceSlot = active.data.current?.slot as SlotWithMeal
    const overData = over.data.current as {
      dayIndex: number
      slotName: string
      currentSlot: SlotWithMeal | null
    }

    // Same slot — no action
    if (sourceSlot.day_index === overData.dayIndex && sourceSlot.slot_name === overData.slotName) return

    // Target is empty: move immediately
    if (!overData.currentSlot?.meal_id) {
      executeMoveToEmpty(sourceSlot, overData.dayIndex, overData.slotName)
      return
    }

    // Target is occupied: show action menu
    setPendingDrop({
      sourceSlot,
      targetSlot: overData.currentSlot,
      targetDayIndex: overData.dayIndex,
      targetSlotName: overData.slotName,
    })
  }

  function executeMoveToEmpty(sourceSlot: SlotWithMeal, targetDayIndex: number, targetSlotName: string) {
    // Optimistic update
    setPendingSlots(prev => {
      const base = prev ?? slots
      return base.map(s => {
        if (s.id === sourceSlot.id) return { ...s, meal_id: null, meals: null }
        if (s.day_index === targetDayIndex && s.slot_name === targetSlotName) {
          return { ...s, meal_id: sourceSlot.meal_id, meals: sourceSlot.meals }
        }
        return s
      })
    })

    const slotOrder = DEFAULT_SLOTS.indexOf(targetSlotName as typeof DEFAULT_SLOTS[number])
    const order = slotOrder >= 0 ? slotOrder : DEFAULT_SLOTS.length

    Promise.all([
      assignSlot.mutateAsync({
        planId,
        dayIndex: targetDayIndex,
        slotName: targetSlotName,
        slotOrder: order,
        mealId: sourceSlot.meal_id!,
        isOverride: false,
      }),
      clearSlot.mutateAsync({ slotId: sourceSlot.id, planId }),
    ]).finally(() => setPendingSlots(null))
  }

  function executeSwap() {
    if (!pendingDrop) return
    const { sourceSlot, targetSlot } = pendingDrop

    // Optimistic update
    setPendingSlots(prev => {
      const base = prev ?? slots
      return base.map(s => {
        if (s.id === sourceSlot.id) return { ...s, meal_id: targetSlot.meal_id, meals: targetSlot.meals }
        if (s.id === targetSlot.id) return { ...s, meal_id: sourceSlot.meal_id, meals: sourceSlot.meals }
        return s
      })
    })
    setPendingDrop(null)

    // Each meal moves with its leftovers mark, servings, sides and lock
    swapSlots.mutateAsync({ slotIdA: sourceSlot.id, slotIdB: targetSlot.id, planId })
      .finally(() => setPendingSlots(null))
  }

  function executeReplace() {
    if (!pendingDrop) return
    const { sourceSlot, targetDayIndex, targetSlotName } = pendingDrop

    // Optimistic update
    setPendingSlots(prev => {
      const base = prev ?? slots
      return base.map(s => {
        if (s.id === sourceSlot.id) return { ...s, meal_id: null, meals: null }
        if (s.day_index === targetDayIndex && s.slot_name === targetSlotName) {
          return { ...s, meal_id: sourceSlot.meal_id, meals: sourceSlot.meals }
        }
        return s
      })
    })
    setPendingDrop(null)

    const slotOrder = DEFAULT_SLOTS.indexOf(targetSlotName as typeof DEFAULT_SLOTS[number])
    const order = slotOrder >= 0 ? slotOrder : DEFAULT_SLOTS.length

    Promise.all([
      assignSlot.mutateAsync({
        planId,
        dayIndex: targetDayIndex,
        slotName: targetSlotName,
        slotOrder: order,
        mealId: sourceSlot.meal_id!,
        isOverride: false,
      }),
      clearSlot.mutateAsync({ slotId: sourceSlot.id, planId }),
    ]).finally(() => setPendingSlots(null))
  }

  function handleDropCancel() {
    setPendingDrop(null)
  }

  // Moving a meal by tapping, for phones where dragging fights with scrolling:
  // "Move or swap" on a meal, then a tap on where it goes (any day)
  const [movingSlot, setMovingSlot] = useState<SlotWithMeal | null>(null)
  function handleMoveHere(dayIndex: number, slotName: string, currentSlot: SlotWithMeal | null) {
    const source = movingSlot
    setMovingSlot(null)
    if (!source || (source.day_index === dayIndex && source.slot_name === slotName)) return
    if (!currentSlot?.meal_id) {
      executeMoveToEmpty(source, dayIndex, slotName)
      return
    }
    setPendingDrop({ sourceSlot: source, targetSlot: currentSlot, targetDayIndex: dayIndex, targetSlotName: slotName })
  }

  function handleToggleLock(slotId: string, isLocked: boolean) {
    toggleLock.mutate({ slotId, isLocked, planId })
  }

  // The person the cards are about: whoever is picked in "Targets for", or the
  // signed-in user. Their portion and their share of each meal are shown.
  const focusMemberId = selectedMemberId || currentUserId

  // Per-slot portions keyed by "dayIndex:slotName": the servings of the meal
  // each person eating it takes, that person first.
  const slotSuggestionsMap = useMemo<Map<string, PortionResult | null>>(() => {
    const map = new Map<string, PortionResult | null>()
    if (!focusMemberId || !eatersBySlotId) return map

    for (const slot of displaySlots) {
      const eaters = eatersBySlotId.get(slot.id)
      if (!slot.meals || !eaters || eaters.length === 0) continue
      const suggestions = eaters
        .map(eater => ({
          memberId: eater.memberId,
          memberName: eater.memberId === currentUserId ? 'You' : eater.memberName,
          fullName: eater.memberName,
          memberType: eater.memberType,
          percentage: null,
          servings: eater.servings,
          hasMacroWarning: false,
          familyServing: eater.familyServing,
        }))
        .sort((a, b) => Number(b.memberId === focusMemberId) - Number(a.memberId === focusMemberId))
      map.set(`${slot.day_index}:${slot.slot_name}`, { suggestions, leftoverPercentage: 0 })
    }

    return map
  }, [displaySlots, eatersBySlotId, currentUserId, focusMemberId])

  // Group slots by day_index
  const slotsByDay: Record<number, typeof displaySlots> = {}
  for (let i = 0; i < DAY_COUNT; i++) {
    slotsByDay[i] = displaySlots.filter(s => s.day_index === i)
  }

  // Compute pendingDropSlotKey for DropActionMenu positioning
  const pendingDropSlotKey = pendingDrop
    ? `${pendingDrop.targetDayIndex}:${pendingDrop.targetSlotName}`
    : null

  const { data: awayMeals } = useAwayMeals(planId)
  const { data: slotSides } = useSlotSides(planId)
  const plannedRecipes = [...new Set([
    ...slots.flatMap(slot => slot.meals?.meal_items.filter(item => item.item_type === 'recipe').map(item => item.item_id) ?? []),
    ...(slotSides ?? []).map(side => side.recipe_id),
  ])].flatMap(id => (id && recipeById.get(id)) || [])
  const { data: planExtras } = usePlanExtras(planId)
  // The day whose "add something to make" form is open
  const [addingExtraDay, setAddingExtraDay] = useState<number | null>(null)
  const removeSide = useRemoveSlotSide()
  // The meal whose "add something to go with it" form is open on the desktop grid
  const [addingSideSlot, setAddingSideSlot] = useState<{ dayIndex: number; slotName: string } | null>(null)
  const setFreezerPortions = useSetSlotFreezerPortions()
  const focusMemberName = (memberProfiles ?? []).find(p => p.id === focusMemberId)?.name
    ?? (householdMembers ?? []).find(hm => hm.user_id === focusMemberId)?.profiles?.display_name
    ?? 'They'
  const dayCards = Array.from({ length: DAY_COUNT }, (_, i) => {
    const daySuggestions = new Map<string, PortionResult | null>()
    const dayFreezerFriendly = new Map<string, boolean>()
    for (const slot of (slotsByDay[i] ?? [])) {
      const key = `${i}:${slot.slot_name}`
      if (slotSuggestionsMap.has(key)) {
        daySuggestions.set(slot.slot_name, slotSuggestionsMap.get(key) ?? null)
      }
      dayFreezerFriendly.set(slot.slot_name, getSlotFreezerFriendly(slot))
    }

    // What the chosen person eats away from home on this day
    const dayAway = (awayMeals ?? []).filter(meal => meal.day_index === i && awayMealMemberId(meal) === focusMemberId)
    // ...and the meals that day their schedule marks them away for
    const dayAwaySlots = (awaySlotsByMember?.get(focusMemberId ?? '') ?? []).filter(slot => slot.dayIndex === i).map(slot => slot.slotName)
    // The meals this day (each can have something added to go with it), and what the chosen person gets of those
    const dayMeals = (slotsByDay[i] ?? []).filter(slot => slot.meals)
    const daySides = (slotSides ?? []).filter(side => side.day_index === i)
    // Cooked meals this day: each can make extra servings for the freezer
    const dayCookedMeals = (slotsByDay[i] ?? []).filter(slot => isCookedSlot(slot))
    const mySides = daySides.filter(side => !(side.not_for ?? []).includes(focusMemberId ?? '') && daySuggestions.get(side.slot_name)?.suggestions.some(s => s.memberId === focusMemberId))

    return (
      <DayCard
        key={i}
        dayIndex={i}
        weekStart={weekStart}
        slotNames={slotNames}
        slots={slotsByDay[i]}
        memberTarget={memberTarget}
        currentUserId={focusMemberId}
        slotSuggestions={daySuggestions}
        eatersBySlotId={eatersBySlotId}
        slotSides={daySides}
        onAssignSlot={slotName => openPicker(i, slotName, false)}
        onClearSlot={slotId => clearSlot.mutate({ slotId, planId })}
        onSwapSlot={slotName => openPicker(i, slotName, true)}
        onLogSlot={(slot, suggestedServings) => setLogModalState({ slot, suggestedServings })}
        onToggleLock={handleToggleLock}
        onSuggestAlternative={slotName => {
          const slot = slots.find(s => s.day_index === i && s.slot_name === slotName)
          if (slot?.meal_id) setAlternativeFor({ slotId: slot.id, mealId: slot.meal_id, mealName: slot.meals?.name ?? slotName })
        }}
        pendingDropSlotKey={pendingDropSlotKey}
        onDropSwap={executeSwap}
        onDropReplace={executeReplace}
        onDropCancel={handleDropCancel}
        onMoveSlot={setMovingSlot}
        movingSlotId={movingSlot?.id ?? null}
        onMoveHere={handleMoveHere}
        slotViolations={slotViolationsByDay?.get(i)}
        slotSchedules={slotSchedulesByDay?.get(dayOfWeekFor(weekStart, i))}
        slotTooltips={slotTooltipsByDay?.get(dayOfWeekFor(weekStart, i))}
        slotFreezerFriendly={dayFreezerFriendly}
        onCookSlot={(_slotId, mealId) => {
          const scale = cookScaleBySlotId?.get(_slotId)
          const cooked = slots.find(slot => slot.id === _slotId)
          const freezer = isCookedSlot(cooked) ? cooked?.freezer_portions ?? 0 : 0
          navigate(`/cook/${mealId}?slotId=${_slotId}${scale ? `&scale=${scale.toFixed(2)}` : ''}${freezer > 0 ? `&freezer=${freezer}` : ''}`)
        }}
        onViewRecipe={viewRecipe}
        onViewCourse={viewCourse}
        onEditSchedule={householdId ? () => setDayEditorIndex(i) : undefined}
        onAddAlsoMaking={() => setAddingExtraDay(i)}
        absentLabel={focusMemberId === currentUserId ? "You're away for this meal" : `${focusMemberName} is away for this meal`}
        awayTotal={dayAway.length + mySides.length > 0 ? {
          calories: [...dayAway, ...mySides].reduce((sum, meal) => sum + Number(meal.calories), 0),
          protein: [...dayAway, ...mySides].reduce((sum, meal) => sum + Number(meal.protein_g), 0),
          fat: [...dayAway, ...mySides].reduce((sum, meal) => sum + Number(meal.fat_g), 0),
          carbs: [...dayAway, ...mySides].reduce((sum, meal) => sum + Number(meal.carbs_g), 0),
        } : undefined}
        footer={
          <>
            {dayCookedMeals.map(slot => (
              <div key={slot.id} className="mt-3">
                <FreezerPortions
                  slotName={slot.slot_name}
                  portions={slot.freezer_portions ?? 0}
                  onChange={portions => setFreezerPortions.mutate({ slotId: slot.id, portions, planId })}
                />
              </div>
            ))}
            {dayMeals.map(slot => (
              <SideEditor
                key={slot.id}
                planId={planId}
                dayIndex={i}
                slotName={slot.slot_name}
                mealName={slot.meals?.name ?? slot.slot_name}
                sides={daySides.filter(side => side.slot_name === slot.slot_name)}
                eaters={(eatersBySlotId?.get(slot.id) ?? []).map(eater => ({ id: eater.memberId, name: eater.memberName }))}
                onViewCourse={viewCourse}
              />
            ))}
            {focusMemberId && (dayAwaySlots.length > 0 || dayAway.length > 0) && (
              <AwayMealEditor
                slotNames={dayAwaySlots}
                planId={planId}
                dayIndex={i}
                memberId={focusMemberId}
                memberType={selectedMemberId ? (selectedMemberType ?? 'user') : 'user'}
                memberLabel={focusMemberId === currentUserId ? 'You' : focusMemberName}
                meals={dayAway}
              />
            )}
            <AlsoMaking
              planId={planId}
              dayIndex={i}
              entries={(planExtras ?? []).filter(extra => extra.day_index === i)}
              adding={addingExtraDay === i}
              onAddingChange={adding => setAddingExtraDay(adding ? i : null)}
              weekStart={weekStart}
            />
          </>
        }
      />
    )
  })

  const eaterIdsBySlotId = new Map([...(eatersBySlotId ?? [])].map(([slotId, eaters]) => [slotId, [...eaters.map(eater => eater.memberId), ...guestIds(guestsBySlotId?.get(slotId))]] as [string, string[]]))

  return (
    <WeekSidesContext.Provider value={{ planId, weekStart, slots, eaterIdsBySlotId, guestsBySlotId, guestsByMeal }}>
      {/* Generation controls */}
      <div className="flex flex-col gap-2 mb-4">
        <div className="flex items-center gap-3 flex-wrap">
          <GeneratePlanButton
            onGenerate={householdId ? () => setConfirmScheduleOpen(true) : () => handleGenerate()}
            isGenerating={isGenerating}
            isComplete={isGenerationComplete}
          />
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            aria-label="Talk the week through"
            className="btn"
          >
            Talk it through
          </button>
          <BatchPrepButton
            onClick={() => setBatchPrepOpen(true)}
            disabled={slots.filter(s => s.meal_id).length === 0}
          />
          {lockableSlots.length > 0 && (
            <button
              type="button"
              onClick={() => lockWeek.mutate({ planId, isLocked: !weekLocked })}
              disabled={lockWeek.isPending || isGenerating}
              aria-pressed={weekLocked}
              title={weekLocked ? 'Every meal is locked: Generate will not change this week' : 'Lock every meal so Generate leaves this week as it is'}
              className="btn"
            >
              {weekLocked ? 'Unlock the week' : 'Lock the week'}
            </button>
          )}
          {latestGeneration?.completed_at && (
            <GenerationJobBadge completedAt={latestGeneration.completed_at} />
          )}
          {!isGenerating && slots.some(s => s.meal_id) && (
            <button
              onClick={() => navigate('/grocery')}
              className="btn btn-sm"
            >
              Generate grocery list →
            </button>
          )}
        </div>

        {(isGenerating || isTimeout) && (
          <GenerationProgressBar
            passCount={liveJob?.pass_count ?? 0}
            startedAt={liveJob?.created_at}
            typicalSeconds={typicalSeconds}
            pregnancyCheck={anyonePregnant}
            isVisible={isGenerating || isTimeout}
            isTimeout={isTimeout}
          />
        )}

        {!isGenerating && budgetNote && (
          <p className={`text-xs font-sans ${budgetNote.over ? 'text-amber-700 dark:text-amber-400' : 'text-text/60'}`}>
            {budgetNote.text}
          </p>
        )}

        {!isGenerating && listNote && (
          <p className="text-xs font-sans text-text/60" data-testid="shopping-list-note">{listNote}</p>
        )}

        {!isGenerating && stockNote && (
          <div className="text-xs font-sans text-text/60" data-testid="only-what-we-have-note">
            <p>{stockNote.text}</p>
            {stockNote.emptied.length > 0 && (
              <ul className="list-disc pl-5 text-amber-700 dark:text-amber-400">
                {stockNote.emptied.map(line => <li key={line}>{line}</li>)}
              </ul>
            )}
          </div>
        )}

        {!generatePlan.isPending && (
          <HouseSwapsNote planId={planId} plannedRecipes={plannedRecipes} snapshot={latestGeneration?.constraint_snapshot as Record<string, unknown> | null | undefined} />
        )}

        {pregnancyUnchecked && (
          <div role="alert" className="bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-sm rounded-[--radius-card] px-4 py-3 font-sans">
            Not pregnancy-safety checked. Regenerate or review.
          </div>
        )}

        {generationError && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-[--radius-card] px-4 py-3 font-sans">
            {generationError}
          </div>
        )}

      </div>

      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        {/* MOBILE — day-pill scrubber + DayCard for the selected day */}
        <div className="md:hidden">
          <div className="seg mb-2" role="group" aria-label="Show the plan by">
            <button type="button" className={phoneView === 'day' ? 'active' : ''} aria-pressed={phoneView === 'day'} onClick={() => setPhoneView('day')}>Day</button>
            <button type="button" className={phoneView === 'week' ? 'active' : ''} aria-pressed={phoneView === 'week'} onClick={() => setPhoneView('week')} data-testid="plan-week-view">Week</button>
          </div>
          {phoneView === 'week' ? (
            <WeekList
              weekStart={weekStart}
              slotNames={slotNames}
              todayDateStr={todayString()}
              slots={displaySlots}
              onOpenDay={dayIndex => { setCurrentDayIndex(dayIndex); setPhoneView('day') }}
            />
          ) : (
          <>
          <DayPills
            weekStart={weekStart}
            todayDateStr={todayString()}
            currentDayIndex={currentDayIndex}
            onSelect={setCurrentDayIndex}
          />
          <div className="mt-4">
            {isGenerating ? (
              <div
                data-testid={`shimmer-day-${currentDayIndex}`}
                className="flex flex-col gap-2 p-4 bg-paper-2"
                style={{ border: '1px solid var(--rule-soft)' }}
              >
                {slotNames.map(slotName => {
                  const slot = displaySlots.find(s => s.day_index === currentDayIndex && s.slot_name === slotName)
                  if (slot?.is_locked && slot.meal_id) {
                    return (
                      <SlotCard
                        key={slotName}
                        slotName={slotName}
                        slot={slot}
                        isLocked
                        onAssign={() => {}}
                        onClear={() => {}}
                        onSwap={() => {}}
                      />
                    )
                  }
                  return <SlotShimmer key={slotName} />
                })}
              </div>
            ) : (
              <>
                {movingSlot && (
                  <div className="card mb-2 flex items-center justify-between gap-2" data-testid="moving-banner" style={{ padding: '8px 12px' }}>
                    <span className="text-sm">
                      Moving <strong>{movingSlot.meals?.name ?? movingSlot.slot_name}</strong>: pick a day, then tap where it goes.
                    </span>
                    <button type="button" className="btn btn-sm" onClick={() => setMovingSlot(null)}>Cancel</button>
                  </div>
                )}
                {dayCards[currentDayIndex]}
              </>
            )}
          </div>
          </>
          )}
        </div>

        {/* DESKTOP — ruled plan grid: a row for each day, a column for each meal */}
        <div className="hidden md:block">
          {isGenerating ? (
            <div className={slotNames.length === 3 ? 'plan-grid three-meals' : 'plan-grid'}>
              <div className="ghead" style={{ borderRight: '2px solid var(--rule-c)' }}>&nbsp;</div>
              {slotNames.map(slotName => (
                <div key={`gh-${slotName}`} className="ghead">
                  <div className="lab">{slotName}</div>
                </div>
              ))}
              {Array.from({ length: 7 }, (_, di) => (
                <Fragment key={`row-${di}`}>
                  <div className="gday">&nbsp;</div>
                  {slotNames.map(slotName => {
                    const slot = displaySlots.find(s => s.day_index === di && s.slot_name === slotName)
                    return (
                      <div key={`shim-${slotName}-${di}`} className="gcell" data-testid={`shimmer-cell-${di}-desktop`}>
                        {slot?.is_locked && slot.meal_id ? (
                          <SlotCard
                            slotName={slotName}
                            slot={slot}
                            isLocked
                            onAssign={() => {}}
                            onClear={() => {}}
                            onSwap={() => {}}
                          />
                        ) : (
                          <SlotShimmer />
                        )}
                      </div>
                    )
                  })}
                </Fragment>
              ))}
            </div>
          ) : (
            <DesktopPlanGrid
              weekStart={weekStart}
              slotNames={slotNames}
              slotsByDay={slotsByDay}
              todayDateStr={todayString()}
              weekNumber={weekOfYear(weekStart)}
              weekRange={shortWeekRange(weekStart)}
              slotSchedulesByDay={slotSchedulesByDay}
              slotTooltipsByDay={slotTooltipsByDay}
              slotViolationsByDay={slotViolationsByDay}
              getSlotFreezerFriendly={getSlotFreezerFriendly}
              getSlotEaters={slot =>
                (slotSuggestionsMap.get(`${slot.day_index}:${slot.slot_name}`)?.suggestions ?? [])
                  .map(s => ({ id: s.memberId, name: s.fullName ?? s.memberName }))}
              getSlotPortions={slot => eatersBySlotId?.get(slot.id)}
              getSlotPortion={slot => {
                const eaters = slotSuggestionsMap.get(`${slot.day_index}:${slot.slot_name}`)?.suggestions
                const mine = eaters?.find(s => s.memberId === focusMemberId)
                if (mine) return { name: mine.memberName, servings: mine.servings, familyServing: mine.familyServing }
                // The meal has eaters, and the chosen person is not one of them
                return eaters ? { name: focusMemberId === currentUserId ? 'You' : focusMemberName, servings: 0 } : undefined
              }}
              pendingDropSlotKey={pendingDropSlotKey}
              onAssign={(di, sn) => openPicker(di, sn, false)}
              onSwap={(di, sn) => openPicker(di, sn, true)}
              onClear={(slotId) => clearSlot.mutate({ slotId, planId })}
              onSetFreezerPortions={(slotId, portions) => setFreezerPortions.mutate({ slotId, portions, planId })}
              onToggleLock={handleToggleLock}
              onDropSwap={executeSwap}
              onDropReplace={executeReplace}
              onDropCancel={handleDropCancel}
              onEditDay={householdId ? setDayEditorIndex : undefined}
              onViewRecipe={viewRecipe}
              getSlotSides={slot => (slotSides ?? []).filter(side => side.day_index === slot.day_index && side.slot_name === slot.slot_name)}
              onAddSide={(dayIndex, slotName) => setAddingSideSlot({ dayIndex, slotName })}
              onRemoveSide={sideId => removeSide.mutate(sideId)}
              onViewCourse={viewCourse}
              onAddAlsoMaking={setAddingExtraDay}
              renderAlsoMaking={dayIndex => {
                const entries = (planExtras ?? []).filter(extra => extra.day_index === dayIndex)
                // The form that adds something to one of this day's meals opens in the same row
                const sideSlotName = addingSideSlot?.dayIndex === dayIndex ? addingSideSlot.slotName : null
                const sideMealName = (slotsByDay[dayIndex] ?? []).find(slot => slot.slot_name === sideSlotName)?.meals?.name
                // No row at all for a day with nothing to make, so the days sit together
                if (entries.length === 0 && addingExtraDay !== dayIndex && !sideSlotName) return null
                return (
                  <>
                    {sideSlotName && (
                      <div className="font-sans">
                        <div className="text-xs font-semibold text-text">
                          Add to {sideSlotName}{sideMealName ? ` (${sideMealName})` : ''}
                        </div>
                        <SideForm
                          key={sideSlotName}
                          planId={planId}
                          dayIndex={dayIndex}
                          slotName={sideSlotName}
                          onDone={() => setAddingSideSlot(null)}
                        />
                      </div>
                    )}
                    <AlsoMaking
                      planId={planId}
                      dayIndex={dayIndex}
                      entries={entries}
                      adding={addingExtraDay === dayIndex}
                      onAddingChange={adding => setAddingExtraDay(adding ? dayIndex : null)}
                      weekStart={weekStart}
                    />
                  </>
                )
              }}
            />
          )}
        </div>

        <DragOverlay dropAnimation={{ duration: 200, easing: 'ease-in' }}>
          {activeSlot ? (
            <div className="shadow-xl scale-105 opacity-95">
              <SlotCard
                slotName={activeSlot.slot_name}
                slot={activeSlot}
                onAssign={() => {}}
                onClear={() => {}}
                onSwap={() => {}}
              />
            </div>
          ) : activeExtra ? (
            <div className="shadow-xl rounded-lg px-3 py-2 text-xs font-semibold font-sans text-text" style={{ background: 'var(--paper)', border: '1px solid var(--rule-c)' }}>
              {activeExtra.recipes?.name ?? activeExtra.title ?? 'Something to make'}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* Nutrition gap card — after generation */}
      {(lightMeals.length > 0 || (latestGeneration && (gaps.length > 0 || (memberPortions?.length ?? 0) > 0))) && (
        <div className="mt-4">
          <NutritionGapCard gaps={gaps} lightMeals={lightMeals} weekStart={weekStart} members={memberPortions} openMeals={openMealCount} swapSuggestions={swapSuggestions} onApplySwap={handleApplySwap} />
        </div>
      )}

      {/* Recipe ideas from the planner — for slots the cookbook couldn't fill */}
      {suggestedRecipes.length > 0 && (
        <div className="mt-4">
          <RecipeSuggestionCard
            suggestions={suggestedRecipes}
            onAdd={async (suggestion) => {
              try {
                await addIdeaToRecipes({ ...suggestion, meal_type: (suggestion as { mealType?: string }).mealType ?? null }, householdId!)
              } catch {
                return false
              }
              queryClient.invalidateQueries({ queryKey: ['recipes'] })
              return true
            }}
          />
        </div>
      )}

      {/* Recipe picker modal — outside DndContext.
          Recipes are what get planned; meals are the eating record. */}
      {pickerState && (
        <RecipePicker
          recipes={allRecipes}
          recipesLoading={recipesLoading}
          slotName={pickerState.slotName}
          macrosById={recipeMacros}
          onSelect={recipeId => void saveChoice(() => handleRecipeSelect(recipeId))}
          houseFoods={pickerHouseFoods}
          onSelectHouseFood={itemId => void saveChoice(() => handleHouseFoodSelect(itemId))}
          onCreate={handleCreateTypedMeal}
          onHoldOpen={() => void saveChoice(() => handleHold({ kind: 'open' }))}
          saving={pickerSave === 'saving'}
          saveFailed={pickerSave === 'failed'}
          leftoverOptions={leftoverSources(slots, pickerState.dayIndex, pickerState.slotName).map(source => ({
            ...source,
            label: slotLabel(weekStart, source.dayIndex, source.slotName),
          }))}
          onLeftover={source => void saveChoice(() => handleLeftover(source))}
          lastWeekOptions={lastWeekLeftoverSources(slots, lastWeek, pickerState.dayIndex, pickerState.slotName).map(source => ({
            ...source,
            label: `${slotLabel(source.cookedOn, 0, source.slotName)}, last week`,
            toCome: source.cookedOn >= todayString(),
            pack: packOf(source.recipeId),
          }))}
          onLastWeek={source => void saveChoice(() => handleLastWeek(source))}
          alternatives={pickerAlternativeSlot?.meal_id ? {
            mealName: pickerAlternativeSlot.meals?.name ?? pickerState.slotName,
            content: (
              <SwapSuggestions
                planId={planId}
                weekStart={weekStart}
                mealId={pickerAlternativeSlot.meal_id}
                slotId={pickerAlternativeSlot.id}
                onDone={() => setPickerState(null)}
              />
            ),
          } : pickerState.slotName === 'Snacks' && pickerSnackSlot !== undefined ? {
            mealName: pickerSnackSlot?.meals?.name ?? 'a snack',
            content: (
              <SwapSuggestions
                planId={planId}
                weekStart={weekStart}
                slotId={pickerSnackSlot?.id}
                emptySlot={pickerSnackSlot ? undefined : { dayIndex: pickerState.dayIndex, slotName: 'Snacks' }}
                onDone={() => setPickerState(null)}
              />
            ),
          } : undefined}
          onClose={() => setPickerState(null)}
        />
      )}

      {/* Alternatives for one meal: a few recipes to pick from. (This used to
          regenerate the whole week, using up a planner run.) */}
      {alternativeFor && createPortal(
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-label={`Alternatives to ${alternativeFor.mealName}`}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setAlternativeFor(null)} />
          <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-sm max-h-[70vh] overflow-y-auto p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-text font-sans">Instead of {alternativeFor.mealName}</h3>
              <button onClick={() => setAlternativeFor(null)} aria-label="Close alternatives" className="text-text/40 hover:text-text transition-colors text-xl leading-none">&times;</button>
            </div>
            <SwapSuggestions
              planId={planId}
              weekStart={weekStart}
              mealId={alternativeFor.mealId}
              slotId={alternativeFor.slotId}
              onDone={() => setAlternativeFor(null)}
            />
          </div>
        </div>,
        document.body,
      )}

      {chatOpen && (
        <PlanChatPanel planId={planId} weekStart={weekStart} cookScaleBySlotId={cookScaleBySlotId} onClose={() => setChatOpen(false)} />
      )}

      {/* A planned meal's recipe, shown without leaving the plan */}
      {peekRecipeId && (
        <RecipePeek
          key={`${peekRecipeId}:${peekCourseId ?? ''}`}
          recipeId={peekRecipeId}
          planId={planId}
          cookScale={peekSlot ? cookScaleBySlotId?.get(peekSlot.id) ?? peekScale : peekScale}
          plannedCookScale={peekSlot ? plannedCookScaleBySlotId?.get(peekSlot.id) : undefined}
          portionGroups={peekPortions}
          slot={peekSlot ? slots.find(slot => slot.id === peekSlot.id) ?? peekSlot : null}
          course={peekCourseId ? (slotSides ?? []).find(side => side.id === peekCourseId) ?? null : null}
          weekStart={weekStart}
          onOpenFull={() => navigate(`/recipes/${peekRecipeId}`)}
          onClose={() => setPeekRecipeId(null)}
        />
      )}

      {/* Log meal modal — outside DndContext */}
      {logModalState && logModalState.slot.meals && selectedMemberId && (
        <LogMealModal
          isOpen={true}
          onClose={() => setLogModalState(null)}
          meal={logModalState.slot.meals}
          slotName={logModalState.slot.slot_name}
          logDate={today}
          memberId={selectedMemberId}
          memberType={selectedMemberType ?? 'user'}
          suggestedServings={logModalState.suggestedServings}
          planId={planId}
          cookScale={eatersBySlotId ? cookScaleBySlotId?.get(cookBreakdown(logModalState.slot, slots, eatersBySlotId, weekStart).cooked.id) : undefined}
          sides={(slotSides ?? []).filter(side => side.day_index === logModalState.slot.day_index && side.slot_name === logModalState.slot.slot_name)}
        />
      )}

      {/* D-16 reassignment toast */}
      {reassignmentToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-primary text-white rounded-[--radius-btn] px-4 py-2 text-sm font-sans shadow-lg flex items-center gap-3">
          <span>{reassignmentToast}</span>
          <button
            type="button"
            onClick={() => setReassignmentToast(null)}
            className="text-white/80 hover:text-white underline text-xs"
          >
            Undo
          </button>
        </div>
      )}

      {/* Batch prep modal */}
      <BatchPrepModal
        open={batchPrepOpen}
        onClose={() => setBatchPrepOpen(false)}
        planId={planId}
        weekStart={weekStart}
        onOpenCookMode={(sessionId) => {
          setBatchPrepOpen(false)
          navigate(`/cook/session/${sessionId}`)
        }}
        onReassignmentsApplied={(reassignments) => {
          if (reassignments.length > 0) {
            const first = reassignments[0]
            setReassignmentToast(`Moved recipe prep to day ${first.new_day_index + 1} for shared cooking time`)
          }
        }}
      />

      {/* Schedule check before generating — rendered before the day editor so
          the editor it opens paints on top */}
      {confirmScheduleOpen && householdId && (
        <ScheduleConfirmModal
          weekStart={weekStart}
          weeklyBudget={weeklyBudget}
          tooltipsByDay={slotTooltipsByDay}
          guestsByMeal={guestsByMeal}
          onEditDay={setDayEditorIndex}
          onGenerate={async options => {
            setConfirmScheduleOpen(false)
            if (onEditBudget && options.weeklyBudget !== null) {
              await onEditBudget(options.weeklyBudget)
            }
            handleGenerate(options)
          }}
          onClose={() => setConfirmScheduleOpen(false)}
        />
      )}

      {/* Day schedule editor — week-specific "who's around" overrides */}
      {dayEditorIndex !== null && householdId && (
        <DayScheduleModal
          householdId={householdId}
          weekStart={weekStart}
          dayIndex={dayEditorIndex}
          onClose={() => setDayEditorIndex(null)}
        />
      )}
    </WeekSidesContext.Provider>
  )
}
