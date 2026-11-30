import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import { useAddSlotSide, useRemoveSlotSide, type SlotSide } from '../../hooks/useSlotSides'

interface SideEditorProps {
  planId: string
  dayIndex: number
  slotName: string
  /** The ready meal in this slot, for the prompt ("Add a side to Chicken Parmesan?"). */
  mealName: string
  /** Sides already added to this meal. */
  sides: SlotSide[]
}

const inputClass = 'w-full px-2 py-1.5 text-sm rounded-lg border border-accent/30 bg-transparent text-text font-sans'

/**
 * "Add a side?" under a ready meal. A ready meal is planned as the whole meal;
 * this records what goes with it (a salad, rice) so the day's nutrition is
 * right for everyone eating it. Nothing is cooked from a recipe or bought for it.
 */
export function SideEditor({ planId, dayIndex, slotName, mealName, sides }: SideEditorProps) {
  const { data: membership } = useHousehold()
  const addSide = useAddSlotSide()
  const removeSide = useRemoveSlotSide()
  const [open, setOpen] = useState(false)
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
      setDescription('')
      setNumbers({ calories: '', protein_g: '', carbs_g: '', fat_g: '' })
      setOpen(false)
    } catch {
      setError('Could not save. Try again.')
    }
  }

  return (
    <div className="mt-3" data-testid="slot-sides">
      {sides.map(side => (
        <div key={side.id} className="flex items-center justify-between gap-2 text-xs text-text/70 font-sans py-1">
          <span>
            <span className="font-semibold text-text">{slotName} side:</span>{' '}
            {side.description} · {Math.round(side.calories)} kcal · P {Math.round(side.protein_g)}g a serving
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
        <button onClick={() => setOpen(true)} className="text-xs text-primary underline font-sans text-left">
          {slotName} is a ready meal ({mealName}). Add a side?
        </button>
      ) : (
        <div className="mt-1 flex flex-col gap-2 rounded-lg border border-accent/30 p-2">
          <input
            type="text"
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="e.g. Caesar salad, steamed rice"
            aria-label="The side"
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
                  aria-label={key === 'calories' ? 'Side calories' : key === 'protein_g' ? 'Side protein grams' : key === 'carbs_g' ? 'Side carb grams' : 'Side fat grams'}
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
            <button onClick={() => { setOpen(false); setError(null) }} className="text-xs text-text/60">Cancel</button>
          </div>
          <p className="text-[11px] text-text/50">
            One serving counts for everyone eating this meal. It is not added to the grocery list: put what it needs on The List yourself.
          </p>
        </div>
      )}
    </div>
  )
}
