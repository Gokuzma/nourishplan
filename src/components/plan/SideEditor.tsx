import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useHousehold, useMemberProfiles } from '../../hooks/useHousehold'
import { useNutritionTargets } from '../../hooks/useNutritionTargets'
import { useRecipes, useRecipeMacros } from '../../hooks/useRecipes'
import { sidePeople, useAddSlotSide, usePortionShares, useRemoveSlotSide, type SlotSide } from '../../hooks/useSlotSides'
import { useInventoryItems } from '../../hooks/useInventory'
import { useCustomFoods } from '../../hooks/useCustomFoods'
import { homeFoods } from '../../lib/savedFoods'
import type { RecipeSummary } from '../../types/database'
import { SideWho } from './SideWho'
import { SideName } from './SideAmount'
import { atTheMeal, useWeekSides } from './weekSides'
import { matchesSearch } from '../../utils/search'
import { isAlcoholicBeverage, leftOffAlcohol } from '../../utils/beverages'

interface SideEditorProps {
  planId: string
  dayIndex: number
  slotName: string
  /** The meal in this slot. */
  mealName: string
  /** What was already added to this meal. */
  sides: SlotSide[]
  /** Who eats the meal, to choose who has each addition. */
  eaters?: { id: string; name: string }[]
  /** Opens a course's recipe on the plan, where it can be changed for this week. */
  onViewCourse?: (side: SlotSide) => void
}

const MAX_RECIPES_SHOWN = 6
// Recipe types the planner does not plan as meals: what usually goes with one
const WITH_A_MEAL_TYPES = ['Side', 'Dessert', 'Beverage']
const inputClass = 'w-full px-2 py-1.5 text-sm rounded-lg border border-accent/30 bg-transparent text-text font-sans'

/**
 * What goes with a planned meal (a side dish, a salad with a ready meal, a
 * dessert, a drink), under the day's meals: the things already added, each with a way
 * to remove it, and a link that opens the form to add another. One serving
 * counts for everyone eating the meal.
 */
export function SideEditor({ planId, dayIndex, slotName, mealName, sides, eaters = [], onViewCourse }: SideEditorProps) {
  const removeSide = useRemoveSlotSide()
  const [open, setOpen] = useState(false)
  const queryClient = useQueryClient()
  const { data: sideMembership } = useHousehold()
  const { data: recipes } = useRecipes()
  const shares = usePortionShares()
  const week = useWeekSides()
  // A course cooked from a recipe: made for the people having it, a serving each
  const cookScale = (side: SlotSide): number | null => {
    const makes = recipes?.find(recipe => recipe.id === side.recipe_id)?.servings
    if (!makes || makes <= 0 || eaters.length === 0) return null
    const people = sidePeople(side, atTheMeal(week, side, eaters.map(eater => eater.id)), shares)
    return people > 0 ? Math.round((people / makes) * 100) / 100 : null
  }
  async function setDayBefore(sideId: string, next: boolean) {
    await supabase.from('slot_sides').update({ make_day_before: next, make_on_day: null }).eq('id', sideId)
    queryClient.invalidateQueries({ queryKey: ['slot-sides', sideMembership?.household_id] })
  }

  return (
    <div className="mt-3" data-testid="slot-sides">
      {sides.map(side => (
        <div key={side.id} className="flex items-center justify-between gap-2 text-xs text-text/70 font-sans py-1">
          <span>
            <span className="font-semibold text-text">With {slotName}:</span>{' '}
            {side.recipe_id && onViewCourse
              ? <button type="button" onClick={() => onViewCourse(side)} className="text-text underline text-left">{side.description}</button>
              : side.recipe_id
              ? <Link to={`/recipes/${side.recipe_id}`} className="text-text underline">{side.description}</Link>
              : <SideName side={side} eaterIds={eaters.map(eater => eater.id)} />}
            {side.recipe_id && cookScale(side) != null && (
              <>
                {' '}×{cookScale(side)}{' '}
                <Link to={`/cook/${side.recipe_id}?source=recipe&scale=${cookScale(side)}`} className="text-primary underline" aria-label={`Cook ${side.description}`}>Cook</Link>
              </>
            )}
            {' '}· {Math.round(side.calories)} kcal · P {Math.round(side.protein_g)}g a serving
            {/* A side cooked from a recipe can be made the day before its meal */}
            {side.recipe_id && (
              <label className="ml-2 inline-flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={!!side.make_day_before} onChange={event => setDayBefore(side.id, event.target.checked)} aria-label={`Make ${side.description} the day before`} />
                made the day before
              </label>
            )}
            <span className="ml-2"><SideWho side={side} eaters={eaters} /></span>
          </span>
          <button
            onClick={() => removeSide.mutate(side.id)}
            aria-label={`Remove ${side.description}`}
            className="text-text/40 hover:text-text text-base leading-none"
          >
            &times;
          </button>
        </div>
      ))}
      {!open ? (
        <div className="text-xs text-text/70 font-sans">
          <span className="font-semibold text-text">{slotName}:</span>{' '}
          <button
            onClick={() => setOpen(true)}
            aria-label={`Add something to go with ${mealName}`}
            className="text-primary underline text-left"
          >
            + add a course, side or drink
          </button>
        </div>
      ) : (
        <SideForm planId={planId} dayIndex={dayIndex} slotName={slotName} onDone={() => setOpen(false)} />
      )}
    </div>
  )
}

