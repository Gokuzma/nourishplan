import { useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import { useInsertFoodLog } from '../../hooks/useFoodLogs'
import { useGetOrCreateMealForRecipe, useMeal } from '../../hooks/useMeals'
import { DEFAULT_SLOTS } from '../../utils/mealPlan'
import { prepareReceiptImage } from '../../utils/receiptImage'
import { LogMealModal } from './LogMealModal'

interface MealPhotoLogProps {
  logDate: string
  memberId: string
  memberType: 'user' | 'profile'
  planId?: string
  onClose: () => void
}

interface PhotoItem {
  name: string
  recipe_id: string | null
  servings: number | null
  portion: string
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
}

interface EstimateRow extends PhotoItem {
  key: number
  chosen: boolean
}

export const PHOTO_ESTIMATE_LABEL = 'Estimated from a photo'

function slotForNow(): string {
  const hour = new Date().getHours()
  if (hour < 11) return 'Breakfast'
  if (hour < 15) return 'Lunch'
  if (hour < 21) return 'Dinner'
  return 'Snacks'
}

const fieldStyle = { width: 52, background: 'transparent', border: '1px solid var(--rule-c)', padding: '3px 4px', fontSize: 13, color: 'var(--ink)' }

// A photo of a meal: the household's own recipes in it are logged with their
// own numbers; the rest is logged as an estimate the household checks first.
export function MealPhotoLog({ logDate, memberId, memberType, planId, onClose }: MealPhotoLogProps) {
  const { data: membership } = useHousehold()
  const insertLog = useInsertFoodLog()
  const getMeal = useGetOrCreateMealForRecipe()
  const [slotName, setSlotName] = useState(slotForNow)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [matches, setMatches] = useState<PhotoItem[]>([])
  const [estimates, setEstimates] = useState<EstimateRow[]>([])
  const [read, setRead] = useState(false)
  const [logged, setLogged] = useState<string[]>([])
  const [mealId, setMealId] = useState<string | null>(null)
  const [mealServings, setMealServings] = useState<number | undefined>(undefined)
  const { data: meal } = useMeal(mealId ?? '')

  async function readPhoto(file: File) {
    setReading(true)
    setError(null)
    try {
      const image = await prepareReceiptImage(file)
      const { data, error: invokeError } = await supabase.functions.invoke('read-meal-photo', {
        body: { images: [image], householdId: membership?.household_id },
      })
      if (invokeError || !data?.success) throw new Error(data?.error ?? 'Could not read that photo. Try again.')
      const items = data.items as PhotoItem[]
      setMatches(items.filter(item => item.recipe_id))
      setEstimates(items.filter(item => !item.recipe_id).map((item, key) => ({ ...item, key, chosen: true })))
      setRead(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that photo. Try again.')
    } finally {
      setReading(false)
    }
  }

  function changeEstimate(key: number, change: Partial<EstimateRow>) {
    setEstimates(rows => rows.map(row => (row.key === key ? { ...row, ...change } : row)))
  }

  async function logEstimates() {
    const chosen = estimates.filter(row => row.chosen && row.name.trim())
    setError(null)
    try {
      for (const row of chosen) {
        await insertLog.mutateAsync({
          member_user_id: memberType === 'user' ? memberId : null,
          member_profile_id: memberType === 'profile' ? memberId : null,
          log_date: logDate,
          slot_name: slotName,
          item_type: 'photo',
          item_name: row.name.trim(),
          item_brand: PHOTO_ESTIMATE_LABEL,
          servings_logged: 1,
          serving_unit: row.portion || 'portion in the photo',
          calories_per_serving: row.calories,
          protein_per_serving: row.protein_g,
          fat_per_serving: row.fat_g,
          carbs_per_serving: row.carbs_g,
        })
      }
      setLogged(names => [...names, ...chosen.map(row => row.name.trim())])
      setEstimates(rows => rows.filter(row => !row.chosen))
    } catch {
      setError('Could not log those. Try again.')
    }
  }

  if (mealId && meal) {
    return (
      <LogMealModal
        isOpen
        onClose={() => { setMealId(null); setMealServings(undefined) }}
        meal={meal}
        slotName={slotName}
        logDate={logDate}
        memberId={memberId}
        memberType={memberType}
        planId={planId}
        suggestedServings={mealServings}
      />
    )
  }

  const chosenCount = estimates.filter(row => row.chosen).length

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-md p-5 max-h-[85vh] overflow-y-auto" role="dialog" aria-label="Log a meal from a photo" data-testid="meal-photo-log">
        <div className="flex items-start justify-between mb-3">
          <h2 className="font-bold text-lg text-primary">Log from a photo</h2>
          <button onClick={onClose} className="text-text/40 hover:text-text transition-colors p-1" aria-label="Close">×</button>
        </div>
        <div className="flex gap-1.5 flex-wrap mb-3" role="group" aria-label="Which meal">
          {DEFAULT_SLOTS.map(slot => (
            <button
              key={slot}
              type="button"
              onClick={() => setSlotName(slot)}
              aria-pressed={slotName === slot}
              className={`rounded-full px-3 py-1 text-xs border transition-colors ${slotName === slot ? 'bg-primary text-white border-primary' : 'border-secondary text-text/70'}`}
            >
              {slot}
            </button>
          ))}
        </div>

        <label className="btn btn-sm" style={{ cursor: reading ? 'wait' : 'pointer' }}>
          {reading ? 'Reading the photo…' : read ? 'Another photo' : 'Take or pick a photo'}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            disabled={reading}
            data-testid="meal-photo-input"
            onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) readPhoto(file) }}
          />
        </label>
        <p className="text-xs text-text/50 mt-1">From above, with the whole plate in the photo.</p>

        {matches.length > 0 && (
          <div className="mt-4" data-testid="meal-photo-matches">
            <p className="text-xs text-text/50 mb-1">Your recipes: logged with the recipe's own numbers</p>
            <ul>
              {matches.map(item => (
                <li key={item.recipe_id} className="flex items-center gap-2 py-1.5 text-sm">
                  <span className="flex-1 min-w-0">
                    {item.name}
                    {item.servings != null && <span className="text-xs text-text/50"> · looks like {item.servings} serving{item.servings === 1 ? '' : 's'}</span>}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={getMeal.isPending}
                    onClick={() => getMeal.mutate(item.recipe_id!, { onSuccess: id => { setMealServings(item.servings ?? undefined); setMealId(id) } })}
                  >
                    Log
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {estimates.length > 0 && (
          <div className="mt-4" data-testid="meal-photo-estimates">
            <p className="text-xs text-text/50 mb-1">Not one of your recipes: an estimate from the photo. Check the numbers before logging.</p>
            <ul className="flex flex-col gap-3">
              {estimates.map(row => (
                <li key={row.key} className="text-sm" data-testid="meal-photo-estimate">
                  <div className="flex items-center gap-2">
                    <input type="checkbox" checked={row.chosen} onChange={e => changeEstimate(row.key, { chosen: e.target.checked })} aria-label={`Log ${row.name}`} />
                    <input
                      type="text"
                      value={row.name}
                      onChange={e => changeEstimate(row.key, { name: e.target.value.slice(0, 80) })}
                      aria-label="What it is"
                      className="flex-1 min-w-0"
                      style={{ ...fieldStyle, width: undefined }}
                    />
                  </div>
                  {row.portion && <p className="text-xs text-text/50 ml-6">{row.portion}</p>}
                  <div className="flex gap-2 flex-wrap ml-6 mt-1 text-xs text-text/70">
                    {([['calories', 'kcal'], ['protein_g', 'protein g'], ['carbs_g', 'carbs g'], ['fat_g', 'fat g']] as const).map(([field, label]) => (
                      <label key={field} className="flex items-center gap-1">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={row[field]}
                          onChange={e => changeEstimate(row.key, { [field]: Math.max(0, Number(e.target.value) || 0) })}
                          className="mono tnum"
                          style={fieldStyle}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="btn btn-primary btn-sm mt-3"
              disabled={chosenCount === 0 || insertLog.isPending}
              onClick={logEstimates}
              data-testid="meal-photo-log-estimates"
            >
              {insertLog.isPending ? 'Logging…' : `Log ${chosenCount} as ${chosenCount === 1 ? 'an estimate' : 'estimates'}`}
            </button>
          </div>
        )}

        {logged.length > 0 && (
          <p className="text-sm mt-3" style={{ color: 'var(--sage, #5a7)' }} data-testid="meal-photo-logged">
            Logged {logged.join(', ')}, marked "{PHOTO_ESTIMATE_LABEL}".
          </p>
        )}
        {read && matches.length === 0 && estimates.length === 0 && logged.length === 0 && (
          <p className="text-sm text-text/50 mt-3">Nothing left to log from that photo.</p>
        )}
        {error && <p className="text-sm text-red-500 mt-3">{error}</p>}
        {getMeal.isError && <p className="text-sm text-red-500 mt-2">Could not open that recipe. Try again.</p>}
      </div>
    </div>,
    document.body,
  )
}
