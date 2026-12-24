import { useState, useMemo, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { MEAL_SLOTS, NOT_A_MEAL_TYPES, RECIPE_TYPES, isDrinkOnly } from '../../utils/recipeSupply'
import { useIngredientUnitBackfill } from '../../hooks/useIngredientUnitBackfill'
import {
  useRecipe,
  useRecipeIngredients,
  useUpdateRecipe,
  useAddIngredient,
  useUpdateIngredient,
  useRemoveIngredient,
  useRecipes,
} from '../../hooks/useRecipes'
import {
  calcIngredientNutrition,
  calcRecipePerServing,
  wouldCreateCycle,
  applyYieldFactor,
  YIELD_FACTORS,
} from '../../utils/nutrition'
import { useFoodPrices, useReferencePrices, useSaveFoodPrice, getPriceForIngredient } from '../../hooks/useFoodPrices'
import { normaliseToCostPer100g, computeRecipeCostWithEstimates, formatCost } from '../../utils/cost'
import { typicalCostPer100g } from '../../../supabase/functions/_shared/planBudget'
import { RecipeSuggestions } from './RecipeSuggestions'
import { MyRecipeRating } from './MyRecipeRating'
import { ChildReactionsOnRecipe } from './ChildReactionsOnRecipe'
import type { DeductionResult } from '../../hooks/useInventoryDeduct'
import { useCookCompletion } from '../../hooks/useCookCompletion'
import { supabase } from '../../lib/supabase'
import { FoodSearchOverlay } from '../food/FoodSearchOverlay'
import { NutritionBar } from './NutritionBar'
import { IngredientRow } from './IngredientRow'
import { isMetricUnit, metricToGrams, portionToDisplay, formatIngredientQuantity, METRIC_UNITS } from '../../utils/ingredientDisplay'
import { MicronutrientPanel } from '../plan/MicronutrientPanel'
import { microsShown } from '../../utils/microsPref'
import { CookDeductionReceipt } from '../inventory/CookDeductionReceipt'
import { AddInventoryItemModal } from '../inventory/AddInventoryItemModal'
import type { NormalizedFoodResult, MacroSummary, RecipeIngredient, RecipeSummary } from '../../types/database'
import { StoryHead, SectionHead, Rule } from '../editorial'
import { RecipeStepsSection } from './RecipeStepsSection'
import { RecipeFreezerToggle } from './RecipeFreezerToggle'
import { RecipePrepAheadToggle } from './RecipePrepAheadToggle'
import { RecipeSideSetting } from './RecipeSideSetting'
import { RecipeUsualSides } from './RecipeUsualSides'
import { eatenGrams } from '../../../supabase/functions/_shared/recipeServings'
import { MealSizedServings } from './MealSizedServings'
import { RecipeDietSetting } from './RecipeDietSetting'
import { RecipeTagsSetting } from './RecipeTagsSetting'
import { useRecipeSteps, useRegenerateRecipeSteps } from '../../hooks/useRecipeSteps'
import { CookEntryPointOnRecipeDetail } from '../cook/CookEntryPointOnRecipeDetail'
import { AddToPlanButton } from './AddToPlanButton'
import { RecipeEditHelper } from './RecipeEditHelper'
import { useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../lib/queryKeys'
import { SuggestInput } from '../SuggestInput'

// Default yield factor when ingredient category is unknown (general cooking loss ~15%)
const DEFAULT_YIELD_FACTOR = YIELD_FACTORS['vegetables'] // 0.85

function relativeTime(isoString: string): string {
  const diffMs = Date.now() - new Date(isoString).getTime()
  const days = Math.floor(diffMs / 86400000)
  if (days < 0) return 'today'
  if (days === 0) return 'today'
  if (days === 1) return '1 day ago'
  if (days < 30) return `${days} days ago`
  const months = Math.floor(days / 30)
  return months === 1 ? '1 month ago' : `${months} months ago`
}

interface RecipeBuilderProps {
  recipeId: string
}

interface FoodDataEntry {
  name: string
  macros: MacroSummary
  micronutrients?: Record<string, number> | null
}

export interface IngredientDisplay {
  display_amount: number
  display_unit: string
}

interface QuantityModalProps {
  food: NormalizedFoodResult
  onConfirm: (grams: number, display: IngredientDisplay) => void
  onCancel: () => void
}

function QuantityModal({ food, onConfirm, onCancel }: QuantityModalProps) {
  const [grams, setGrams] = useState<string>(
    food.portions && food.portions.length > 0 ? String(food.portions[0].grams) : '100'
  )
  const [selectedPortion, setSelectedPortion] = useState<string>(
    food.portions && food.portions.length > 0 ? food.portions[0].description : 'custom'
  )
  const [count, setCount] = useState('1')

  function portionGrams(desc: string): number | null {
    return food.portions?.find(p => p.description === desc)?.grams ?? null
  }

  function handlePortionChange(desc: string) {
    setSelectedPortion(desc)
    const g = portionGrams(desc)
    if (desc !== 'custom' && g != null) setGrams(String(Math.round(g * (parseFloat(count) || 1) * 10) / 10))
  }

  function handleCountChange(value: string) {
    setCount(value)
    const g = portionGrams(selectedPortion)
    const n = parseFloat(value)
    if (g != null && !isNaN(n) && n > 0) setGrams(String(Math.round(g * n * 10) / 10))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const parsed = parseFloat(grams)
    if (isNaN(parsed) || parsed <= 0) return
    const n = parseFloat(count)
    const display = selectedPortion !== 'custom' && !isNaN(n) && n > 0
      ? portionToDisplay(selectedPortion, n)
      : { display_amount: parsed, display_unit: 'g' }
    onConfirm(parsed, display)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onCancel} />
      <div
        className="relative w-full max-w-sm p-5 mx-0 sm:mx-4"
        style={{ background: 'var(--paper-2)', border: '1.5px solid var(--rule-c)', boxShadow: '4px 4px 0 var(--tomato)' }}
      >
        <h2 className="serif text-lg mb-1" style={{ color: 'var(--ink)' }}>Set quantity</h2>
        <p className="serif-italic text-sm mb-4 truncate" style={{ color: 'var(--ink-dim)' }}>{food.name}</p>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {food.portions && food.portions.length > 0 && (
            <div className="flex flex-col gap-1">
              <label className="eyebrow">Portion</label>
              <select
                value={selectedPortion}
                onChange={e => handlePortionChange(e.target.value)}
                className="px-3 py-2 text-sm"
                style={{ background: 'transparent', border: '1px solid var(--rule-soft)', color: 'var(--ink)' }}
              >
                {food.portions.map(p => (
                  <option key={p.description} value={p.description}>
                    {p.description} ({p.grams}g)
                  </option>
                ))}
                <option value="custom">Custom (grams)</option>
              </select>
            </div>
          )}
          {selectedPortion !== 'custom' && (
            <div className="flex flex-col gap-1">
              <label className="eyebrow">How many</label>
              <input
                type="number"
                min="0.1"
                step="any"
                value={count}
                onChange={e => handleCountChange(e.target.value)}
                aria-label="How many"
                className="mono tnum px-3 py-2 text-sm"
                style={{ background: 'transparent', border: '1px solid var(--rule-soft)', color: 'var(--ink)' }}
              />
            </div>
          )}
          <div className="flex flex-col gap-1">
            <label className="eyebrow">Grams</label>
            <input
              type="number"
              min="0.1"
              step="0.1"
              value={grams}
              onChange={e => { setSelectedPortion('custom'); setGrams(e.target.value) }}
              className="mono tnum px-3 py-2 text-sm"
              style={{ background: 'transparent', border: '1px solid var(--rule-soft)', color: 'var(--ink)' }}
              autoFocus
            />
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 btn btn-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 btn btn-primary btn-sm"
            >
              Add
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

interface EditQuantityModalProps {
  ingredient: RecipeIngredient
  onConfirm: (grams: number, display: IngredientDisplay) => void
  onCancel: () => void
}

const UNIT_SUGGESTIONS = ['', 'cup', 'tbsp', 'tsp', 'clove', 'slice', 'can', 'pinch', 'bunch', ...METRIC_UNITS]

function EditQuantityModal({ ingredient, onConfirm, onCancel }: EditQuantityModalProps) {
  const hasDisplay = ingredient.display_unit != null && ingredient.display_amount != null && ingredient.display_amount > 0
  const [amount, setAmount] = useState<string>(String(hasDisplay ? ingredient.display_amount : ingredient.quantity_grams))
  const [unit, setUnit] = useState<string>(hasDisplay ? ingredient.display_unit! : 'g')
  const [grams, setGrams] = useState<string>(String(ingredient.quantity_grams))
  // Grams in one of the original unit, so changing the amount keeps the weight in step.
  const gramsPerUnit = hasDisplay ? ingredient.quantity_grams / ingredient.display_amount! : 1

  function recalcGrams(nextAmount: string, nextUnit: string) {
    const n = parseFloat(nextAmount)
    if (isNaN(n) || n <= 0) return
    if (isMetricUnit(nextUnit)) setGrams(String(Math.round(metricToGrams(n, nextUnit) * 10) / 10))
    else if (nextUnit === (hasDisplay ? ingredient.display_unit : 'g')) setGrams(String(Math.round(gramsPerUnit * n * 10) / 10))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const parsedGrams = parseFloat(grams)
    const parsedAmount = parseFloat(amount)
    if (isNaN(parsedGrams) || parsedGrams <= 0 || isNaN(parsedAmount) || parsedAmount <= 0) return
    onConfirm(parsedGrams, { display_amount: parsedAmount, display_unit: unit.trim() })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onCancel} />
      <div
        className="relative w-full max-w-sm p-5 mx-0 sm:mx-4"
        style={{ background: 'var(--paper-2)', border: '1.5px solid var(--rule-c)', boxShadow: '4px 4px 0 var(--tomato)' }}
      >
        <h2 className="serif text-lg mb-4" style={{ color: 'var(--ink)' }}>Edit quantity</h2>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex gap-2">
            <div className="flex flex-col gap-1 w-24">
              <label className="eyebrow" htmlFor="edit-amount">Amount</label>
              <input
                id="edit-amount"
                type="number"
                min="0.01"
                step="any"
                value={amount}
                onChange={e => { setAmount(e.target.value); recalcGrams(e.target.value, unit) }}
                className="mono tnum px-3 py-2 text-sm"
                style={{ background: 'transparent', border: '1px solid var(--rule-soft)', color: 'var(--ink)' }}
                autoFocus
              />
            </div>
            <div className="flex flex-col gap-1 flex-1">
              <label className="eyebrow" htmlFor="edit-unit">Unit</label>
              <SuggestInput
                id="edit-unit"
                value={unit}
                options={UNIT_SUGGESTIONS.filter(Boolean)}
                placeholder="blank = count (2 eggs)"
                onValueChange={next => { setUnit(next); recalcGrams(amount, next) }}
                className="w-full px-3 py-2 text-sm"
                style={{ background: 'transparent', border: '1px solid var(--rule-soft)', color: 'var(--ink)' }}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="eyebrow">Grams (for nutrition and cost)</label>
            <input
              type="number"
              min="0.1"
              step="0.1"
              value={grams}
              onChange={e => setGrams(e.target.value)}
              className="mono tnum px-3 py-2 text-sm"
              style={{ background: 'transparent', border: '1px solid var(--rule-soft)', color: 'var(--ink)' }}
            />
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 btn btn-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 btn btn-primary btn-sm"
            >
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

/**
 * Fetch ingredients for a recipe from Supabase for cycle detection.
 */
async function getIngredientsForCycle(id: string): Promise<{ ingredient_type: string; ingredient_id: string }[]> {
  const { data } = await supabase
    .from('recipe_ingredients')
    .select('ingredient_type, ingredient_id')
    .eq('recipe_id', id)
  return data ?? []
}

/**
 * Recipe picker section shown inside the food search overlay.
 * Lists all household recipes excluding the current one being edited.
 */
interface RecipePickerProps {
  currentRecipeId: string
  recipes: RecipeSummary[]
  onSelect: (recipe: RecipeSummary) => void
  cycleError: string | null
}

function RecipePicker({ currentRecipeId, recipes, onSelect, cycleError }: RecipePickerProps) {
  const available = recipes.filter(r => r.id !== currentRecipeId)

  if (available.length === 0) {
    return (
      <p className="serif-italic text-sm text-center py-4" style={{ color: 'var(--ink-dim)' }}>
        No other recipes available to add.
      </p>
    )
  }

  return (
    <div className="flex flex-col">
      {cycleError && (
        <p className="serif-italic text-sm px-3 py-2 mb-2" style={{ color: 'var(--tomato)', border: '1px dashed var(--rule-c)', background: 'var(--paper-2)' }}>
          {cycleError}
        </p>
      )}
      {available.map(recipe => (
        <button
          key={recipe.id}
          onClick={() => onSelect(recipe)}
          className="flex items-center gap-2 px-1 py-2.5 text-left w-full hover:bg-paper-2 transition-colors"
          style={{ background: 'transparent', border: 0, borderBottom: '1px dashed var(--rule-soft)', cursor: 'pointer' }}
        >
          <span className="mono shrink-0" style={{ fontSize: 10, letterSpacing: '0.1em', color: 'var(--butter)', border: '1px solid var(--rule-soft)', padding: '1px 5px' }}>R</span>
          <span className="serif text-sm truncate flex-1" style={{ color: 'var(--ink)' }}>{recipe.name}</span>
          <span className="mono tnum shrink-0" style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>{recipe.servings} srv</span>
        </button>
      ))}
    </div>
  )
}

/**
 * Main recipe builder component.
 * Manages ingredient list, food search overlay, and live per-serving nutrition bar.
 */
export function RecipeBuilder({ recipeId }: RecipeBuilderProps) {
  useIngredientUnitBackfill()
  const queryClient = useQueryClient()
  const { data: recipe, isPending: recipePending } = useRecipe(recipeId)
  const { data: ingredients, isPending: ingredientsPending } = useRecipeIngredients(recipeId)
  const { data: allRecipes } = useRecipes()
  const { data: foodPrices } = useFoodPrices()
  const { data: referencePrices } = useReferencePrices()
  const saveFoodPrice = useSaveFoodPrice()

  const updateRecipe = useUpdateRecipe()
  const navigate = useNavigate()
  const location = useLocation()
  const addIngredient = useAddIngredient()
  const updateIngredient = useUpdateIngredient()
  const removeIngredient = useRemoveIngredient()
  const { runCookCompletion, isPending: cookPending } = useCookCompletion()
  const { data: stepsData } = useRecipeSteps(recipeId)
  const regenerateSteps = useRegenerateRecipeSteps()
  // A recipe saved without steps (imported, or made by the planner) has them
  // written the first time it is opened: once, so a failure does not loop
  const stepsAskedFor = useRef<string | null>(null)
  const [editHelper, setEditHelper] = useState<{ opening?: string } | null>(null)
  useEffect(() => {
    if (!recipe || recipe.instructions !== null || !ingredients || ingredients.length === 0) return
    if (stepsAskedFor.current === recipe.id) return
    stepsAskedFor.current = recipe.id
    regenerateSteps.mutate({
      recipeId: recipe.id,
      recipeName: recipe.name,
      servings: recipe.servings,
      ingredientsSnapshot: ingredients.map(ing => ({
        name: ing.ingredient_name ?? '',
        quantity_grams: ing.quantity_grams,
        amount: formatIngredientQuantity(ing).text,
      })),
      notes: recipe.notes,
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipe, ingredients])
  const [cookConfirmation, setCookConfirmation] = useState<string | null>(null)
  const [deductionResult, setDeductionResult] = useState<DeductionResult | null>(null)
  const [showLeftoverModal, setShowLeftoverModal] = useState(false)

  const [localName, setLocalName] = useState<string | null>(null)
  const [localServings, setLocalServings] = useState<string | null>(null)
  const [localNotes, setLocalNotes] = useState<string | null>(null)
  const [ingredientSearchOpen, setIngredientSearchOpen] = useState(false)
  const [showFoodSearch, setShowFoodSearch] = useState(false)
  const [, setSearchTab] = useState<'food' | 'recipe'>('food')
  const [pendingFood, setPendingFood] = useState<NormalizedFoodResult | null>(null)
  const [pendingRecipe, setPendingRecipe] = useState<RecipeSummary | null>(null)
  const [editingIngredient, setEditingIngredient] = useState<RecipeIngredient | null>(null)
  const [foodDataMap, setFoodDataMap] = useState<Record<string, FoodDataEntry>>({})

  // Hydrate foodDataMap from ingredient snapshot columns, falling back to custom_foods for legacy rows
  useEffect(() => {
    if (!ingredients || ingredients.length === 0) return

    const newEntries: Record<string, FoodDataEntry> = {}
    const missingIds: string[] = []

    for (const ing of ingredients) {
      if (foodDataMap[ing.ingredient_id]) continue

      // Use snapshot columns if available
      if (ing.calories_per_100g != null && ing.ingredient_name) {
        newEntries[ing.ingredient_id] = {
          name: ing.ingredient_name,
          macros: {
            calories: ing.calories_per_100g,
            protein: ing.protein_per_100g ?? 0,
            fat: ing.fat_per_100g ?? 0,
            carbs: ing.carbs_per_100g ?? 0,
          },
          micronutrients: ing.micronutrients ?? null,
        }
      } else if (ing.ingredient_type === 'food') {
        missingIds.push(ing.ingredient_id)
      }
    }

    if (Object.keys(newEntries).length > 0) {
      setFoodDataMap(prev => ({ ...prev, ...newEntries }))
    }

    if (missingIds.length === 0) return

    // Fallback: fetch from custom_foods for legacy ingredients without snapshots
    async function hydrate() {
      const { data: customFoods } = await supabase
        .from('custom_foods')
        .select('id, name, calories_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g, micronutrients')
        .in('id', missingIds)

      if (!customFoods || customFoods.length === 0) return

      const fetched: Record<string, FoodDataEntry> = {}
      for (const f of customFoods) {
        fetched[f.id] = {
          name: f.name,
          macros: {
            calories: f.calories_per_100g,
            protein: f.protein_per_100g,
            fat: f.fat_per_100g,
            carbs: f.carbs_per_100g,
          },
          micronutrients: (f.micronutrients ?? null) as Record<string, number> | null,
        }
      }

      setFoodDataMap(prev => ({ ...prev, ...fetched }))
    }

    hydrate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ingredients])

  // Sync notes from server on first load
  useEffect(() => {
    if (recipe?.notes !== undefined && localNotes === null) {
      setLocalNotes(recipe.notes ?? '')
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipe?.notes])

  const [cycleError, setCycleError] = useState<string | null>(null)
  const [cycleCheckInProgress, setCycleCheckInProgress] = useState(false)

  const [localDescription, setLocalDescription] = useState<string | null>(null)
  const displayName = localName ?? recipe?.name ?? ''
  const displayServings = localServings ?? String(recipe?.servings ?? 1)

  function handleNameBlur() {
    if (!recipe || localName === null) return
    const trimmed = localName.trim()
    if (trimmed && trimmed !== recipe.name) {
      updateRecipe.mutate({ id: recipe.id, updates: { name: trimmed } })
    }
    setLocalName(null)
  }

  // A dessert, a side or an ingredient is not a meal: picking one clears the
  // others and the meals, and picking a meal clears them. A beverage can sit
  // beside a meal (a breakfast smoothie is both), so each keeps the other.
  function handleToggleType(type: string) {
    if (!recipe) return
    const current = recipe.meal_types ?? []
    const isExtra = (t: string) => NOT_A_MEAL_TYPES.includes(t)
    const isMeal = (t: string) => (MEAL_SLOTS as readonly string[]).includes(t)
    const next = current.includes(type)
      ? current.filter(t => t !== type)
      : type === 'Beverage'
        ? [...current.filter(isMeal), type]
        : isExtra(type)
          ? [type]
          : [...current.filter(t => !isExtra(t) || t === 'Beverage'), type]
    updateRecipe.mutate({ id: recipe.id, updates: { meal_types: next } })
  }

  function handleDescriptionBlur() {
    if (!recipe || localDescription === null) return
    const trimmed = localDescription.trim()
    if (trimmed !== (recipe.description ?? '')) {
      updateRecipe.mutate({ id: recipe.id, updates: { description: trimmed || null } })
    }
    setLocalDescription(null)
  }

  function handleServingsBlur() {
    if (!recipe || localServings === null) return
    // Halves count: a recipe sized by the meal often makes 2.5 servings
    const parsed = Math.round(parseFloat(localServings) * 2) / 2
    if (!isNaN(parsed) && parsed > 0 && parsed !== recipe.servings) {
      updateRecipe.mutate({ id: recipe.id, updates: { servings: parsed } })
    }
    setLocalServings(null)
  }

  function handleFoodSelected(food: NormalizedFoodResult) {
    setIngredientSearchOpen(false)
    setShowFoodSearch(false)
    setPendingFood(food)
  }

  function handleQuantityConfirm(grams: number, display: IngredientDisplay) {
    if (!pendingFood) return

    const food = pendingFood
    const macros: MacroSummary = {
      calories: food.calories,
      protein: food.protein,
      fat: food.fat,
      carbs: food.carbs,
    }

    setFoodDataMap(prev => ({
      ...prev,
      [food.id]: { name: food.name, macros, micronutrients: food.micronutrients ?? null },
    }))

    const nextOrder = (ingredients?.length ?? 0)
    addIngredient.mutate({
      recipe_id: recipeId,
      ingredient_type: 'food',
      ingredient_id: food.id,
      quantity_grams: grams,
      weight_state: 'raw',
      sort_order: nextOrder,
      ingredient_name: food.name,
      calories_per_100g: food.calories,
      protein_per_100g: food.protein,
      fat_per_100g: food.fat,
      carbs_per_100g: food.carbs,
      micronutrients: food.micronutrients ?? null,
      ...display,
    }, {
      onSuccess: () => {
        // D-03: eager step generation on ingredient mutation (V-07: name/servings changes do NOT trigger)
        if (recipe && ingredients) {
          const ingredientsSnapshot = [...ingredients, {
            ingredient_name: food.name,
            quantity_grams: grams,
            ...display,
          }].map(ing => ({
            name: (ing as { ingredient_name?: string | null; name?: string }).ingredient_name ?? (ing as { name?: string }).name ?? '',
            quantity_grams: ing.quantity_grams,
            amount: formatIngredientQuantity(ing).text,
          }))
          regenerateSteps.mutate({
            recipeId,
            recipeName: recipe.name,
            servings: recipe.servings,
            ingredientsSnapshot,
            existingSteps: stepsData?.instructions ?? undefined,
            notes: recipe.notes,
          })
        }
      },
    })

    setPendingFood(null)
  }

  async function handleRecipeSelected(selectedRecipe: RecipeSummary) {
    setCycleError(null)
    setCycleCheckInProgress(true)

    try {
      const hasCycle = await wouldCreateCycle(recipeId, selectedRecipe.id, getIngredientsForCycle)
      if (hasCycle) {
        setCycleError('Cannot add this recipe — it would create a circular reference.')
        return
      }

      // Proceed to quantity entry
      setPendingRecipe(selectedRecipe)
      setShowFoodSearch(false)
    } finally {
      setCycleCheckInProgress(false)
    }
  }

  async function handleRecipeQuantityConfirm(grams: number, display: IngredientDisplay) {
    if (!pendingRecipe) return

    const selectedRecipe = pendingRecipe
    // Resolve sub-recipe nutrition: fetch its ingredients and calculate total macros per 100g equivalent
    const subNutrition = await resolveRecipeNutrition(selectedRecipe.id, grams)

    setFoodDataMap(prev => ({
      ...prev,
      [selectedRecipe.id]: { name: selectedRecipe.name, macros: subNutrition.per100g },
    }))

    const nextOrder = (ingredients?.length ?? 0)
    addIngredient.mutate({
      recipe_id: recipeId,
      ingredient_type: 'recipe',
      ingredient_id: selectedRecipe.id,
      quantity_grams: grams,
      weight_state: 'raw',
      sort_order: nextOrder,
      ingredient_name: selectedRecipe.name,
      calories_per_100g: subNutrition.per100g.calories,
      protein_per_100g: subNutrition.per100g.protein,
      fat_per_100g: subNutrition.per100g.fat,
      carbs_per_100g: subNutrition.per100g.carbs,
      ...display,
    }, {
      onSuccess: () => {
        // D-03: eager step generation on ingredient mutation (V-07: name/servings changes do NOT trigger)
        if (recipe && ingredients) {
          const ingredientsSnapshot = [...ingredients, {
            ingredient_name: selectedRecipe.name,
            quantity_grams: grams,
            ...display,
          }].map(ing => ({
            name: (ing as { ingredient_name?: string | null; name?: string }).ingredient_name ?? (ing as { name?: string }).name ?? '',
            quantity_grams: ing.quantity_grams,
            amount: formatIngredientQuantity(ing).text,
          }))
          regenerateSteps.mutate({
            recipeId,
            recipeName: recipe.name,
            servings: recipe.servings,
            ingredientsSnapshot,
            existingSteps: stepsData?.instructions ?? undefined,
            notes: recipe.notes,
          })
        }
      },
    })

    setPendingRecipe(null)
  }

  function handleEditConfirm(grams: number, display: IngredientDisplay) {
    if (!editingIngredient) return
    const editedIngId = editingIngredient.id
    updateIngredient.mutate({
      id: editingIngredient.id,
      recipe_id: editingIngredient.recipe_id,
      updates: { quantity_grams: grams, ...display },
    }, {
      onSuccess: () => {
        // D-03: eager step generation on ingredient mutation (V-07: name/servings changes do NOT trigger)
        if (recipe && ingredients) {
          const ingredientsSnapshot = ingredients.map(ing => ({
            name: ing.ingredient_name ?? '',
            quantity_grams: ing.id === editedIngId ? grams : ing.quantity_grams,
            amount: formatIngredientQuantity(ing.id === editedIngId ? { quantity_grams: grams, ...display } : ing).text,
          }))
          regenerateSteps.mutate({
            recipeId,
            recipeName: recipe.name,
            servings: recipe.servings,
            ingredientsSnapshot,
            existingSteps: stepsData?.instructions ?? undefined,
            notes: recipe.notes,
          })
        }
      },
    })
    setEditingIngredient(null)
  }

  function handleRemove(ingredient: RecipeIngredient) {
    removeIngredient.mutate({ id: ingredient.id, recipe_id: ingredient.recipe_id })
  }

  function handleToggleWeightState(ingredient: RecipeIngredient) {
    const nextState = ingredient.weight_state === 'raw' ? 'cooked' : 'raw'
    updateIngredient.mutate({
      id: ingredient.id,
      recipe_id: ingredient.recipe_id,
      updates: { weight_state: nextState },
    })
  }

  function handleSavePrice(
    ingredient: RecipeIngredient,
    amount: number,
    quantityValue: number,
    unit: 'g' | 'kg' | 'ml' | 'l',
    store: string
  ) {
    const cost_per_100g = normaliseToCostPer100g(amount, quantityValue, unit)
    const foodName = foodDataMap[ingredient.ingredient_id]?.name ?? ingredient.ingredient_name ?? ''
    saveFoodPrice.mutate({
      food_id: ingredient.ingredient_id,
      food_name: foodName,
      store,
      cost_per_100g,
    })
  }

  async function handleMarkAsCooked() {
    if (!recipe || !ingredients) return
    const outcome = await runCookCompletion({
      recipeId: recipe.id,
      recipeName: recipe.name,
      servings: recipe.servings,
      ingredients,
    })
    if (outcome.spendLogged) {
      const msg = outcome.isPartial
        ? `Cooked — ${formatCost(outcome.totalCost)} recorded, part of it an estimate`
        : 'Cooked — spend recorded'
      setCookConfirmation(msg)
      setTimeout(() => setCookConfirmation(null), 2000)
    }
    if (outcome.deductionResult) {
      setDeductionResult(outcome.deductionResult)
    }
  }

  const perServingNutrition = useMemo(() => {
    if (!ingredients || !recipe) return { calories: 0, protein: 0, fat: 0, carbs: 0 }

    const servings = recipe.servings > 0 ? recipe.servings : 1
    const withNutrition = ingredients
      .map(ing => {
        const entry = foodDataMap[ing.ingredient_id]
        if (!entry) return null

        // Apply yield factor for cooked ingredients
        const effectiveGrams = applyYieldFactor(
          ing.quantity_grams,
          ing.weight_state,
          DEFAULT_YIELD_FACTOR,
        )

        return { nutrition: calcIngredientNutrition(entry.macros, effectiveGrams) }
      })
      .filter((x): x is { nutrition: MacroSummary } => x !== null)

    if (withNutrition.length === 0) return { calories: 0, protein: 0, fat: 0, carbs: 0 }
    return calcRecipePerServing(withNutrition, servings)
  }, [ingredients, recipe, foodDataMap])

  // Aggregate micronutrients from all ingredients that have micronutrient data (per serving)
  const perServingMicronutrients = useMemo((): Record<string, number> | null => {
    if (!ingredients || !recipe) return null

    const servings = recipe.servings > 0 ? recipe.servings : 1
    const totals: Record<string, number> = {}
    let hasAny = false

    for (const ing of ingredients) {
      const entry = foodDataMap[ing.ingredient_id]
      if (!entry?.micronutrients) continue

      const factor = ing.quantity_grams / 100
      for (const [key, value] of Object.entries(entry.micronutrients)) {
        if (value == null) continue
        totals[key] = (totals[key] ?? 0) + value * factor
        hasAny = true
      }
    }

    if (!hasAny) return null
    // Divide totals by servings to get per-serving values
    const perServing: Record<string, number> = {}
    for (const [key, total] of Object.entries(totals)) {
      perServing[key] = total / servings
    }
    return perServing
  }, [ingredients, recipe, foodDataMap])

  function handleOpenFoodSearch() {
    setSearchTab('food')
    setCycleError(null)
    setIngredientSearchOpen(true)
  }

  function handleOpenRecipeSearch() {
    setSearchTab('recipe')
    setCycleError(null)
    setShowFoodSearch(true)
  }

  if (recipePending && ingredientsPending) {
    return (
      <div
        className="paper px-4 md:px-8 pt-4 md:pt-6 pb-24 md:pb-8 font-sans"
        aria-live="polite"
        aria-label="Importing recipe, please wait…"
      >
        <div className="flex flex-col gap-4">
          <div className="h-9 w-3/4 animate-pulse bg-paper-2" style={{ border: '1px solid var(--rule-soft)' }} aria-hidden="true" />
          <div className="h-9 w-1/4 animate-pulse bg-paper-2" style={{ border: '1px solid var(--rule-soft)' }} aria-hidden="true" />
          <div className="h-5 w-24 animate-pulse bg-paper-2" style={{ border: '1px solid var(--rule-soft)' }} aria-hidden="true" />
          <div className="h-14 animate-pulse bg-paper-2" style={{ border: '1px solid var(--rule-soft)' }} aria-hidden="true" />
          <div className="h-14 animate-pulse bg-paper-2" style={{ border: '1px solid var(--rule-soft)' }} aria-hidden="true" />
          <div className="h-14 animate-pulse bg-paper-2" style={{ border: '1px solid var(--rule-soft)' }} aria-hidden="true" />
          <div className="h-5 w-16 animate-pulse bg-paper-2" style={{ border: '1px solid var(--rule-soft)' }} aria-hidden="true" />
          <div className="h-12 animate-pulse bg-paper-2" style={{ border: '1px solid var(--rule-soft)' }} aria-hidden="true" />
          <div className="h-12 animate-pulse bg-paper-2" style={{ border: '1px solid var(--rule-soft)' }} aria-hidden="true" />
        </div>
      </div>
    )
  }

  if (recipePending) {
    return (
      <div className="paper flex items-center justify-center py-16">
        <p className="serif-italic text-base" style={{ color: 'var(--ink-soft)' }}>Loading recipe…</p>
      </div>
    )
  }

  if (!recipe) {
    return (
      <div className="paper flex items-center justify-center py-16">
        <p className="serif-italic text-base" style={{ color: 'var(--ink-soft)' }}>Recipe not found.</p>
      </div>
    )
  }

  // Build a NormalizedFoodResult shim so QuantityModal can be reused for recipes
  const pendingRecipeAsFood: NormalizedFoodResult | null = pendingRecipe
    ? {
        id: pendingRecipe.id,
        name: pendingRecipe.name,
        source: 'custom',
        calories: 0,
        protein: 0,
        fat: 0,
        carbs: 0,
      }
    : null

  return (
    <>
      {/* Room at the bottom for the per-serving bar (and the tab bar on a phone) */}
      <div className="paper px-4 md:px-8 pt-4 md:pt-6 pb-28 md:pb-16 font-sans">
        {/* Back to the screen this recipe was opened from */}
        <button
          type="button"
          onClick={() => (location.key === 'default' ? navigate('/recipes') : navigate(-1))}
          className="mono no-print"
          style={{ background: 'none', border: 0, padding: '4px 0', cursor: 'pointer', fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}
        >
          ← Back
        </button>
        {/* Story head */}
        <StoryHead
          kicker="RECIPE"
          headline="The Recipe"
          byline={recipe?.servings ? `Serves ${recipe.servings}` : null}
          size="sm"
        />

        {/* Recipe header */}
        <div className="mb-6 mt-4 flex flex-col gap-3">
          <input
            type="text"
            value={displayName}
            onChange={e => setLocalName(e.target.value)}
            onBlur={handleNameBlur}
            placeholder="Recipe name"
            className="serif text-2xl py-1 w-full focus:outline-none"
            style={{ background: 'transparent', border: 0, borderBottom: '1px solid var(--rule-soft)', color: 'var(--ink)', letterSpacing: '-0.01em' }}
          />
          <textarea
            value={localNotes ?? recipe?.notes ?? ''}
            onChange={e => setLocalNotes(e.target.value)}
            onInput={e => {
              const el = e.currentTarget
              el.style.height = 'auto'
              el.style.height = el.scrollHeight + 'px'
            }}
            onBlur={() => {
              if (localNotes !== null && localNotes !== (recipe?.notes ?? '')) {
                updateRecipe.mutate({ id: recipeId, updates: { notes: localNotes || null } })
              }
              setLocalNotes(null)
            }}
            placeholder="Add notes or variations..."
            className="serif-italic w-full text-sm focus:outline-none resize-none overflow-hidden"
            style={{ background: 'transparent', border: 'none', color: 'var(--ink-dim)' }}
            rows={1}
          />
          {recipe?.created_at && (
            <span
              className="mono"
              style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}
              title={new Date(recipe.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}
            >
              Created {relativeTime(recipe.created_at)}
            </span>
          )}
          <div className="flex items-center gap-2">
            <label className="eyebrow shrink-0">Servings:</label>
            <input
              type="number"
              min="0.5"
              step="0.5"
              value={displayServings}
              onChange={e => setLocalServings(e.target.value)}
              onBlur={handleServingsBlur}
              className="mono tnum w-20 px-2 py-1 text-sm focus:outline-none"
              style={{ background: 'transparent', border: '1px solid var(--rule-soft)', color: 'var(--ink)' }}
            />
          </div>
          {recipe && (
            <MealSizedServings
              recipe={recipe}
              totalCalories={(ingredients ?? []).reduce((sum, ingredient) => sum + (ingredient.calories_per_100g ?? 0) * (ingredient.quantity_grams / 100), 0)}
              totalGrams={eatenGrams(recipe.name, ingredients ?? [])}
            />
          )}

          {/* Source URL attribution (D-13) — shown only for imported recipes */}
          {recipe?.source_url && (
            <p className="serif-italic text-xs" style={{ color: 'var(--ink-soft)' }}>
              <a
                href={recipe.source_url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="View original recipe source"
              >
                {(() => {
                  try {
                    return `Imported from ${new URL(recipe.source_url).hostname}`
                  } catch {
                    return `Imported from ${recipe.source_url.slice(0, 60)}${recipe.source_url.length > 60 ? '…' : ''}`
                  }
                })()}
              </a>
            </p>
          )}

          {/* Cost per serving badge */}
          {(() => {
            const ingredientsWithCost = (ingredients ?? []).map(ing => ({
              quantity_grams: ing.quantity_grams,
              cost_per_100g: getPriceForIngredient(foodPrices ?? [], ing.ingredient_id, undefined, ing.ingredient_name, referencePrices),
              name: ing.ingredient_name,
            }))
            const typical = typicalCostPer100g((referencePrices ?? []).map(r => r.cost_per_100g))
            const { costPerServing, estimatedPerServing, unpricedCount, totalCount } =
              computeRecipeCostWithEstimates(ingredientsWithCost, recipe.servings, typical)
            if (totalCount === 0 || costPerServing === 0) return null
            return (
              <p className="mono tnum" style={{ fontSize: 11, letterSpacing: '0.08em', color: 'var(--tomato)' }} data-testid="recipe-cost">
                {`${formatCost(costPerServing)}/serving · ${recipe.servings} servings`}
                {estimatedPerServing > 0 &&
                  ` · about ${formatCost(estimatedPerServing)} of it is an estimate (${unpricedCount} of ${totalCount} ingredients have no price)`}
              </p>
            )
          })()}

          {/* Freezer toggle */}
          {recipe && (
            <RecipeFreezerToggle
              recipeId={recipe.id}
              value={stepsData?.freezer_friendly ?? null}
              shelfLifeWeeks={stepsData?.freezer_shelf_life_weeks ?? null}
            />
          )}

          {recipe && <RecipePrepAheadToggle recipeId={recipe.id} value={recipe.prep_ahead ? (recipe.prep_ahead_kind ?? 'make') : null} />}

          {recipe && <RecipeSideSetting recipeId={recipe.id} mealTypes={recipe.meal_types ?? []} needsSide={recipe.needs_side ?? null} sideKind={recipe.side_kind ?? null} />}

          {recipe && <RecipeUsualSides recipeId={recipe.id} mealTypes={recipe.meal_types ?? []} />}

          {recipe && ingredients && (
            <RecipeDietSetting recipeId={recipe.id} ingredientNames={ingredients.map(ing => ing.ingredient_name ?? '')} override={recipe.diet_override ?? null} />
          )}

          {recipe && <RecipeTagsSetting recipeId={recipe.id} tags={recipe.tags ?? []} />}

          {recipe && (
            <input
              type="text"
              value={localDescription ?? recipe.description ?? ''}
              onChange={e => setLocalDescription(e.target.value)}
              onBlur={handleDescriptionBlur}
              maxLength={300}
              placeholder="Add a one-line description"
              aria-label="Description"
              className="w-full serif-italic"
              style={{ fontSize: 15, color: 'var(--ink-dim)', background: 'transparent', border: 0, borderBottom: '1px dashed var(--rule-soft)', padding: '2px 0' }}
            />
          )}

          {/* What the recipe is for: the meals it can be planned at, or a dessert, side, beverage or ingredient */}
          {recipe && (
            <div data-testid="recipe-types">
              <span className="eyebrow block mb-1">This recipe is for</span>
              <div className="flex gap-2 flex-wrap">
                {RECIPE_TYPES.map(type => {
                  const on = (recipe.meal_types ?? []).includes(type)
                  return (
                    <button
                      key={type}
                      type="button"
                      aria-pressed={on}
                      onClick={() => handleToggleType(type)}
                      className="mono"
                      style={{
                        fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', padding: '6px 10px', cursor: 'pointer',
                        border: '1px solid var(--rule-c)',
                        background: on ? 'var(--ink)' : 'transparent',
                        color: on ? 'var(--paper)' : 'var(--ink-dim)',
                      }}
                    >
                      {type}
                    </button>
                  )
                })}
              </div>
              <p className="serif-italic mt-1" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>
                {(recipe.meal_types ?? []).includes('Ingredient')
                  ? 'Generate does not plan this. Add it to other recipes as an ingredient.'
                  : isDrinkOnly(recipe.meal_types)
                  ? 'Generate does not plan this. Add it to a meal with "+ add a course, side or drink", or to a day with "+ make". A drink with alcohol is left off for children. Pick a meal as well if it stands in for one, like a breakfast smoothie.'
                  : (recipe.meal_types ?? []).includes('Beverage')
                  ? 'A drink that is also a meal: Generate plans it only at the meals picked, and it is kept under Beverages too.'
                  : (recipe.meal_types ?? []).some(type => type === 'Dessert' || type === 'Side')
                  ? 'Generate does not plan this as a meal. Add it to a meal with "+" or to a day with "+ make".'
                  : (recipe.meal_types ?? []).length === 0
                    ? 'Nothing picked: Generate may plan it at any meal.'
                    : 'Generate plans it only at the meals picked.'}
              </p>
            </div>
          )}

          {/* The helper that changes this recipe: what it changes is made here, and the steps are rewritten to match */}
          {recipe && editHelper && (
            <RecipeEditHelper
              recipeId={recipe.id}
              recipeName={recipe.name}
              servings={recipe.servings}
              ingredients={ingredients ?? []}
              steps={recipe.instructions ?? []}
              opening={editHelper.opening}
              onClose={() => setEditHelper(null)}
              onApplied={async made => {
                // With no steps the page writes them again, from the ingredients as they now are.
                // Steps reworded by hand in the same go are kept instead: rewriting would lose them
                if (made.ingredients && !made.steps) {
                  stepsAskedFor.current = null
                  await supabase.from('recipes').update({ instructions: null }).eq('id', recipe.id)
                }
                queryClient.invalidateQueries({ queryKey: queryKeys.recipes.detail(recipe.id) })
                queryClient.invalidateQueries({ queryKey: queryKeys.recipeSteps.detail(recipe.id) })
                // Opened from what people said about it: changing the recipe is dealing with that
                if (editHelper.opening) {
                  await supabase.from('recipe_ratings').update({ addressed_at: new Date().toISOString() } as never).eq('recipe_id', recipe.id).is('addressed_at' as 'recipe_id', null)
                  queryClient.invalidateQueries({ queryKey: ['recipe-feedback'] })
                }
              }}
            />
          )}

          {recipe && (
            <div className="mt-4 no-print">
              <MyRecipeRating recipeId={recipe.id} recipeName={recipe.name} />
            </div>
          )}

          {recipe && (
            <div className="mt-3 no-print">
              <ChildReactionsOnRecipe recipeId={recipe.id} recipeName={recipe.name} />
            </div>
          )}

          {/* Ways to cook it with what is in the house, or for less */}
          {recipe && (ingredients ?? []).length > 0 && (
            <RecipeSuggestions recipeId={recipe.id} onChangeWithHelper={opening => setEditHelper({ opening })} recipeName={recipe.name} servings={recipe.servings} ingredients={ingredients ?? []} mealTypes={recipe.meal_types} />
          )}

          {/* Cook this recipe entry point, and putting it on this week's plan */}
          {recipe && (
            <div className="flex flex-wrap items-center gap-3">
              <CookEntryPointOnRecipeDetail recipe={recipe} isWritingSteps={regenerateSteps.isPending} />
              <AddToPlanButton recipeId={recipe.id} recipeName={recipe.name} />
            </div>
          )}

          {/* Mark as Cooked button */}
          <div className="flex items-center gap-3">
            <button
              onClick={handleMarkAsCooked}
              disabled={cookPending}
              className="btn btn-primary btn-sm"
            >
              {cookPending ? 'Recording...' : 'Mark as Cooked'}
            </button>
            {cookConfirmation && (
              <span className="mono" style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--chartreuse)' }}>{cookConfirmation}</span>
            )}
          </div>

        </div>

        {/* Ingredient list */}
        <div className="mb-4">
          <SectionHead label="Ingredients" aux={ingredients ? `${ingredients.length} item${ingredients.length === 1 ? '' : 's'}` : undefined} />
          <Rule />
          {ingredientsPending ? (
            <div className="flex flex-col gap-2 mt-2">
              {[1, 2].map(i => (
                <div key={i} className="h-14 bg-paper-2 animate-pulse" style={{ border: '1px solid var(--rule-soft)' }} />
              ))}
            </div>
          ) : !ingredients || ingredients.length === 0 ? (
            <p className="serif-italic text-sm text-center py-8" style={{ color: 'var(--ink-dim)' }}>
              No ingredients yet. Add one below.
            </p>
          ) : (
            <div className="flex flex-col">
              {ingredients.map(ing => (
                <div key={ing.id} style={{ borderBottom: '1px dashed var(--rule-soft)', padding: '4px 0' }}>
                  <IngredientRow
                    ingredient={ing}
                    foodData={foodDataMap[ing.ingredient_id] ?? null}
                    onEdit={() => setEditingIngredient(ing)}
                    onRemove={() => handleRemove(ing)}
                    onToggleWeightState={() => handleToggleWeightState(ing)}
                    price={getPriceForIngredient(foodPrices ?? [], ing.ingredient_id, undefined, ing.ingredient_name, referencePrices)}
                    onSavePrice={(amount, qty, unit, store) => handleSavePrice(ing, amount, qty, unit, store)}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Steps section */}
        {recipe && (
          <RecipeStepsSection
            recipeId={recipe.id}
            recipeName={recipe.name}
            servings={recipe.servings}
            ingredientsSnapshot={(ingredients ?? []).map(ing => ({ name: ing.ingredient_name ?? '', quantity_grams: ing.quantity_grams, amount: formatIngredientQuantity(ing).text }))}
            notes={recipe.notes}
            onAskOtherWay={(stepNumber, stepText, how) => setEditHelper({ opening: `Step ${stepNumber} ("${stepText}"): do it ${how} instead. Reword any other step that no longer fits because of it, and leave the rest as they are.` })}
          />
        )}

        {/* Search ingredients trigger */}
        <button
          onClick={handleOpenFoodSearch}
          className="w-full px-4 py-3 flex items-center gap-2 text-left hover:bg-paper-2 transition-colors"
          style={{ background: 'transparent', border: '1.5px dashed var(--rule-c)', cursor: 'pointer' }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" style={{ color: 'var(--ink-soft)' }}>
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <span className="serif-italic text-sm" style={{ color: 'var(--ink-soft)' }}>Search ingredients</span>
        </button>

        {/* Add recipe ingredient button */}
        <button
          onClick={handleOpenRecipeSearch}
          className="btn btn-sm w-full mt-2"
        >
          + Add Recipe as Ingredient
        </button>
      </div>

      {/* Sticky nutrition bar */}
      <NutritionBar macros={perServingNutrition} />

      {/* Micronutrient panel — shown below macro summary when ingredient data is available */}
      {perServingMicronutrients && (
        <div className="px-4 md:px-8 pb-4 w-full">
          {microsShown() && <MicronutrientPanel micronutrients={perServingMicronutrients} />}
        </div>
      )}

      {/* Food search overlay (food ingredients) */}
      {ingredientSearchOpen && (
        <FoodSearchOverlay
          mode="select"
          onSelect={(food) => {
            handleFoodSelected(food)
          }}
          onClose={() => setIngredientSearchOpen(false)}
        />
      )}

      {/* Recipe picker panel (recipe-as-ingredient) */}
      {showFoodSearch && (
        <div className="fixed inset-0 z-40 flex flex-col paper">
          <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: '2px solid var(--rule-c)' }}>
            <button
              onClick={() => setShowFoodSearch(false)}
              className="transition-colors p-1"
              style={{ background: 'transparent', border: 0, color: 'var(--ink-dim)', cursor: 'pointer' }}
              aria-label="Close search"
            >
              ←
            </button>
            <h2 className="serif" style={{ color: 'var(--ink)', letterSpacing: '-0.01em' }}>Add Recipe as Ingredient</h2>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-4">
            <p className="serif-italic text-xs mb-3" style={{ color: 'var(--ink-dim)' }}>
              Add an existing recipe as an ingredient. Circular references are prevented.
            </p>
            {cycleCheckInProgress && (
              <p className="serif-italic text-sm mb-2" style={{ color: 'var(--ink-dim)' }}>Checking for circular references…</p>
            )}
            <RecipePicker
              currentRecipeId={recipeId}
              recipes={allRecipes ?? []}
              onSelect={handleRecipeSelected}
              cycleError={cycleError}
            />
          </div>
        </div>
      )}

      {/* Quantity modal after food selection */}
      {pendingFood && (
        <QuantityModal
          food={pendingFood}
          onConfirm={handleQuantityConfirm}
          onCancel={() => setPendingFood(null)}
        />
      )}

      {/* Quantity modal after recipe selection */}
      {pendingRecipeAsFood && (
        <QuantityModal
          food={pendingRecipeAsFood}
          onConfirm={handleRecipeQuantityConfirm}
          onCancel={() => setPendingRecipe(null)}
        />
      )}

      {/* Edit quantity modal */}
      {editingIngredient && (
        <EditQuantityModal
          ingredient={editingIngredient}
          onConfirm={handleEditConfirm}
          onCancel={() => setEditingIngredient(null)}
        />
      )}

      {/* Cook deduction receipt */}
      {deductionResult && (
        <CookDeductionReceipt
          mealName={recipe?.name ?? 'Recipe'}
          result={deductionResult}
          onClose={() => setDeductionResult(null)}
          onSaveLeftover={() => setShowLeftoverModal(true)}
        />
      )}
      {showLeftoverModal && recipe && (
        <AddInventoryItemModal
          isOpen={showLeftoverModal}
          onClose={() => setShowLeftoverModal(false)}
          leftoverDefaults={{ recipeName: recipe.name, recipeId: recipe.id }}
        />
      )}
    </>
  )
}

/**
 * Resolve a sub-recipe's aggregate nutrition per 100g equivalent.
 * Fetches the sub-recipe's ingredients and sums macros, then normalises to per-100g.
 * Returns zeros on failure to allow graceful degradation.
 */
async function resolveRecipeNutrition(
  recipeId: string,
  quantityGrams: number,
): Promise<{ per100g: MacroSummary }> {
  try {
    const { data: ings } = await supabase
      .from('recipe_ingredients')
      .select('ingredient_type, ingredient_id, quantity_grams, weight_state')
      .eq('recipe_id', recipeId)

    if (!ings || ings.length === 0) {
      return { per100g: { calories: 0, protein: 0, fat: 0, carbs: 0 } }
    }

    // Resolve only food-type ingredients at depth=1 (shallow resolution for v1)
    const foodIds = ings
      .filter(i => i.ingredient_type === 'food')
      .map(i => i.ingredient_id)

    if (foodIds.length === 0) {
      return { per100g: { calories: 0, protein: 0, fat: 0, carbs: 0 } }
    }

    // Fetch food nutrition from custom_foods and usda/off cache
    // For v1, we try custom_foods; external food macros aren't stored server-side per-row,
    // so we return zero for non-custom foods (they'll show as Loading until browsed).
    const { data: customFoods } = await supabase
      .from('custom_foods')
      .select('id, calories_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g')
      .in('id', foodIds)

    const foodMacroMap: Record<string, MacroSummary> = {}
    for (const f of customFoods ?? []) {
      foodMacroMap[f.id] = {
        calories: f.calories_per_100g,
        protein: f.protein_per_100g,
        fat: f.fat_per_100g,
        carbs: f.carbs_per_100g,
      }
    }

    let totalCal = 0, totalProt = 0, totalFat = 0, totalCarbs = 0
    for (const ing of ings) {
      if (ing.ingredient_type !== 'food') continue
      const m = foodMacroMap[ing.ingredient_id]
      if (!m) continue
      const effectiveGrams = applyYieldFactor(ing.quantity_grams, ing.weight_state as 'raw' | 'cooked', DEFAULT_YIELD_FACTOR)
      const contrib = calcIngredientNutrition(m, effectiveGrams)
      totalCal += contrib.calories
      totalProt += contrib.protein
      totalFat += contrib.fat
      totalCarbs += contrib.carbs
    }

    // Normalise total recipe nutrition to per-100g so calcIngredientNutrition works correctly
    const totalGrams = ings.reduce((s, i) => s + i.quantity_grams, 0) || quantityGrams
    const per100g: MacroSummary = {
      calories: (totalCal / totalGrams) * 100,
      protein: (totalProt / totalGrams) * 100,
      fat: (totalFat / totalGrams) * 100,
      carbs: (totalCarbs / totalGrams) * 100,
    }

    return { per100g }
  } catch {
    return { per100g: { calories: 0, protein: 0, fat: 0, carbs: 0 } }
  }
}