interface SideFormProps {
  planId: string
  dayIndex: number
  slotName: string
  onDone: () => void
}

/** Adds something to a planned meal: one of the household's recipes, a food it has or one of its own foods, or a typed description with its nutrition. */
export function SideForm({ planId, dayIndex, slotName, onDone }: SideFormProps) {
  const [mode, setMode] = useState<'recipe' | 'food' | 'typed'>('recipe')

  return (
    <div className="mt-1 flex flex-col gap-2 rounded-lg border border-accent/30 p-2 font-sans">
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => setMode('recipe')}
          aria-pressed={mode === 'recipe'}
          className={`text-xs ${mode === 'recipe' ? 'font-semibold text-text' : 'text-primary underline'}`}
        >
          Pick a recipe
        </button>
        <button
          type="button"
          onClick={() => setMode('food')}
          aria-pressed={mode === 'food'}
          className={`text-xs ${mode === 'food' ? 'font-semibold text-text' : 'text-primary underline'}`}
        >
          A food we have
        </button>
        <button
          type="button"
          onClick={() => setMode('typed')}
          aria-pressed={mode === 'typed'}
          className={`text-xs ${mode === 'typed' ? 'font-semibold text-text' : 'text-primary underline'}`}
        >
          Type one
        </button>
      </div>
      {mode === 'recipe'
        ? <RecipeFields planId={planId} dayIndex={dayIndex} slotName={slotName} onDone={onDone} />
        : mode === 'food'
          ? <FoodFields planId={planId} dayIndex={dayIndex} slotName={slotName} onDone={onDone} />
          : <TypedFields planId={planId} dayIndex={dayIndex} slotName={slotName} onDone={onDone} />}
    </div>
  )
}

/**
 * Picks a recipe by name. The recipes the planner does not plan as meals
 * (sides, desserts and beverages) are listed first, then all the others. The
 * pick is saved with one serving of the recipe's nutrition. A beverage with
 * alcohol starts left off for the children and for anyone pregnant.
 */
