import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { queryKeys } from '../../lib/queryKeys'
import { useHouseholdMembers, useMemberProfiles } from '../../hooks/useHousehold'
import { useNutritionTargets } from '../../hooks/useNutritionTargets'

interface MyPortionsSectionProps {
  userId: string
  householdId: string
}

/**
 * Two things a person sets for themselves, kept on their own targets: whose
 * portions they are served (their own, worked out from their targets, or the
 * same as another member's), and how much water they mean to drink in a day.
 */
export function MyPortionsSection({ userId, householdId }: MyPortionsSectionProps) {
  const queryClient = useQueryClient()
  const { data: targets = [] } = useNutritionTargets(householdId)
  const { data: members = [] } = useHouseholdMembers()
  const { data: profiles = [] } = useMemberProfiles()
  const mine = targets.find(target => target.user_id === userId)
  const waterGoal = mine?.custom_goals?.Water_ml
  const [water, setWater] = useState(waterGoal != null ? String(waterGoal) : '')
  // Follows the saved goal when it loads or changes
  const [waterFrom, setWaterFrom] = useState(waterGoal)
  if (waterGoal !== waterFrom) {
    setWaterFrom(waterGoal)
    setWater(waterGoal != null ? String(waterGoal) : '')
  }
  const [saved, setSaved] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function save(updates: Record<string, unknown>, what: string) {
    setSaved(null)
    setError(null)
    const { error: saveError } = await supabase.from('nutrition_targets').update(updates as never).eq('household_id', householdId).eq('user_id', userId)
    if (saveError) {
      setError('That could not be saved. Try again.')
      return
    }
    queryClient.invalidateQueries({ queryKey: queryKeys.nutritionTargets.list(householdId) })
    queryClient.invalidateQueries({ queryKey: queryKeys.nutritionTargets.detail(householdId, userId) })
    setSaved(what)
  }

  function saveWater() {
    const amount = Number(water)
    const goals = { ...(mine?.custom_goals ?? {}) }
    if (water.trim() === '' || !(amount > 0)) delete goals.Water_ml
    else goals.Water_ml = Math.round(amount)
    if ((goals.Water_ml ?? null) === (waterGoal ?? null)) return
    save({ custom_goals: goals }, 'water')
  }

  if (!mine) {
    return (
      <p className="serif-italic" style={{ fontSize: 13, color: 'var(--ink-dim)', padding: '14px 0' }}>
        Set your targets first (Household, then your name) to choose your portions and a water goal.
      </p>
    )
  }

  const others = [
    ...members.filter(member => member.user_id !== userId).map(member => ({ id: member.user_id, name: member.profiles?.display_name ?? 'Another member' })),
    ...profiles.map(profile => ({ id: profile.id, name: profile.name })),
  ]
  const fieldStyle = { background: 'transparent', border: '1px solid var(--rule-c)', padding: '4px 6px', color: 'var(--ink)' }

  return (
    <div style={{ padding: '14px 0' }}>
      <label className="flex items-center gap-2 flex-wrap" style={{ fontSize: 13 }}>
        <span className="eyebrow">Serve me</span>
        <select
          value={mine.portion_same_as ?? ''}
          onChange={event => save({ portion_same_as: event.target.value === '' ? null : event.target.value }, 'portions')}
          aria-label="Whose portions I am served"
          style={fieldStyle}
        >
          <option value="">portions from my own targets</option>
          {others.map(other => <option key={other.id} value={other.id}>the same portions as {other.name}</option>)}
        </select>
        {saved === 'portions' && <span className="mono" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>Saved</span>}
      </label>
      <p className="serif-italic mt-1 mb-3" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>
        The same portions as someone else is simpler to cook and plate. Your own targets still measure how well the plan feeds you.
      </p>

      <label className="flex items-center gap-2 flex-wrap" style={{ fontSize: 13 }}>
        <span className="eyebrow">Water goal</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          step={50}
          value={water}
          onChange={event => setWater(event.target.value)}
          onBlur={saveWater}
          onKeyDown={event => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur() }}
          placeholder="none"
          aria-label="Water goal in millilitres a day"
          className="mono tnum"
          style={{ ...fieldStyle, width: 90 }}
        />
        <span>ml a day</span>
        {saved === 'water' && <span className="mono" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>Saved</span>}
      </label>
      <p className="serif-italic mt-1" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>Shown beside the water you log on the Today page. Leave it empty for no goal.</p>
      {error && <p role="alert" className="serif-italic mt-2" style={{ fontSize: 12, color: 'var(--tomato)' }}>{error}</p>}
    </div>
  )
}
