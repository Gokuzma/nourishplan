import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import { useRecipes, useRecipeMacros } from '../../hooks/useRecipes'
import { useAddSlotSide, useRemoveSlotSide, type SlotSide } from '../../hooks/useSlotSides'
import type { Recipe } from '../../types/database'
import { SideWho } from './SideWho'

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
}

const MAX_RECIPES_SHOWN = 6
// Recipe types the planner does not plan as meals: what usually goes with one
const WITH_A_MEAL_TYPES = ['Side', 'Dessert']
const inputClass = 'w-full px-2 py-1.5 text-sm rounded-lg border border-accent/30 bg-transparent text-text font-sans'

/**
 * What goes with a planned meal (a side dish, a salad with a ready meal, a
 * dessert), under the day's meals: the things already added, each with a way
 * to remove it, and a link that opens the form to add another. One serving
 * counts for everyone eating the meal.
 */
export function SideEditor({ planId, dayIndex, slotName, mealName, sides, eaters = [] }: SideEditorProps) {
  const removeSide = useRemoveSlotSide()
  const [open, setOpen] = useState(false)
  const queryClient = useQueryClient()
  const { data: sideMembership } = useHousehold()
  async function setDayBefore(sideId: string, next: boolean) {
    await supabase.from('slot_sides').update({ make_day_before: next }).eq('id', sideId)
    queryClient.invalidateQueries({ queryKey: ['slot-sides', sideMembership?.household_id] })
  }

  return (
    <div className="mt-3" data-testid="slot-sides">
      {sides.map(side => (
        <div key={side.id} className="flex items-center justify-between gap-2 text-xs text-text/70 font-sans py-1">
          <span>
            <span className="font-semibold text-text">With {slotName}:</span>{' '}
            {side.recipe_id
              ? <Link to={`/recipes/${side.recipe_id}`} className="text-text underline">{side.description}</Link>
              : side.description}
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
            + add to this meal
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

/** Adds something to a planned meal: one of the household's recipes, or a typed description with its nutrition. */
export function SideForm({ planId, dayIndex, slotName, onDone }: SideFormProps) {
  const [mode, setMode] = useState<'recipe' | 'typed'>('recipe')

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
          onClick={() => setMode('typed')}
          aria-pressed={mode === 'typed'}
          className={`text-xs ${mode === 'typed' ? 'font-semibold text-text' : 'text-primary underline'}`}
        >
          Type one
        </button>
      </div>
      {mode === 'recipe'
        ? <RecipeFields planId={planId} dayIndex={dayIndex} slotName={slotName} onDone={onDone} />
        : <TypedFields planId={planId} dayIndex={dayIndex} slotName={slotName} onDone={onDone} />}
    </div>
  )
}

/**
 * Picks a recipe by name. The recipes the planner does not plan as meals
 * (sides and desserts) are listed first, then all the others. The pick is
 * saved with one serving of the recipe's nutrition.
 */
function RecipeFields({ planId, dayIndex, slotName, onDone }: SideFormProps) {
  const { data: recipes } = useRecipes()
  const recipeMacros = useRecipeMacros()
  const addSide = useAddSlotSide()
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)

  const term = search.trim().toLowerCase()
  const named = (recipes ?? []).filter(recipe => recipe.name.toLowerCase().includes(term))
  const goesWithAMeal = (recipe: Recipe) => (recipe.meal_types ?? []).some(type => WITH_A_MEAL_TYPES.includes(type))
  const matches = [...named.filter(goesWithAMeal), ...named.filter(recipe => !goesWithAMeal(recipe))]

  async function pick(recipe: Recipe) {
    setError(null)
    try {
      // Nutrition not loaded yet is not zero nutrition: wait for it
      const macrosById = recipeMacros.data ?? (await recipeMacros.refetch()).data
      const perServing = macrosById?.get(recipe.id)
      if (!perServing) {
        setError('Could not read the nutrition of that recipe. Try again.')
        return
      }
      await addSide.mutateAsync({
        planId, dayIndex, slotName,
        description: recipe.name.slice(0, 200),
        calories: perServing.calories,
        protein_g: perServing.protein,
        carbs_g: perServing.carbs,
        fat_g: perServing.fat,
        recipeId: recipe.id,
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
        One serving counts for everyone eating this meal. It is added to the grocery list the next time the list is made.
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