function RecipeFields({ planId, dayIndex, slotName, onDone }: SideFormProps) {
  const { data: recipes } = useRecipes()
  const recipeMacros = useRecipeMacros()
  const addSide = useAddSlotSide()
  const { data: membership } = useHousehold()
  const { data: memberProfiles } = useMemberProfiles()
  const { data: targets } = useNutritionTargets(membership?.household_id)
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)

  const term = search.trim().toLowerCase()
  const named = (recipes ?? []).filter(recipe => matchesSearch(recipe.name, term))
  const goesWithAMeal = (recipe: RecipeSummary) => (recipe.meal_types ?? []).some(type => WITH_A_MEAL_TYPES.includes(type))
  const matches = [...named.filter(goesWithAMeal), ...named.filter(recipe => !goesWithAMeal(recipe))]

  async function pick(recipe: RecipeSummary) {
    setError(null)
    try {
      // Nutrition not loaded yet is not zero nutrition: wait for it
      const macrosById = recipeMacros.data ?? (await recipeMacros.refetch()).data
      const perServing = macrosById?.get(recipe.id)
      if (!perServing) {
        setError('Could not read the nutrition of that recipe. Try again.')
        return
      }
      // A drink with alcohol is not shared out to a child or to anyone pregnant
      let notFor: string[] = []
      if ((recipe.meal_types ?? []).includes('Beverage')) {
        const { data: rows, error: readError } = await supabase.from('recipe_ingredients').select('ingredient_name').eq('recipe_id', recipe.id)
        if (readError) throw readError
        if (isAlcoholicBeverage(recipe, (rows ?? []).map(row => row.ingredient_name ?? ''))) {
          notFor = leftOffAlcohol(memberProfiles ?? [], targets ?? [], new Date())
        }
      }
      await addSide.mutateAsync({
        planId, dayIndex, slotName,
        description: recipe.name.slice(0, 200),
        calories: perServing.calories,
        protein_g: perServing.protein,
        carbs_g: perServing.carbs,
        fat_g: perServing.fat,
        recipeId: recipe.id,
        // A course goes by each person's share of a portion, as the meal does
        byShare: true,
        notFor,
      })
      onDone()
    } catch {
      setError('Could not save. Try again.')
    }
  }

  return (
    <>
      <input
        type="text"
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="Search your recipes"
        aria-label="Recipe to add to this meal"
        className={inputClass}
      />
      <div className="flex flex-col">
        {matches.slice(0, MAX_RECIPES_SHOWN).map(recipe => (
          <button
            key={recipe.id}
            type="button"
            onClick={() => pick(recipe)}
            disabled={addSide.isPending}
            className="text-sm text-text text-left py-1 hover:text-primary disabled:opacity-60"
          >
            {recipe.name}
          </button>
        ))}
        {matches.length === 0 && <p className="text-xs text-text/50">No recipe with that name.</p>}
        {matches.length > MAX_RECIPES_SHOWN && (
          <p className="text-[11px] text-text/50">{matches.length - MAX_RECIPES_SHOWN} more. Type to narrow them down.</p>
        )}
      </div>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <div>
        <button type="button" onClick={onDone} className="text-xs text-text/60">Cancel</button>
      </div>
      <p className="text-[11px] text-text/50">
        A course, side or drink from a recipe: a serving for everyone eating this meal (a child their share; a drink with alcohol is left off for children and anyone pregnant, and a tap on a name changes that). It is cooked from its own recipe, goes on the grocery list the next time the list is made, and Close the day takes its ingredients out of the stock.
      </p>
    </>
  )
}

/** A food to add, with one serving of it as its label gives it. */
interface FoodChoice {
  key: string
  name: string
  /** "freezer", "my food" */
  where: string
  serving: string
  calories: number
  protein: number
  carbs: number
  fat: number
}

/**
 * Picks a food the house has (the fries in the freezer) or one of its own
 * foods, by its label's serving: each person has that many servings of it.
 */
