import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useSearchParams, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import {
  useCookSession,
  useCreateCookSession,
  useUpdateCookStep,
  useCompleteCookSession,
  useLatestCookSessionForMeal,
  useActiveCookSessions,
} from '../hooks/useCookSession'
import { useRecipeSteps } from '../hooks/useRecipeSteps'
import { useMealPlanSlots } from '../hooks/useMealPlan'
import { CookModeShell } from '../components/cook/CookModeShell'
import { CookStepPrimaryAction } from '../components/cook/CookStepPrimaryAction'
import { ReheatSequenceCard } from '../components/cook/ReheatSequenceCard'
import { MultiMealPromptOverlay } from '../components/cook/MultiMealPromptOverlay'
import { NotificationPermissionBanner } from '../components/cook/NotificationPermissionBanner'
import { InAppTimerAlert, type TimerAlert } from '../components/cook/InAppTimerAlert'
import { fireStepDoneNotification } from '../components/cook/CookTimerNotifications'
import { readyTimerSound, startTimerRinging, stopTimerRinging } from '../components/cook/timerSound'
import { disarmTimerAlarm } from '../components/cook/timerAlarms'
import { useScreenAwake } from '../hooks/useScreenAwake'
import type { RecipeStep } from '../types/database'
import { useRecipe, useRecipeIngredients } from '../hooks/useRecipes'
import { useMeal } from '../hooks/useMeals'
import { useCookCompletion } from '../hooks/useCookCompletion'
import { useRateMeal } from '../hooks/useRatings'
import { useHousehold } from '../hooks/useHousehold'
import { CookDeductionReceipt } from '../components/inventory/CookDeductionReceipt'
import { AddInventoryItemModal } from '../components/inventory/AddInventoryItemModal'
import type { DeductionResult } from '../hooks/useInventoryDeduct'
import { useAddInventoryItem } from '../hooks/useInventory'
import { mealPerServing } from '../utils/planPortions'
import { useGenerateCookSequence } from '../hooks/useGenerateCookSequence'
import { useGenerateReheatSequence } from '../hooks/useGenerateReheatSequence'
import { CookSequenceLoadingOverlay } from '../components/cook/CookSequenceLoadingOverlay'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useIngredientSwaps } from '../hooks/useIngredientSwaps'
import { useInventoryItems } from '../hooks/useInventory'
import { applyIngredientSwaps, swapsForCook } from '../utils/ingredientSwaps'
import { sandwichSlices } from '../utils/cookScale'
import { cookedIngredient, dishTable, familyServingsText, isPlatePiece, piecesPerServing, portionWords, servingPiece } from '../utils/portionShares'
import { formatIngredientQuantity } from '../utils/ingredientDisplay'
import { ingredientsAsCooked, recordCookDeductions } from '../utils/cookedIngredients'
import { localToday } from '../utils/localDate'
import { scaleStepText } from '../utils/scaleStepText'
import { CookTakeOut, type TakeOutRow } from '../components/cook/CookTakeOut'
import { CookCornerTimer } from '../components/cook/CookCornerTimer'
import { RecipePeek } from '../components/plan/RecipePeek'
import { useNutritionGaps } from '../hooks/useNutritionGaps'
import { cookBreakdown, type PortionGroup } from '../utils/cookBreakdown'
import { isWholeCount } from '../utils/cookScale'
import type { RecipeIngredient } from '../types/database'

// D-21 flow modes
type FlowMode = 'loading' | 'resume-prompt' | 'multi-meal-prompt' | 'reheat' | 'cook' | 'error'

// D-02 fallback: hardcoded 3-step microwave sequence used when generate-reheat-sequence fails.
// This array is the silent-fall-through target per CONTEXT.md D-02 and UI-SPEC line 182.
const HARDCODED_REHEAT_FALLBACK: { id: string; text: string }[] = [
  { id: 'reheat-1', text: 'Remove from storage and place in a microwave-safe container.' },
  { id: 'reheat-2', text: 'Heat on medium power, stirring halfway through.' },
  { id: 'reheat-3', text: 'Check temperature is hot throughout before serving.' },
]

