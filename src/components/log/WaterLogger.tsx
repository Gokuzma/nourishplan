import { useEffect, useState } from 'react'
import { useDeleteFoodLog, useInsertFoodLog, useUpdateFoodLog } from '../../hooks/useFoodLogs'
import type { FoodLog } from '../../types/database'

interface WaterLoggerProps {
  /** The day's water entry for this person, when there is one. */
  log: FoodLog | undefined
  /** Their daily goal in millilitres, when they have set one. */
  goalMl: number | null
  date: string
  memberId: string
  memberType: 'user' | 'profile'
}

const GLASSES = [250, 500]

/**
 * Water for the day, kept as one entry that the buttons add to. There to use
 * or to leave alone: nothing on the page counts a day without it as missing.
 */
export function WaterLogger({ log, goalMl, date, memberId, memberType }: WaterLoggerProps) {
  const insertLog = useInsertFoodLog()
  const updateLog = useUpdateFoodLog()
  const deleteLog = useDeleteFoodLog()
  const total = log ? Math.round(log.servings_logged) : 0
  const busy = insertLog.isPending || updateLog.isPending || deleteLog.isPending
  // The goal reached: the numbers go green
  const reached = goalMl != null && goalMl > 0 && total >= goalMl
  const numberColour = reached ? 'var(--color-primary)' : 'var(--ink)'

  // The total can be typed over; it follows the buttons when they change it
  const [text, setText] = useState(String(total))
  useEffect(() => { setText(String(total)) }, [total])
  function commit() {
    const typed = Math.round(Number(text))
    if (text.trim() === '' || !Number.isFinite(typed) || typed < 0) {
      setText(String(total))
      return
    }
    if (typed !== total) change(typed - total)
  }

  function change(by: number) {
    const next = total + by
    if (!log) {
      if (next <= 0) return
      insertLog.mutate({
        ...(memberType === 'user' ? { member_user_id: memberId } : { member_profile_id: memberId }),
        log_date: date,
        item_type: 'water',
        item_name: 'Water',
        servings_logged: next,
        calories_per_serving: 0,
        protein_per_serving: 0,
        fat_per_serving: 0,
        carbs_per_serving: 0,
        serving_unit: 'ml',
        serving_grams: 1,
        serving_is_liquid: true,
      })
    } else if (next <= 0) {
      deleteLog.mutate(log.id)
    } else {
      updateLog.mutate({ id: log.id, servings_logged: next })
    }
  }

  return (
    <div className="flex items-center gap-2 flex-wrap" data-testid="water-logger" style={{ padding: '10px 0 2px' }}>
      <span className="mono" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-dim)', width: 44 }}>Water</span>
      <span className="mono tnum flex items-center gap-1" data-reached={reached || undefined} style={{ fontSize: 12, color: numberColour, fontWeight: reached ? 600 : undefined }}>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          step={50}
          value={text}
          onChange={event => setText(event.target.value)}
          onBlur={commit}
          onKeyDown={event => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur() }}
          disabled={busy}
          aria-label="Water drunk today in millilitres"
          className="mono tnum"
          style={{ width: 64, background: 'transparent', border: '1px solid var(--rule-soft)', padding: '2px 4px', fontSize: 12, color: numberColour, fontWeight: reached ? 600 : undefined, textAlign: 'right' }}
        />
        {goalMl ? ` / ${Math.round(goalMl).toLocaleString()}` : ''} ml{reached ? ' ✓' : ''}
      </span>
      <span className="flex gap-1" style={{ marginLeft: 'auto' }}>
        {GLASSES.map(glass => (
          <button key={glass} type="button" className="btn btn-sm" disabled={busy} onClick={() => change(glass)} aria-label={`Add ${glass} ml of water`}>
            +{glass}
          </button>
        ))}
        {total > 0 && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => change(-250)} aria-label="Take 250 ml of water back off">
            −250
          </button>
        )}
      </span>
    </div>
  )
}