function FoodFields({ planId, dayIndex, slotName, onDone }: SideFormProps) {
  const { data: inventory = [] } = useInventoryItems()
  const { data: savedFoods = [] } = useCustomFoods()
  const customFoods = homeFoods(savedFoods)
  const addSide = useAddSlotSide()
  const [search, setSearch] = useState('')
  const [chosen, setChosen] = useState<FoodChoice | null>(null)
  const [servings, setServings] = useState('1')
  const [error, setError] = useState<string | null>(null)

  const inStock: FoodChoice[] = inventory
    .filter(item => item.removed_at === null && Number(item.quantity_remaining) > 0 && !item.is_leftover && item.serving_calories != null)
    .map(item => ({
      key: `stock:${item.id}`,
      name: item.food_name,
      where: item.storage_location,
      serving: [item.serving_description, item.serving_grams ? `${Math.round(Number(item.serving_grams))} g` : ''].filter(Boolean).join(', '),
      calories: Number(item.serving_calories ?? 0),
      protein: Number(item.serving_protein_g ?? 0),
      carbs: Number(item.serving_carbs_g ?? 0),
      fat: Number(item.serving_fat_g ?? 0),
    }))
  const stockNames = new Set(inStock.map(food => food.name.toLowerCase()))
  const ownFoods: FoodChoice[] = customFoods
    .filter(food => !stockNames.has(food.name.toLowerCase()))
    .map(food => {
      const grams = Number(food.serving_grams) > 0 ? Number(food.serving_grams) : 100
      const per = (value: number | null | undefined) => (Number(value ?? 0) * grams) / 100
      return {
        key: `own:${food.id}`,
        name: food.name,
        where: 'my food',
        serving: [food.serving_description, `${Math.round(grams)} ${food.is_liquid ? 'ml' : 'g'}`].filter(Boolean).join(', '),
        calories: per(food.calories_per_100g),
        protein: per(food.protein_per_100g),
        carbs: per(food.carbs_per_100g),
        fat: per(food.fat_per_100g),
      }
    })
  // Each typed word is found in the name, spaces, dashes and a slipped letter aside
  const matches = search.trim() === '' ? inStock : [...inStock, ...ownFoods].filter(food => matchesSearch(food.name, search))

  async function save() {
    const count = Number(servings)
    if (!chosen || !(count > 0)) {
      setError('Say how many servings each person has.')
      return
    }
    setError(null)
    try {
      await addSide.mutateAsync({
        planId, dayIndex, slotName,
        description: chosen.name.slice(0, 200),
        calories: Math.round(chosen.calories * count * 10) / 10,
        protein_g: Math.round(chosen.protein * count * 10) / 10,
        carbs_g: Math.round(chosen.carbs * count * 10) / 10,
        fat_g: Math.round(chosen.fat * count * 10) / 10,
        // From the house: Close the day takes it out of the inventory
        ...(chosen.key.startsWith('stock:') ? { inventoryItemId: chosen.key.slice('stock:'.length), servingsEach: count } : {}),
      })
      onDone()
    } catch {
      setError('Could not save. Try again.')
    }
  }

  return (
    <>
      {chosen ? (
        <div className="flex flex-col gap-1" data-testid="side-food-chosen">
          <p className="text-sm text-text">{chosen.name} <span className="text-text/50">({chosen.where})</span></p>
          <label className="text-xs text-text/70 flex items-center gap-2 flex-wrap">
            Each person has
            <input
              type="number"
              min={0.25}
              step={0.25}
              inputMode="decimal"
              value={servings}
              onChange={e => setServings(e.target.value)}
              aria-label="Servings each person has"
              className="w-16 px-1 py-1 text-xs rounded border border-accent/30 bg-transparent text-text"
            />
            serving{Number(servings) === 1 ? '' : 's'}{chosen.serving ? ` of ${chosen.serving}` : ''}
          </label>
          <p className="text-[11px] text-text/50">{Math.round(chosen.calories * (Number(servings) || 0))} kcal each</p>
          <button type="button" onClick={() => setChosen(null)} className="text-xs text-primary underline text-left">Pick another</button>
        </div>
      ) : (
        <>
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="e.g. fries, peas"
            aria-label="Food to add to this meal"
            className={inputClass}
          />
          <div className="flex flex-col">
            {matches.slice(0, MAX_RECIPES_SHOWN).map(food => (
              <button
                key={food.key}
                type="button"
                onClick={() => { setChosen(food); setServings('1') }}
                className="text-sm text-text text-left py-1 hover:text-primary"
              >
                {food.name} <span className="text-xs text-text/50">· {food.where}</span>
              </button>
            ))}
            {matches.length === 0 && <p className="text-xs text-text/50">Nothing with a label by that name. Try Type one.</p>}
            {matches.length > MAX_RECIPES_SHOWN && (
              <p className="text-[11px] text-text/50">{matches.length - MAX_RECIPES_SHOWN} more. Type to narrow them down.</p>
            )}
          </div>
        </>
      )}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <div className="flex gap-3">
        {chosen && (
          <button onClick={save} disabled={addSide.isPending} className="text-xs font-semibold text-white bg-primary rounded px-3 py-1.5 disabled:opacity-60">
            Save
          </button>
        )}
        <button type="button" onClick={onDone} className="text-xs text-text/60">Cancel</button>
      </div>
      <p className="text-[11px] text-text/50">
        Foods with a label, from the stock first, then your own foods. It is not taken off the stock by itself.
      </p>
    </>
  )
}