export function CookModePage() {
  const { mealId, sessionId: routeSessionId } = useParams<{ mealId?: string; sessionId?: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  // Other cooks started in the last 12 hours, counted from when this page opened
  const [pageOpenedAtMs] = useState(() => Date.now())
  const { session: authSession } = useAuth()

  const slotId = searchParams.get('slotId') ?? undefined
  const planId = searchParams.get('planId') ?? undefined
  const source = searchParams.get('source') ?? undefined
  // An "Also making" entry of the plan this cook is for, to tick it off as made
  const extraId = searchParams.get('extraId') ?? undefined
  // Times the recipe is made for the table: the plan's "Make xN", passed by the Plan page
  const scaleParam = Number(searchParams.get('scale'))
  const cookScale = scaleParam > 0 && scaleParam <= 20 ? scaleParam : 1
  // Extra servings this cook makes for the freezer: the plan's number for the meal, passed with the scale
  const freezerParam = Math.round(Number(searchParams.get('freezer')))
  const freezerPortions = freezerParam > 0 && freezerParam <= 20 ? freezerParam : 0

  // For D-21 flow branching — look up schedule_status from the slot
  const { data: slots } = useMealPlanSlots(planId)
  const currentSlot = slots?.find(s => s.id === slotId) ?? null
  const scheduleStatus = (currentSlot as { schedule_status?: 'prep' | 'consume' | 'quick' | 'away' } | null)?.schedule_status ?? null

  // Existing session from URL (session resume route)
  const { data: routeSession, isFetching: routeSessionFetching } = useCookSession(routeSessionId)
  // When routeSessionId is undefined, the query is disabled — treat as not loading
  const routeSessionLoading = !!routeSessionId && routeSessionFetching

  // Latest in-progress session for this meal (D-22 resume detection)
  const { data: existingSession, isFetching: existingSessionFetching } = useLatestCookSessionForMeal(mealId)
  const existingSessionLoading = !!mealId && existingSessionFetching

  // All active sessions (D-26 MultiMealSwitcher)
  const { data: activeSessions = [] } = useActiveCookSessions()

  // Active session in use
  const [activeSessionId, setActiveSessionId] = useState<string | undefined>(routeSessionId)
  const { data: activeSession } = useCookSession(activeSessionId)

  // Notification state (D-25, R-03)
  const [timerAlerts, setTimerAlerts] = useState<TimerAlert[]>([])
  const [timerRequest, setTimerRequest] = useState<{ minutes: number; label: string } | null>(null)
  const [showChanges, setShowChanges] = useState(false)
  // Offered with the first timer set from a step, so its end can be notified
  const [showNotificationPrompt, setShowNotificationPrompt] = useState(false)
  const notificationPromptShownRef = useRef(false)

  const createSession = useCreateCookSession()
  const updateStep = useUpdateCookStep()
  const completeSession = useCompleteCookSession()
  const generateCookSequence = useGenerateCookSequence()
  const generateReheatSequence = useGenerateReheatSequence()

  // For single-recipe cook: load recipe steps live (R-02 — live-bound, not snapshotted)
  // When entering from a plan slot (source !== 'recipe'), mealId is a meal_id — resolve
  // the recipe_id(s) from the meal's meal_items (item_type='recipe') rows.
  const isFromRecipe = source === 'recipe'
  const { data: mealData, isFetched: mealFetched } = useMeal(!isFromRecipe && mealId ? mealId : '')
  const mealRecipeIds: string[] = mealData?.meal_items
    ? mealData.meal_items.filter(i => i.item_type === 'recipe').map(i => i.item_id)
    : []
  const recipeIdForSteps = activeSession?.recipe_ids[0]
    ?? (isFromRecipe ? mealId : mealRecipeIds[0])
  const { data: cookingRecipe } = useRecipe(recipeIdForSteps ?? '')
  const { data: cookingIngredients } = useRecipeIngredients(recipeIdForSteps ?? '')
  const { runCookCompletion } = useCookCompletion()
  const [deductionResult, setDeductionResult] = useState<DeductionResult | null>(null)
  const [showLeftoverModal, setShowLeftoverModal] = useState(false)
  const [leftoverContext, setLeftoverContext] = useState<{ recipeName: string; recipeId: string } | null>(null)
  const [hasRated, setHasRated] = useState(false)
  const [inFreezer, setInFreezer] = useState(false)
  // The end-of-cook question: what the cook used, to tick off or correct before it leaves the inventory
  const [takeOut, setTakeOut] = useState<(TakeOutRow & { gramsPer: number; ingredient: RecipeIngredient })[] | null>(null)
  const [takingOut, setTakingOut] = useState(false)
  const [takeOutFailed, setTakeOutFailed] = useState(false)
  const addInventoryItem = useAddInventoryItem()
  const rateMeal = useRateMeal()
  const { data: cookMembership } = useHousehold()
  const { data: recipeStepsData, isFetched: stepsFetched } = useRecipeSteps(recipeIdForSteps)
  const ownSteps: RecipeStep[] = recipeStepsData?.instructions ?? []
  const queryClient = useQueryClient()
  // This week's changes to the recipe: the plan the meal's slot belongs to says which
  const { data: slotPlanId } = useQuery({
    queryKey: ['cook-slot-plan', slotId],
    queryFn: async (): Promise<string | null> => {
      const { data } = await supabase.from('meal_plan_slots').select('plan_id').eq('id', slotId!).maybeSingle()
      return data?.plan_id ?? null
    },
    enabled: !!slotId && !planId,
  })
  // Who the cook feeds, meal by meal, for portioning and packing: the plan's own numbers
  const cookPlanId = planId ?? slotPlanId ?? undefined
  const { data: cookWeekStart } = useQuery({
    queryKey: ['cook-plan-week', cookPlanId],
    queryFn: async (): Promise<string | null> => {
      const { data } = await supabase.from('meal_plans').select('week_start').eq('id', cookPlanId!).maybeSingle()
      return data?.week_start ?? null
    },
    enabled: !!cookPlanId && !!slotId,
  })
  const { data: planSlots = [] } = useMealPlanSlots(slotId ? cookPlanId : undefined)
  const { eatersBySlotId, guestsBySlotId } = useNutritionGaps(slotId ? cookPlanId : undefined, cookWeekStart ?? undefined)
  // Meals of other days made in the same cook (overnight oats for two mornings)
  const alsoSlotIds = (searchParams.get('also') ?? '').split(',').filter(Boolean)
  const portionGroups: PortionGroup[] = cookWeekStart
    ? [slotId, ...alsoSlotIds]
        .map(id => planSlots.find(slot => slot.id === id))
        .filter((slot): slot is (typeof planSlots)[number] => !!slot)
        .flatMap(slot => cookBreakdown(slot, planSlots, eatersBySlotId, cookWeekStart, guestsBySlotId).groups
          .map((group, index) => (alsoSlotIds.length > 0 && index === 0 ? { ...group, heading: `For ${group.label}` } : group)))
    : []
  const { data: weekSwaps = [] } = useIngredientSwaps(planId ?? slotPlanId ?? undefined)
  const { data: stock = [] } = useInventoryItems()
  // Made from scratch this week: the homemade recipe's steps come first, named for it
  const scratchSwaps = weekSwaps.filter(swap => swap.recipe_id === recipeIdForSteps && swap.action === 'swap' && swap.with_recipe_id)
  const scratchKey = scratchSwaps.map(swap => `${swap.with_recipe_id}:${swap.scratch_batches ?? 1}`).join(',')
  const { data: scratchSteps = [], isFetched: scratchFetched } = useQuery({
    queryKey: ['cook-scratch-steps', scratchKey, cookScale],
    queryFn: async (): Promise<RecipeStep[]> => {
      const ids = scratchSwaps.map(swap => swap.with_recipe_id!)
      const { data, error } = await supabase.from('recipes').select('id, name, instructions').in('id', ids)
      if (error) throw error
      return scratchSwaps.flatMap(swap => {
        const homemade = (data ?? []).find(row => row.id === swap.with_recipe_id)
        if (!homemade) return []
        // Shown to a tenth, and as a whole number when it is that within rounding of the portions
        const exact = (swap.scratch_batches ?? 1) * cookScale
        const batches = Math.abs(exact - Math.round(exact)) < 0.05 ? Math.round(exact) : Math.round(exact * 10) / 10
        const label = batches === 1 ? homemade.name : `${homemade.name} (${batches} batches)`
        return ((homemade.instructions ?? []) as unknown as RecipeStep[]).map(step => ({ ...step, id: `scratch:${homemade.id}:${step.id}`, text: `${label}: ${step.text}` }))
      })
    },
    enabled: scratchSwaps.length > 0,
  })
  const liveSteps: RecipeStep[] = [...(scratchSwaps.length > 0 ? scratchSteps : []), ...ownSteps]
  // The meal and its recipe's steps have been read: only then can a saved session be judged
  const recipeRead = (isFromRecipe || !mealId || mealFetched) && (!recipeIdForSteps || stepsFetched) && (scratchSwaps.length === 0 || scratchFetched)
  const liveStepKey = liveSteps.map(step => step.id).join(',')
  // Once the cook has started or resumed a session, the page stops deciding what to show
  const userChoseRef = useRef(false)

  // Flow mode state machine
  const [flowMode, setFlowMode] = useState<FlowMode>('loading')

  useEffect(() => {
    // The cook has chosen: starting a session must not bring the "resume?" question back
    if (userChoseRef.current) return
    const isLoading = routeSessionLoading || existingSessionLoading || !recipeRead
    if (isLoading) return

    // Resuming a specific session directly
    if (routeSessionId && routeSession) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- decides cook / resume / start once the sessions have loaded, and only until the cook has chosen (a ref)
      setActiveSessionId(routeSessionId)
      setFlowMode('cook')
      return
    }

    // An unfinished session for this meal is offered again (D-22), unless it has
    // nothing left to show: started with no steps, or the steps were rewritten since
    const liveIds = new Set(liveStepKey.split(','))
    if (!routeSessionId && existingSession && existingSession.step_state.order.some(id => liveIds.has(id))) {
      setFlowMode('resume-prompt')
      return
    }

    // D-21: consume slot → reheat flow
    if (scheduleStatus === 'consume') {
      setFlowMode('reheat')
      return
    }

    // D-21: prep slot with multiple recipes → multi-meal prompt
    if (scheduleStatus === 'prep' && currentSlot !== null) {
      setFlowMode('multi-meal-prompt')
      return
    }

    // Default: full cook mode
    setFlowMode('cook')
  }, [routeSessionId, routeSession, routeSessionLoading, existingSession, existingSessionLoading, scheduleStatus, currentSlot, recipeRead, liveStepKey])

  // D-02: auto-fire reheat-sequence mutation when entering the reheat branch
  useEffect(() => {
    if (flowMode !== 'reheat') return
    if (!recipeIdForSteps) return
    if (generateReheatSequence.isPending || generateReheatSequence.isSuccess || generateReheatSequence.isError) return
    const storage = recipeStepsData?.freezer_friendly ? 'freezer' : 'fridge'
    generateReheatSequence.mutate({
      recipeId: recipeIdForSteps,
      storageHint: storage,
    })
  }, [flowMode, recipeIdForSteps, recipeStepsData, generateReheatSequence])

  // Computed step state from active session (R-02: keyed by stable step id)
  // Use live recipe steps for the step text/metadata; match by step id
  const stepsById = new Map(liveSteps.map(s => [s.id, s]))
  // A step the recipe no longer has is dropped (R-02), from the count as from the list
  const stepOrder = (activeSession?.step_state.order ?? []).filter(id => stepsById.has(id))
  const stepStates = activeSession?.step_state.steps ?? {}
  // A session left with no step of the recipe as it now stands: nothing to cook from
  const sessionIsEmpty = !!activeSession && recipeRead && stepOrder.length === 0

  // A dish handed out by the piece is made to what everyone gets
  const everyoneFed = portionGroups.flatMap(group => group.people)
  const servingsMade = (cookingRecipe && cookingRecipe.servings > 0 ? cookingRecipe.servings : 1) * cookScale
  const table = dishTable(cookingRecipe?.name, cookingIngredients ?? [], everyoneFed, servingsMade)
  // What goes in, for the whole cook: this week's changes made, counted things whole
  const cookList = (cookingIngredients ?? []).length > 0 && recipeIdForSteps
    ? applyIngredientSwaps(cookingIngredients!, swapsForCook(weekSwaps.filter(swap => swap.recipe_id === recipeIdForSteps), cookScale))
        .filter(ingredient => ingredient.ingredient_type === 'food')
        .map(ingredient => ({ name: ingredient.ingredient_name ?? 'Ingredient', amount: formatIngredientQuantity(cookedIngredient(ingredient, cookScale, null, table)) }))
    : []

  // The recipe's ingredients by name: a count of one of them in a step is scaled with the cook
  const stepIngredientNames = (cookingIngredients ?? []).map(ingredient => ingredient.ingredient_name ?? '').filter(Boolean)
  // This week's swaps and leave-outs, to say on the steps that name the ingredient
  const stepSwaps = weekSwaps.filter(swap => swap.recipe_id === recipeIdForSteps && swap.action !== 'add')
  // Added this week: the steps were written without them, so they are named above the steps
  const stepAdds = weekSwaps.filter(swap => swap.recipe_id === recipeIdForSteps && swap.action === 'add')

  const completedSteps = stepOrder.filter(id => stepStates[id]?.completed_at != null).length
  const totalSteps = stepOrder.length

  // Active step = first in order that is not completed
  const activeStepId = stepOrder.find(id => stepStates[id]?.completed_at == null) ?? null
  const activeStep = activeStepId ? stepsById.get(activeStepId) ?? null : null

  // Steps can be ticked in any order: the last one is whichever is left
  const isLastStep = activeStepId != null && totalSteps - completedSteps === 1
  const allDone = totalSteps > 0 && completedSteps === totalSteps

  // The cook's own timer has ended: a chime, a notice on the page, and a notification where allowed.
  // It is rung by the corner timer, once (L-094): nothing here watches the steps' own times
  // Seen here, its backup notifications are not needed; out of sight they go on until it is stopped
  const handleTimerComplete = useCallback(async (label: string, alarmId?: string) => {
    const recipeName = recipeStepsData?.name ?? 'Cook Mode'
    setTimerAlerts(alerts => [...alerts, { id: Date.now() + Math.random(), stepText: label || 'Your timer', mealName: recipeName, alarmId }])
    if (document.visibilityState === 'visible') {
      if (alarmId) void disarmTimerAlarm(alarmId)
    } else if (!alarmId) {
      await fireStepDoneNotification(recipeName, label || 'Your timer')
    }
  }, [recipeStepsData?.name])
  const dismissTimerAlert = useCallback((id: number) => {
    setTimerAlerts(alerts => {
      const stopped = alerts.find(alert => alert.id === id)
      if (stopped?.alarmId) void disarmTimerAlarm(stopped.alarmId)
      return alerts.filter(alert => alert.id !== id)
    })
  }, [])

  // An ended timer rings until it is stopped, and keeps the screen on meanwhile
  const ringingTimers = timerAlerts.length > 0
  useEffect(() => {
    if (ringingTimers) startTimerRinging()
    else stopTimerRinging()
  }, [ringingTimers])
  useEffect(() => stopTimerRinging, [])
  useScreenAwake(ringingTimers)

  function derivePrimaryLabel(): 'Mark complete' | 'Finish cook session' | 'Exit cook mode' {
    if (allDone) return 'Exit cook mode'
    if (!activeStep) return 'Exit cook mode'
    if (isLastStep) return 'Finish cook session'
    return 'Mark complete'
  }

  async function handlePrimaryAction() {
    if (allDone || !activeStepId || !activeSessionId) {
      // Exit cook mode button path. If session is still in-progress, complete it + run hook.
      // If already completed (re-entry), short-circuit to navigate(-1) — D-16 idempotency.
      if (activeSessionId && activeSession?.status === 'in_progress') {
        // Capture the status snapshot BEFORE any await — Landmine 3 (D-16)
        await completeSession.mutateAsync(activeSessionId)
        await runCookCompletionIfSingleRecipe()
        return  // Deferred nav — receipt dismissal drives navigate(-1) (D-14)
      }
      navigate(-1)
      return
    }

    // Mark active step as complete
    await updateStep.mutateAsync({
      sessionId: activeSessionId,
      stepId: activeStepId,
      patch: {
        completed_at: new Date().toISOString(),
        completed_by: authSession?.user.id ?? null,
      },
    })

    if (isLastStep) {
      // Capture status snapshot BEFORE completeSession await — Landmine 3 (D-16)
      if (activeSession?.status === 'in_progress') {
        await completeSession.mutateAsync(activeSessionId)
        await runCookCompletionIfSingleRecipe()
        return  // Deferred nav — receipt dismissal drives navigate(-1) (D-14)
      }
      navigate(-1)
    }
  }

  async function runCookCompletionIfSingleRecipe() {
    // D-08/D-09: only single-recipe sessions. Combined sessions are Phase 28's scope.
    if (!activeSession || activeSession.recipe_ids.length !== 1) {
      if (activeSession && activeSession.recipe_ids.length > 1 && import.meta.env.DEV) {
        console.warn(
          `[CookMode] Combined cook session (recipe_ids.length=${activeSession.recipe_ids.length}) detected — spend/deduct/leftover skipped. Combined cooking is Phase 28's scope (PREP-02).`
        )
      }
      navigate(-1)
      return
    }
    if (!cookingIngredients || !cookingRecipe) {
      // Data not loaded yet — degrade gracefully to navigate(-1) (Landmine 1 / 8)
      navigate(-1)
      return
    }
    // Something made on the side (the Plan page's "Also making") is ticked off as made
    if (extraId) await supabase.from('plan_extras').update({ made_at: new Date().toISOString() }).eq('id', extraId)
    // What the cook used, to check before any of it leaves the inventory: this week's swaps,
    // the house's own names, counted things as whole counts
    const recipeId = activeSession.recipe_ids[0]
    const held = stock.filter(item => item.removed_at === null && item.quantity_remaining > 0 && !item.is_leftover)
    const used = ingredientsAsCooked({ recipeId, ingredients: cookingIngredients, swaps: weekSwaps, inventory: stock, times: cookScale, meal: everyoneFed.length > 0 ? { name: cookingRecipe?.name ?? '', servings: servingsMade / cookScale, eaters: everyoneFed } : null })
    setTakeOut(used.map((ingredient, index) => {
      const name = ingredient.ingredient_name ?? 'Ingredient'
      const totalGrams = ingredient.quantity_grams * cookScale
      const counted = isWholeCount(ingredient)
      const count = counted ? Math.max(1, Math.round(ingredient.display_amount! * cookScale)) : 0
      return {
        key: `${index}:${name}`,
        name,
        unit: counted ? '' : 'g',
        amount: counted ? count : Math.round(totalGrams),
        inStock: held.some(item => (ingredient.ingredient_id && item.food_id === ingredient.ingredient_id) || item.food_name.trim().toLowerCase() === name.trim().toLowerCase()),
        // Grams in one of the amount: a counted thing's own weight, or 1
        gramsPer: counted ? totalGrams / count : 1,
        ingredient,
      }
    }))
  }

  // The cook's answer: these ingredients, in these amounts, come out; the cook is recorded with what it cost
  async function confirmTakeOut(chosen: { key: string; amount: number }[]) {
    if (!takeOut || !activeSession || !cookingRecipe) return
    setTakingOut(true)
    setTakeOutFailed(false)
    const recipeId = activeSession.recipe_ids[0]
    const ingredients = chosen.flatMap(({ key, amount }) => {
      const row = takeOut.find(candidate => candidate.key === key)
      // Stored per making of the recipe, as the completion multiplies by the scale
      return row ? [{ ...row.ingredient, quantity_grams: (amount * row.gramsPer) / cookScale }] : []
    })
    const outcome = await runCookCompletion({ recipeId, recipeName: cookingRecipe.name, servings: cookingRecipe.servings, ingredients, scale: cookScale })
    setTakingOut(false)
    if (!outcome.spendLogged) {
      setTakeOutFailed(true)
      return
    }
    if (cookMembership?.household_id) {
      await recordCookDeductions({ householdId: cookMembership.household_id, date: localToday(), recipeId, deductionResult: outcome.deductionResult, slotIds: slotId ? [slotId, ...alsoSlotIds] : undefined })
      queryClient.invalidateQueries({ queryKey: ['cooked-on', cookMembership.household_id] })
    }
    setTakeOut(null)
    if (outcome.deductionResult) {
      setLeftoverContext({ recipeName: cookingRecipe.name, recipeId })
      setDeductionResult(outcome.deductionResult)
      // Receipt renders — its onClose handler drives navigate(-1) when dismissed
    } else {
      navigate(-1)
    }
  }

  // The freezer servings go into inventory as one ready meal, so the planner
  // can put them on a later Eat or Packed meal. One serving of the planned
  // meal gives the nutrition; a cook started from a recipe has none to hand.
  function handlePutInFreezer() {
    if (!leftoverContext || inFreezer) return
    const perServing = mealPerServing(mealData ?? null)
    const hasNutrition = perServing.calories > 0
    const rounded = (value: number) => (hasNutrition ? Math.round(value * 10) / 10 : null)
    setInFreezer(true)
    addInventoryItem.mutate(
      {
        food_name: leftoverContext.recipeName,
        quantity_remaining: freezerPortions,
        unit: 'units',
        storage_location: 'freezer',
        is_leftover: false,
        // Cooked from the recipe: no label to look up or check
        leftover_from_recipe_id: leftoverContext.recipeId,
        is_ready_meal: true,
        ready_meal_slots: ['Lunch', 'Dinner'],
        servings_per_unit: 1,
        serving_calories: rounded(perServing.calories),
        serving_protein_g: rounded(perServing.protein),
        serving_carbs_g: rounded(perServing.carbs),
        serving_fat_g: rounded(perServing.fat),
        nutrition_source: hasNutrition ? 'estimate' : null,
      },
      { onError: () => setInFreezer(false) },
    )
  }

  async function handleStartCook(mode: 'combined' | 'per-recipe' | null) {
    if (!mealId) return
    userChoseRef.current = true
    // An earlier unfinished session for this meal is put away, so it is not offered again
    if (!isFromRecipe && cookMembership?.household_id) {
      await supabase.from('cook_sessions').update({ status: 'abandoned' }).eq('household_id', cookMembership.household_id).eq('meal_id', mealId).eq('status', 'in_progress')
    }
    // Likewise an earlier unfinished cook of this recipe on its own: starting again replaces it
    if (isFromRecipe && cookMembership?.household_id) {
      await supabase.from('cook_sessions').update({ status: 'abandoned' }).eq('household_id', cookMembership.household_id).eq('recipe_id', mealId).is('meal_id', null).eq('status', 'in_progress')
    }
    const recipeIds = isFromRecipe
      ? [mealId]
      : (mealRecipeIds.length > 0 ? mealRecipeIds : (recipeIdForSteps ? [recipeIdForSteps] : []))
    const primaryRecipeId = recipeIds[0] ?? null
    const stepsByRecipeId: Record<string, RecipeStep[]> = {}
    if (primaryRecipeId && liveSteps.length > 0) {
      stepsByRecipeId[primaryRecipeId] = liveSteps
    }
    const newSession = await createSession.mutateAsync({
      meal_id: isFromRecipe ? null : mealId,
      recipe_id: recipeIds[0] ?? null,
      recipe_ids: recipeIds,
      stepsByRecipeId,
      mode,
    })

    // D-03 + D-04: fire generate-cook-sequence for multi-recipe combined/per-recipe sessions.
    // D-05: on failure, silently fall through to naive per-recipe concatenation already in newSession.step_state.order.
    if (mode !== null && recipeIds.length >= 1) {
      try {
        await generateCookSequence.mutateAsync({
          cookSessionId: newSession.id,
          recipeIds,
          mode,
          memberIds: [],
        })
      } catch (err) {
        if (import.meta.env.DEV) {
          console.error('[Phase 28] generate-cook-sequence failed; using per-recipe concatenation fallback', err)
        }
      }
    }

    setActiveSessionId(newSession.id)
    setFlowMode('cook')
  }

  async function handleResumeExisting() {
    if (!existingSession) return
    userChoseRef.current = true
    setActiveSessionId(existingSession.id)
    setFlowMode('cook')
  }

  async function handleStartFresh() {
    await handleStartCook(null)
  }

  // A session with nothing left to show is put away; the page goes back to the recipe, ready to start
  async function discardEmptySession() {
    if (activeSessionId) await supabase.from('cook_sessions').update({ status: 'abandoned' }).eq('id', activeSessionId)
    userChoseRef.current = true
    setActiveSessionId(undefined)
    queryClient.invalidateQueries({ queryKey: ['cook-session'] })
  }

  // Loading state
  if (flowMode === 'loading') {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-text/60 font-sans">Loading cook mode…</p>
      </div>
    )
  }

  // Error state
  if (flowMode === 'error') {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <div className="text-center">
          <p className="text-text/60 font-sans mb-4">Something went wrong.</p>
          <button type="button" onClick={() => navigate(-1)} className="text-primary underline text-sm">Go back</button>
        </div>
      </div>
    )
  }

  // Resume prompt (D-22)
  if (flowMode === 'resume-prompt') {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <div className="max-w-sm w-full bg-surface rounded-2xl shadow-xl p-6 flex flex-col gap-4">
          <h2 className="text-xl font-bold text-text">Resume cook session?</h2>
          <p className="text-sm text-text/70 font-sans">You have an in-progress cook session for this meal.</p>
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={handleResumeExisting}
              className="bg-primary text-white rounded-[--radius-btn] px-4 py-3 text-sm font-semibold w-full"
            >
              Resume session
            </button>
            <button
              type="button"
              onClick={handleStartFresh}
              className="bg-secondary border border-primary/30 text-primary rounded-[--radius-btn] px-4 py-3 text-sm font-semibold w-full"
            >
              Start fresh
            </button>
          </div>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="text-xs text-text/50 underline self-start"
          >
            Back
          </button>
        </div>
      </div>
    )
  }

  // Reheat flow (D-21 consume slot)
  if (flowMode === 'reheat') {
    const storage = recipeStepsData?.freezer_friendly ? 'freezer' : 'fridge'

    // 3-state render per UI-SPEC lines 172-192
    // D-02: on error, silently fall back to HARDCODED_REHEAT_FALLBACK (no failure UX surface)
    const aiSteps = generateReheatSequence.isSuccess && generateReheatSequence.data?.steps
      ? generateReheatSequence.data.steps.map((s, idx) => ({ id: `reheat-ai-${idx}`, text: s.text }))
      : null
    const reheatSteps = aiSteps ?? (generateReheatSequence.isError ? HARDCODED_REHEAT_FALLBACK : HARDCODED_REHEAT_FALLBACK)

    if (generateReheatSequence.isError && import.meta.env.DEV) {
      console.error('[Phase 28] generate-reheat-sequence failed; using hardcoded fallback')
    }

    return (
      <div className="min-h-screen flex flex-col bg-background font-sans">
        <div className="sticky top-0 z-40 bg-surface border-b border-accent/20 px-4 py-3 flex items-center gap-3">
          <button type="button" onClick={() => navigate(-1)} aria-label="Exit cook mode" className="p-1 -ml-1 text-text/60 hover:text-text transition-colors">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10 3L5 8l5 5" />
            </svg>
          </button>
          <p className="text-sm font-semibold text-text">Reheat</p>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 pb-32">
          {generateReheatSequence.isPending ? (
            <div
              role="status"
              aria-busy="true"
              aria-label="Loading reheat instructions"
              className="bg-surface rounded-[--radius-card] px-4 py-4 flex flex-col gap-4"
            >
              <div className="h-4 w-32 bg-secondary rounded animate-pulse" />
              {[0, 1, 2].map(i => (
                <div key={i} className="flex items-start gap-3">
                  <div className="w-5 h-5 rounded border border-accent/40 bg-background" />
                  <div className="h-4 flex-1 bg-secondary rounded animate-pulse" />
                </div>
              ))}
            </div>
          ) : (
            <ReheatSequenceCard
              storage={storage}
              steps={reheatSteps}
              onDone={() => navigate(-1)}
            />
          )}
        </div>
      </div>
    )
  }

  // Multi-meal prompt (D-21 prep with multiple recipes)
  if (flowMode === 'multi-meal-prompt') {
    return (
      <>
        <div className="min-h-screen bg-background" />
        <MultiMealPromptOverlay
          recipeCount={2}
          onCombined={() => handleStartCook('combined')}
          onPerRecipe={() => handleStartCook('per-recipe')}
        />
        {generateCookSequence.isPending && <CookSequenceLoadingOverlay />}
      </>
    )
  }

  // Full cook mode (flowMode === 'cook')
  const subtitle = Math.abs(cookScale - 1) >= 0.1
    ? `Make ×${Number(cookScale.toFixed(1))} the recipe for your table`
    : slotId
      ? (source === 'recipe' ? 'Standalone' : `Slot ${slotId.slice(0, 8)}`)
      : 'Standalone'

  const hasProgress = completedSteps > 0
  // The recipe is laid out with its steps and no cook has been started yet
  const beforeStart = !activeSession && !activeSessionId && liveSteps.length > 0

  return (
    <>
      <InAppTimerAlert alerts={timerAlerts} onDismiss={dismissTimerAlert} />
      <CookModeShell
      mealName={recipeStepsData?.name ?? 'Cook Mode'}
      subtitle={subtitle}
      completedSteps={completedSteps}
      totalSteps={totalSteps}
      hasProgress={hasProgress}
      concurrentSessions={activeSessions.filter(other => other.step_state?.order?.length > 0 && pageOpenedAtMs - new Date(other.started_at).getTime() < 12 * 3600 * 1000)}
      currentSessionId={activeSessionId}
      footer={
        // Before the cook starts the button at the foot starts it: there however long the steps run
        beforeStart
          ? <CookStepPrimaryAction label="Start cooking" onTap={() => handleStartCook(null)} disabled={createSession.isPending} />
          : <CookStepPrimaryAction label={derivePrimaryLabel()} onTap={handlePrimaryAction} pulse={allDone} />
      }
    >
      {showNotificationPrompt && (
        <NotificationPermissionBanner
          onPermissionChange={() => setShowNotificationPrompt(false)}
        />
      )}

      {/* What goes in, for the whole cook */}
      {cookList.length > 0 && (
        <details className="bg-surface rounded-[--radius-card] px-4 py-3" open={!activeSession || completedSteps === 0} data-testid="cook-ingredients">
          <summary className="text-sm font-semibold text-text cursor-pointer">
            Ingredients{Math.abs(cookScale - 1) >= 0.05 ? ` for the whole cook (×${Number(cookScale.toFixed(1))})` : ''}
          </summary>
          {/* In columns on a wide screen, each name joined to its amount by a dotted line, so the eye does not lose the row */}
          <ul className="mt-2 text-sm font-sans grid sm:grid-cols-2 xl:grid-cols-3 gap-x-10">
            {cookList.map((ingredient, index) => (
              <li key={index} className="flex items-baseline gap-2 py-0.5 min-w-0">
                <span className="text-text">{ingredient.name}</span>
                <span className="flex-1 min-w-[12px] border-b border-dotted border-text/25" aria-hidden="true" style={{ transform: 'translateY(-3px)' }} />
                <span className="text-text/70 text-right whitespace-nowrap">{ingredient.amount.text}{ingredient.amount.grams ? ` ${ingredient.amount.grams}` : ''}</span>
              </li>
            ))}
          </ul>
          {recipeIdForSteps && (planId ?? slotPlanId) && (
            <button type="button" onClick={() => setShowChanges(true)} className="mt-2 text-sm text-primary underline" data-testid="cook-change">
              Change an amount or an ingredient
            </button>
          )}
        </details>
      )}

      {/* Who gets how much of it, meal by meal: for dishing up and for packing what is kept */}
      {portionGroups.length > 0 && cookingRecipe && (
        <details className="bg-surface rounded-[--radius-card] px-4 py-3" data-testid="cook-portions">
          <summary className="text-sm font-semibold text-text cursor-pointer">Who gets how much</summary>
          {portionGroups.map((group, index) => (
            <div key={`${group.heading ?? ''}${group.label}`} className="mt-2">
              <p className="text-xs text-text/60 font-sans">{group.heading ?? (index === 0 ? `Cooked for ${group.label}` : `Leftovers to pack for ${group.label}`)}</p>
              <ul className="text-sm font-sans">
                {group.people.map(person => {
                  const made = (cookingRecipe.servings > 0 ? cookingRecipe.servings : 1) * cookScale
                  // Said one way: a share ("a third"), pieces ("2 balls") or, for eggs and toast, "about 1½ eggs"
                  const sandwich = sandwichSlices(cookingRecipe.name, portionGroups.flatMap(each => each.people)) != null
                  const everyone = portionGroups.flatMap(each => each.people)
                  const said = portionWords(person.servings, made, cookingRecipe.name ?? '', (cookingIngredients ?? [])
                    .filter(ingredient => isPlatePiece(ingredient, cookingRecipe.name ?? ''))
                    .filter(ingredient => !(sandwich && /bread|sourdough|loaf/i.test(ingredient.ingredient_name ?? '')))
                    .map(ingredient => ({ ingredient, made: (ingredient.display_amount ?? 0) * cookScale })), { eaters: everyone, me: everyone.indexOf(person) }, piecesPerServing(cookingRecipe))
                  return (
                    <li key={person.name} className="flex items-baseline justify-between gap-3 py-0.5">
                      <span className="text-text">{person.name}</span>
                      <span className="text-text/60 text-right">{said}{!servingPiece(cookingRecipe.name ?? '') && <> <span className="text-text/40">({familyServingsText(person.servings, person.familyServing)})</span></>}</span>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </details>
      )}

      {Math.abs(cookScale - 1) >= 0.05 && liveSteps.length > 0 && (
        <p className="text-xs text-text/50 font-sans px-1" data-testid="cook-scale-warning">
          Amounts in the steps are scaled to this cook (×{Number(cookScale.toFixed(1))}) and rounded for reading. The ingredient list above has the exact amounts.
        </p>
      )}

      {/* Before the cook starts: the steps to look over, or the way to have them written */}
      {!activeSession && !activeSessionId && (
        <div data-testid="cook-before-start">
          {liveSteps.length > 0 ? (
            <>
              <ol className="space-y-2">
                {liveSteps.map((step, index) => (
                  <li key={step.id} className="bg-secondary rounded-[--radius-card] px-4 py-3 flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full border border-text/20 text-text/60 flex items-center justify-center text-xs shrink-0">{index + 1}</span>
                    <span className="text-sm text-text/80 font-sans">{scaleStepText(step.text, cookScale, stepIngredientNames)}{step.duration_minutes > 0 ? ` (${step.duration_minutes} min)` : ''}</span>
                  </li>
                ))}
              </ol>
            </>
          ) : !recipeRead ? (
            <p className="text-center py-12 text-text/60 font-sans">Getting the recipe…</p>
          ) : !recipeIdForSteps ? (
            <p className="text-center py-12 text-text/60 font-sans">This meal has no recipe to cook from.</p>
          ) : (
            // Steps are written on the recipe's own page, and only there (V-07): the way to it from here
            <div className="text-center py-12" data-testid="cook-no-steps">
              <p className="text-text/60 font-sans mb-4">This recipe has no steps yet. They are written when you open the recipe; it takes about half a minute. Then come back to cook.</p>
              <button type="button" onClick={() => navigate(`/recipes/${recipeIdForSteps}`)} className="bg-primary text-white rounded-[--radius-btn] px-6 py-2.5 text-sm font-semibold">Open the recipe</button>
            </div>
          )}
        </div>
      )}

      {/* A saved session whose steps the recipe no longer has */}
      {sessionIsEmpty && (
        <div className="text-center py-12" data-testid="cook-empty-session">
          <p className="text-text/60 font-sans mb-4">This cook was started before the recipe had its steps, or they have been rewritten since.</p>
          <button type="button" onClick={discardEmptySession} className="bg-primary text-white rounded-[--radius-btn] px-6 py-2.5 text-sm font-semibold">Start again from the recipe</button>
        </div>
      )}

      {stepAdds.length > 0 && stepOrder.length > 0 && (
        <div className="mb-3 px-3 py-2 text-sm font-sans" style={{ border: '1.5px dashed var(--rule-c)' }} data-testid="cook-step-adds">
          <p className="font-semibold text-primary">Added this week, not in the steps</p>
          <ul className="mt-1">
            {stepAdds.map(swap => (
              <li key={swap.id}>
                {swap.ingredient_name}{swap.with_amount != null ? `, ${Number(swap.with_amount)} ${swap.with_unit ?? ''}`.trimEnd() : ''}
              </li>
            ))}
          </ul>
          <p className="text-xs text-text/60 mt-1">Put each in at the step where it fits.</p>
        </div>
      )}

      {stepOrder.map((stepId, idx) => {
        const step = stepsById.get(stepId)
        const state = stepStates[stepId]
        const isCompleted = state?.completed_at != null
        const isActive = stepId === activeStepId

        if (!step) return null
        const stepChanges = stepSwaps.filter(swap => step.ingredients_used.some(used => {
          const a = used.trim().toLowerCase()
          const b = swap.ingredient_name.trim().toLowerCase()
          return a === b || a.includes(b) || b.includes(a)
        }))

        return (
          <div
            key={stepId}
            className={
              isCompleted
                ? 'bg-secondary/60 rounded-[--radius-card] px-4 py-2 flex items-center gap-3'
                : isActive
                  ? 'bg-surface border-2 border-primary rounded-[--radius-card] px-4 py-4 flex flex-col gap-3 shadow-sm'
                  : 'bg-secondary rounded-[--radius-card] px-4 py-3 opacity-60 flex items-start gap-3'
            }
          >
            <button
              type="button"
              disabled={isCompleted || !activeSessionId || updateStep.isPending}
              onClick={() => activeSessionId && updateStep.mutate({ sessionId: activeSessionId, stepId, patch: { completed_at: new Date().toISOString(), completed_by: authSession?.user.id ?? null } })}
              aria-label={isCompleted ? `Step ${idx + 1} is done` : `Tick off step ${idx + 1}`}
              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs shrink-0 ${
                isCompleted
                  ? 'bg-primary/40 text-white'
                  : isActive
                    ? 'bg-primary text-white'
                    : 'border border-text/20 text-text/60'
              }`}
            >
              {isCompleted ? (
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M1.5 5l2.5 2.5 4.5-4" />
                </svg>
              ) : (
                idx + 1
              )}
            </button>
            <div className="flex-1 min-w-0">
              <p
                className={`font-sans ${
                  isCompleted
                    ? 'text-sm text-text/40 line-through'
                    : isActive
                      ? 'text-base font-medium text-text'
                      : 'text-sm text-text/60'
                }`}
              >
                {scaleStepText(step.text, cookScale, stepIngredientNames)}
              </p>
              {!isCompleted && stepChanges.map(swap => (
                <p key={swap.id} className="text-xs text-primary font-sans mt-1" data-testid="cook-step-change">
                  This week: {swap.action === 'omit' ? `${swap.ingredient_name} is left out` : `${swap.with_name}${swap.with_item_id && stock.find(item => item.id === swap.with_item_id)?.brand ? ` (${stock.find(item => item.id === swap.with_item_id)?.brand})` : ''} instead of ${swap.ingredient_name}`}
                </p>
              ))}
              {step.duration_minutes > 0 && !isCompleted && (
                <button
                  type="button"
                  onClick={() => {
                    readyTimerSound()
                    setTimerRequest({ minutes: step.duration_minutes, label: step.text })
                    if (!notificationPromptShownRef.current) {
                      notificationPromptShownRef.current = true
                      setShowNotificationPrompt(true)
                    }
                  }}
                  className="block text-xs text-text/50 underline font-sans mt-1"
                >
                  {step.duration_minutes} min: set a timer
                </button>
              )}
              {isCompleted && state?.completed_at && (
                <span className="text-xs text-text/40 font-sans ml-auto">
                  {new Date(state.completed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>
            {/* A step ticked off by mistake, or one to do again: it becomes the step in hand */}
            {isCompleted && activeSessionId && activeSession?.status === 'in_progress' && (
              <button
                type="button"
                onClick={() => updateStep.mutate({ sessionId: activeSessionId, stepId, patch: { completed_at: null, completed_by: null, timer_started_at: null } })}
                disabled={updateStep.isPending}
                aria-label={`Go back to step ${idx + 1}`}
                className="text-xs text-text/50 underline shrink-0"
              >
                Undo
              </button>
            )}
          </div>
        )
      })}
    </CookModeShell>

    {activeSession && !allDone && <CookCornerTimer request={timerRequest} title={recipeStepsData?.name ?? 'Cook mode'} onDone={handleTimerComplete} />}
    {showChanges && recipeIdForSteps && (
      <RecipePeek
        recipeId={recipeIdForSteps}
        planId={planId ?? slotPlanId ?? undefined}
        cookScale={cookScale}
        onOpenFull={() => navigate(`/recipes/${recipeIdForSteps}`)}
        onClose={() => setShowChanges(false)}
      />
    )}

    {takeOut && (
      <CookTakeOut
        mealName={cookingRecipe?.name ?? 'this recipe'}
        rows={takeOut}
        busy={takingOut}
        failed={takeOutFailed}
        onConfirm={confirmTakeOut}
        onSkip={() => { setTakeOut(null); navigate(-1) }}
      />
    )}
    {deductionResult && leftoverContext && (
      <CookDeductionReceipt
        mealName={leftoverContext.recipeName}
        result={deductionResult}
        onClose={() => {
          setDeductionResult(null)
          // Landmine 4: defer navigation when the leftover modal is open
          if (!showLeftoverModal) navigate(-1)
        }}
        onSaveLeftover={() => setShowLeftoverModal(true)}
        freezerPortions={freezerPortions}
        onPutInFreezer={freezerPortions > 0 ? handlePutInFreezer : undefined}
        inFreezer={inFreezer}
        rated={hasRated}
        onRate={
          cookMembership?.household_id && authSession?.user.id
            ? (rating) => {
                setHasRated(true)
                rateMeal.mutate({
                  householdId: cookMembership.household_id,
                  recipeId: leftoverContext.recipeId,
                  recipeName: leftoverContext.recipeName,
                  rating,
                  userId: authSession.user.id,
                })
              }
            : undefined
        }
      />
    )}
    {showLeftoverModal && leftoverContext && (
      <AddInventoryItemModal
        isOpen={showLeftoverModal}
        onClose={() => {
          setShowLeftoverModal(false)
          setDeductionResult(null)
          navigate(-1)
        }}
        leftoverDefaults={leftoverContext}
      />
    )}
    </>
  )
}
