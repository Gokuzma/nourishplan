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

// A person served a fixed share of a full portion (a parent's): Alex at a half
const FRACTIONS: { value: number; label: string }[] = [
  { value: 1, label: 'a full portion' },
  { value: 3 / 4, label: '¾ of a full portion' },
  { value: 2 / 3, label: '⅔ of a full portion' },
  { value: 1 / 2, label: '½ of a full portion' },
  { value: 1 / 3, label: '⅓ of a full portion' },
  { value: 1 / 4, label: '¼ of a full portion' },
]

/** The choice a saved fraction is, as the select's value; '' for none. */
function fractionChoice(fraction: number | null | undefined): string {
  if (fraction == null || !(Number(fraction) > 0)) return ''
  const near = FRACTIONS.find(choice => Math.abs(choice.value - Number(fraction)) < 0.01)
  return near ? String(near.value) : String(Number(fraction))
}

/**
 * Portions and water, kept on people's targets: whose portions a person is
 * served (their own, worked out from their targets, or the same as another
 * member's), the share of a full portion each person in the family gets (a
 * child at a half), and how much water a person means to drink in a day.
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

  // One person's share of a full portion, on their own targets row. Someone who may not
  // change another person's targets saves nothing: said, not passed over
  async function saveFraction(targetId: string, personId: string, fraction: number | null) {
    setSaved(null)
    setError(null)
    const { data, error: saveError } = await supabase.from('nutrition_targets').update({ portion_fraction: fraction } as never).eq('id', targetId).select('id')
    if (saveError || !data || data.length === 0) {
      setError(saveError ? 'That could not be saved. Try again.' : 'Only a household admin can change someone else’s portion.')
      return
    }
    queryClient.invalidateQueries({ queryKey: queryKeys.nutritionTargets.list(householdId) })
    queryClient.invalidateQueries({ queryKey: queryKeys.nutritionTargets.detail(householdId, personId) })
    setSaved(`fraction:${targetId}`)
  }

  // Everyone with targets, in the household's order: each can be served a share of a full portion
  const family = [
    ...members.map(member => ({ id: member.user_id, name: member.user_id === userId ? 'Me' : member.profiles?.display_name ?? 'Another member' })),
    ...profiles.map(profile => ({ id: profile.id, name: profile.name })),
  ].flatMap(person => {
    const target = targets.find(each => each.user_id === person.id || each.member_profile_id === person.id)
    return target ? [{ ...person, target }] : []
  })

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
      {/* Whose portions to follow matters only until a share of a full portion is set */}
      {mine.portion_fraction == null && (
        <>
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
        </>
      )}

      <p className="eyebrow" style={{ marginBottom: 6 }}>Family portions</p>
      {family.map(person => {
        const choice = fractionChoice(person.target.portion_fraction)
        return (
          <label key={person.id} className="flex items-center gap-2 flex-wrap" style={{ fontSize: 13, marginBottom: 6 }} data-testid="family-portion">
            <span style={{ minWidth: 70 }}>{person.name}</span>
            <select
              value={choice}
              onChange={event => saveFraction(person.target.id, person.id, Number(event.target.value))}
              aria-label={`${person.name === 'Me' ? 'My' : `${person.name}'s`} share of a full portion`}
              style={fieldStyle}
            >
              {choice === '' && <option value="">not set</option>}
              {FRACTIONS.map(each => <option key={each.label} value={String(each.value)}>{each.label}</option>)}
              {choice !== '' && !FRACTIONS.some(each => String(each.value) === choice) && <option value={choice}>{Math.round(Number(choice) * 100)}% of a full portion</option>}
            </select>
            {saved === `fraction:${person.target.id}` && <span className="mono" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>Saved</span>}
          </label>
        )
      })}
      <p className="serif-italic mt-1 mb-3" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>
        A full portion is one serving: what a parent gets. Someone at ½ gets half of it at every meal, so a meal for two parents and a child is 2½ servings. Recipes are counted in these servings: one serving is one meal for someone on a full portion. It applies to meals not yet eaten.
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