/** A typed description with its nutrition for one serving, estimated or entered by hand. */
function TypedFields({ planId, dayIndex, slotName, onDone }: SideFormProps) {
  const { data: membership } = useHousehold()
  const addSide = useAddSlotSide()
  const [description, setDescription] = useState('')
  const [numbers, setNumbers] = useState({ calories: '', protein_g: '', carbs_g: '', fat_g: '' })
  const [estimating, setEstimating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function estimate() {
    if (!membership || description.trim().length < 2) return
    setEstimating(true)
    setError(null)
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('estimate-meal-nutrition', {
        body: { householdId: membership.household_id, description: description.trim(), kind: 'side' },
      })
      if (invokeError) throw invokeError
      if (!data?.success) throw new Error(data?.error || 'The estimate failed')
      setNumbers({
        calories: String(data.calories), protein_g: String(data.protein_g), carbs_g: String(data.carbs_g), fat_g: String(data.fat_g),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The estimate failed. Enter the numbers yourself.')
    } finally {
      setEstimating(false)
    }
  }

  async function save() {
    const calories = Number(numbers.calories)
    if (description.trim().length < 2 || !(calories > 0)) {
      setError('Add a description and the calories (tap Estimate, or type them).')
      return
    }
    setError(null)
    try {
      await addSide.mutateAsync({
        planId, dayIndex, slotName,
        description: description.trim(),
        calories,
        protein_g: Number(numbers.protein_g) || 0,
        carbs_g: Number(numbers.carbs_g) || 0,
        fat_g: Number(numbers.fat_g) || 0,
      })
      onDone()
    } catch {
      setError('Could not save. Try again.')
    }
  }

  return (
    <>
      <input
        type="text"
        value={description}
        onChange={e => setDescription(e.target.value)}
        placeholder="e.g. Caesar salad, steamed rice"
        aria-label="What goes with this meal"
        maxLength={200}
        className={inputClass}
      />
      <div className="flex items-center gap-2 flex-wrap">
        <button onClick={estimate} disabled={estimating || description.trim().length < 2} className="text-xs font-semibold text-primary underline disabled:opacity-50">
          {estimating ? 'Estimating…' : 'Estimate nutrition'}
        </button>
        {(['calories', 'protein_g', 'carbs_g', 'fat_g'] as const).map(key => (
          <label key={key} className="text-[11px] text-text/60 flex items-center gap-1">
            {key === 'calories' ? 'kcal' : key === 'protein_g' ? 'P' : key === 'carbs_g' ? 'C' : 'F'}
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={numbers[key]}
              onChange={e => setNumbers(prev => ({ ...prev, [key]: e.target.value }))}
              aria-label={key === 'calories' ? 'Calories' : key === 'protein_g' ? 'Protein grams' : key === 'carbs_g' ? 'Carb grams' : 'Fat grams'}
              className="w-14 px-1 py-1 text-xs rounded border border-accent/30 bg-transparent text-text"
            />
          </label>
        ))}
      </div>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <div className="flex gap-3">
        <button onClick={save} disabled={addSide.isPending} className="text-xs font-semibold text-white bg-primary rounded px-3 py-1.5 disabled:opacity-60">
          Save
        </button>
        <button onClick={onDone} className="text-xs text-text/60">Cancel</button>
      </div>
      <p className="text-[11px] text-text/50">
        One serving counts for everyone eating this meal. It is not added to the grocery list: put what it needs on The List yourself.
      </p>
    </>
  )
}
