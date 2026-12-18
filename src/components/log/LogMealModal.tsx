import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { PortionStepper } from './PortionStepper'
import { LoggedRecipeAmounts } from './LoggedRecipeAmounts'
import { changedTotals, useLoggedRecipe } from '../../hooks/useLoggedRecipe'
import type { IngredientGrams } from '../../utils/loggedRecipe'
import { MealAmountStepper } from './MealAmountStepper'
import { useFoodLogs, useInsertFoodLog } from '../../hooks/useFoodLogs'
import { useHousehold } from '../../hooks/useHousehold'
import { calcIngredientNutrition, calcMealNutrition } from '../../utils/nutrition'
import type { Meal, MealItem } from '../../types/database'
import type { SlotSide } from '../../hooks/useSlotSides'

interface LogMealModalProps {
  isOpen: boolean
  onClose: () => void
  meal: Meal & { meal_items: MealItem[] }
  slotName: string
  logDate: string
  memberId: string
  memberType: 'user' | 'profile'
  suggestedServings?: number
  /** The week's plan, for this week's ingredient swaps. */
  planId?: string
  /** How many times the plan makes the recipe, for a share of the batch. */
  cookScale?: number
  /** What was added to this meal on the plan (fries, a salad): logged with it, each in its own amount. */
  sides?: SlotSide[]
  /** This person's share of a full portion (a child's 1/2): what they have of a side that goes by share. */
  sideShare?: number
}

/** "2 servings" for a side from the house (servings_each × portions), else "1 portion" */
function sideAmountText(side: SlotSide, portions: number): string {
  const each = Number(side.servings_each)
  const round = (value: number) => Math.round(value * 100) / 100
  if (side.inventory_item_id && each > 0) {
    const servings = round(each * portions)
    return `${servings} serving${servings === 1 ? '' : 's'}`
  }
  return `${round(portions)} portion${round(portions) === 1 ? '' : 's'}`
}

function calcMealMacros(meal_items: MealItem[]) {
  const items = meal_items.map(item => ({
    nutrition: calcIngredientNutrition(
      {
        calories: item.calories_per_100g,
        protein: item.protein_per_100g,
        fat: item.fat_per_100g,
        carbs: item.carbs_per_100g,
      },
      item.quantity_grams,
    ),
  }))
  return calcMealNutrition(items)
}

