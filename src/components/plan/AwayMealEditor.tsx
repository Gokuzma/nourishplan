import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import { useAddAwayMeal, useRemoveAwayMeal, type AwayMeal } from '../../hooks/useAwayMeals'

interface AwayMealEditorProps {
  planId: string
  dayIndex: number
  memberId: string
  memberType: 'user' | 'profile'
  /** "You" or the person's name. */
  memberLabel: string
  /** This person's away meals on this day. */
  meals: AwayMeal[]
  /** The meals this person's schedule marks them away for on this day. */
  slotNames: string[]
}

const inputClass = 'w-full px-2 py-1.5 text-sm rounded-lg border border-accent/30 bg-transparent text-text font-sans'

/**
 * "Eating out": what one person plans to eat away from home on this day. It is
 * information for their nutrition, like a food log made ahead of time; it is
 * not cooked and nothing is bought for it.
 */
export function AwayMealEditor({ planId, dayIndex, memberId, memberType, memberLabel, meals, slotNames }: AwayMealEditorProps) {
  const { data: membership } = useHousehold()
  const addMeal = useAddAwayMeal()
  const removeMeal = useRemoveAwayMeal()
  const [open, setOpen] = useState(false)
  const [slotName, setSlotName] = useState<string>(slotNames[0] ?? 'Dinner')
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
        body: { householdId: membership.household_id, description: description.trim() },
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
      await addMeal.mutateAsync({
        planId, dayIndex, slotName, memberId, memberType,
        description: description.trim(),
        calories,
        protein_g: Number(numbers.protein_g) || 0,
        carbs_g: Number(numbers.carbs_g) || 0,
        fat_g: Number(numbers.fat_g) || 0,
      })
      setDescription('')
      setNumbers({ calories: '', protein_g: '', carbs_g: '', fat_g: '' })
      setOpen(false)
    } catch {
      setError('Could not save. Try again.')
    }
  }

  return (
    <div className="mt-3" data-testid="away-meals">
      {meals.map(meal => (
        <div key={meal.id} className="flex items-center justify-between gap-2 text-xs text-text/70 font-sans py-1">
          <span>
            <span className="font-semibold text-text">{memberLabel} out, {meal.slot_name.toLowerCase()}:</span>{' '}
            {meal.description} · {Math.round(meal.calories)} kcal · P {Math.round(meal.protein_g)}g
          </span>
          <button
            onClick={() => removeMeal.mutate(meal.id)}
            aria-label={`Remove ${meal.description}`}
            className="text-text/40 hover:text-text text-base leading-none"
          >
            &times;
          </button>
        </div>
      ))}
      {slotNames.length === 0 ? null : !open ? (
        <button onClick={() => { setSlotName(slotNames[0]); setOpen(true) }} className="text-xs text-primary underline font-sans">
          Away for {slotNames.map(name => name.toLowerCase()).join(' and ')}? Add what {memberLabel === 'You' ? 'you' : memberLabel} will have
        </button>
      ) : (
        <div className="mt-1 flex flex-col gap-2 rounded-lg border border-accent/30 p-2">
          <div className="flex gap-2">
            <select value={slotName} onChange={e => setSlotName(e.target.value)} aria-label="Which meal" className={inputClass} style={{ width: 'auto' }}>
              {slotNames.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
            <input
              type="text"
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="e.g. pad thai with chicken"
              aria-label="What you will eat"
              maxLength={200}
              className={inputClass}
            />
          </div>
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
            <button onClick={save} disabled={addMeal.isPending} className="text-xs font-semibold text-white bg-primary rounded px-3 py-1.5 disabled:opacity-60">
              Save
            </button>
            <button onClick={() => { setOpen(false); setError(null) }} className="text-xs text-text/60">Cancel</button>
          </div>
          <p className="text-[11px] text-text/50">Counts towards {memberLabel === 'You' ? 'your' : `${memberLabel}'s`} day. Not cooked, not on the grocery list.</p>
        </div>
      )}
    </div>
  )
}