export function LogMealModal({
  isOpen,
  onClose,
  meal,
  slotName,
  logDate,
  memberId,
  memberType,
  suggestedServings,
  planId,
  cookScale,
  sides = [],
  sideShare,
}: LogMealModalProps) {
  const recipeId = meal.meal_items.find(item => item.item_type === 'recipe')?.item_id
  const [servings, setServings] = useState(
    suggestedServings !== undefined ? Math.round(suggestedServings * 10) / 10 : 1.0
  )
  const [isPrivate, setIsPrivate] = useState(false)
  // Track whether user has manually adjusted the stepper
  const hasUserEdited = useRef(false)

  // If suggestedServings arrives async (e.g. data loads after modal opens),
  // update the stepper only if the user hasn't touched it yet.
  useEffect(() => {
    if (suggestedServings !== undefined && !hasUserEdited.current) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- follows late-arriving data only until the user has touched the stepper (a ref, not readable during render)
      setServings(Math.round(suggestedServings * 10) / 10)
    }
  }, [suggestedServings])

  function handleServingsChange(value: number) {
    hasUserEdited.current = true
    setServings(value)
  }

  const insertLog = useInsertFoodLog()
  const macros = calcMealMacros(meal.meal_items)
  // One ingredient eaten in another amount than the servings give
  const [changed, setChanged] = useState<IngredientGrams>({})
  const logged = useLoggedRecipe(recipeId, planId, cookScale)
  const eaten = changedTotals(logged, servings, changed)
  // The sides this person has, each ticked and at the planned amount (1 = what the plan gives them)
  // Not one already logged for this person today (with its own + in the log): it would go in twice
  const { data: membership } = useHousehold()
  const { data: dayLogs = [] } = useFoodLogs(membership?.household_id, logDate, memberId, memberType)
  const mySides = sides.filter(side => !(side.not_for ?? []).includes(memberId))
    .filter(side => !dayLogs.some(log => log.item_type === 'side' && log.slot_name === side.slot_name && log.item_name === side.description))
  const [sideOff, setSideOff] = useState<Record<string, boolean>>({})
  const [sidePortions, setSidePortions] = useState<Record<string, number>>({})
  const portionsOf = (side: SlotSide) => sidePortions[side.id] ?? (side.by_share && sideShare && sideShare > 0 ? sideShare : 1)
  const sidesEaten = mySides.filter(side => !sideOff[side.id] && portionsOf(side) > 0)
  const sideTotal = (field: 'calories' | 'protein_g' | 'carbs_g' | 'fat_g') =>
    sidesEaten.reduce((sum, side) => sum + (Number(side[field]) || 0) * portionsOf(side), 0)
  const total = {
    calories: (eaten ? eaten.calories : macros.calories * servings) + sideTotal('calories'),
    protein: (eaten ? eaten.protein : macros.protein * servings) + sideTotal('protein_g'),
    carbs: (eaten ? eaten.carbs : macros.carbs * servings) + sideTotal('carbs_g'),
    fat: (eaten ? eaten.fat : macros.fat * servings) + sideTotal('fat_g'),
  }

  if (!isOpen) return null

  async function handleLog() {
    try {
      await insertLog.mutateAsync({
        ...(memberType === 'user'
          ? { member_user_id: memberId }
          : { member_profile_id: memberId }),
        log_date: logDate,
        slot_name: slotName,
        meal_id: meal.id,
        item_type: 'meal',
        item_id: meal.id,
        item_name: meal.name,
        servings_logged: servings,
        calories_per_serving: eaten ? eaten.calories / servings : macros.calories,
        protein_per_serving: eaten ? eaten.protein / servings : macros.protein,
        fat_per_serving: eaten ? eaten.fat / servings : macros.fat,
        carbs_per_serving: eaten ? eaten.carbs / servings : macros.carbs,
        micronutrients: {},
        serving_unit: 'serving',
        ingredient_grams: Object.keys(changed).length > 0 ? changed : null,
        is_private: isPrivate,
      })
      // Each side as its own line in the log, so it can be changed or deleted on its own
      for (const side of sidesEaten) {
        await insertLog.mutateAsync({
          ...(memberType === 'user'
            ? { member_user_id: memberId }
            : { member_profile_id: memberId }),
          log_date: logDate,
          slot_name: slotName,
          meal_id: null,
          item_type: 'side',
          item_id: side.inventory_item_id ?? side.recipe_id ?? side.id,
          item_name: side.description,
          servings_logged: portionsOf(side),
          calories_per_serving: Number(side.calories) || 0,
          protein_per_serving: Number(side.protein_g) || 0,
          fat_per_serving: Number(side.fat_g) || 0,
          carbs_per_serving: Number(side.carbs_g) || 0,
          micronutrients: {},
          serving_unit: 'serving',
          is_private: isPrivate,
        })
      }
      onClose()
    } catch {
      // Error is surfaced via insertLog.isError
    }
  }

  // Portaled to body: fixed overlays inside page content get trapped
  // under later z-index:1 stacking contexts (L-054).
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-md p-5">
        {/* Header */}
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="font-bold text-lg text-primary">{meal.name}</h2>
            <p className="text-sm text-text/50">{slotName}</p>
          </div>
          <button
            onClick={onClose}
            className="text-text/40 hover:text-text transition-colors p-1"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        {/* Nutrition summary */}
        <div className="flex gap-4 mb-4 p-3 rounded-[--radius-card] bg-secondary/20">
          <div className="text-center flex-1">
            <p className="text-xs text-text/50">Calories</p>
            <p className="font-semibold text-text">{Math.round(total.calories)}</p>
          </div>
          <div className="text-center flex-1">
            <p className="text-xs text-text/50">Protein</p>
            <p className="font-semibold text-text">{total.protein.toFixed(1)}g</p>
          </div>
          <div className="text-center flex-1">
            <p className="text-xs text-text/50">Carbs</p>
            <p className="font-semibold text-text">{total.carbs.toFixed(1)}g</p>
          </div>
          <div className="text-center flex-1">
            <p className="text-xs text-text/50">Fat</p>
            <p className="font-semibold text-text">{total.fat.toFixed(1)}g</p>
          </div>
        </div>

        {/* Portion stepper */}
        <div className="mb-4">
          <p className="text-sm font-medium text-text/70 mb-1">How much</p>
          <p className="text-xs text-text/40 mb-2">Suggested portion based on your targets</p>
          {recipeId
            ? <MealAmountStepper recipeId={recipeId} cookScale={cookScale} servings={servings} onChange={handleServingsChange} />
            : <PortionStepper value={servings} onChange={handleServingsChange} />}
        </div>

        {recipeId && <LoggedRecipeAmounts recipeId={recipeId} planId={planId} servings={servings} cookScale={cookScale} changed={changed} onChange={setChanged} />}

        {mySides.length > 0 && (
          <div className="mb-4" data-testid="log-meal-sides">
            <p className="text-sm font-medium text-text/70 mb-1">With it</p>
            <ul className="divide-y divide-secondary/40">
              {mySides.map(side => {
                const on = !sideOff[side.id]
                const portions = portionsOf(side)
                const step = (by: number) => setSidePortions(current => ({ ...current, [side.id]: Math.max(0, Math.round((portions + by) * 100) / 100) }))
                return (
                  <li key={side.id} className="py-1.5 flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={event => setSideOff(current => ({ ...current, [side.id]: !event.target.checked }))}
                      aria-label={`Log ${side.description} too`}
                      className="rounded border-secondary accent-primary"
                    />
                    <span className={`flex-1 min-w-0 ${on ? 'text-text' : 'text-text/40 line-through'}`}>
                      {side.description}
                      <span className="block text-xs text-text/50">{sideAmountText(side, portions)} · {Math.round((Number(side.calories) || 0) * portions)} kcal</span>
                    </span>
                    {on && (
                      <span className="flex items-center gap-1">
                        <button type="button" onClick={() => step(-0.5)} disabled={portions <= 0} aria-label={`Less ${side.description}`} className="w-7 h-7 rounded-full border border-secondary text-text/70 disabled:opacity-40">−</button>
                        <button type="button" onClick={() => step(0.5)} aria-label={`More ${side.description}`} className="w-7 h-7 rounded-full border border-secondary text-text/70">+</button>
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {/* Privacy toggle */}
        <label className="flex items-center gap-2 mb-5 cursor-pointer">
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={e => setIsPrivate(e.target.checked)}
            className="rounded border-secondary accent-primary"
          />
          <span className="text-sm text-text/70">Mark as private</span>
        </label>

        {/* Error state */}
        {insertLog.isError && (
          <p className="text-sm text-red-500 mb-3">Failed to log meal. Please try again.</p>
        )}

        {/* Actions */}
        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 rounded-[--radius-btn] border border-secondary py-2.5 text-sm text-text/60 hover:text-text transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleLog}
            disabled={insertLog.isPending}
            className="flex-1 rounded-[--radius-btn] bg-primary py-2.5 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-50 transition-colors"
          >
            {insertLog.isPending ? 'Logging...' : 'Log Meal'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
