import { useState, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import type { Household } from '../../types/database'
import { HouseholdAppliances } from './HouseholdAppliances'

const fieldStyle: React.CSSProperties = {
  background: 'transparent',
  border: '1px solid var(--rule-c)',
  padding: '8px 10px',
  fontSize: 14,
  color: 'var(--ink)',
}

interface HouseholdDetailsProps {
  householdId: string
  household: Household | null | undefined
  isAdmin: boolean
  /** The number of people in the household: the extra Batch servings until a number is saved. */
  householdSize: number
}

const CUTOFF_MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'] as const
const DEFAULT_CUTOFF_HOURS: Record<string, number> = { Breakfast: 10, Lunch: 14, Dinner: 20, Snacks: 20 }
// 5 in the morning to midnight; midnight means the meal is never too late that day
const CUTOFF_HOUR_CHOICES = Array.from({ length: 20 }, (_, i) => i + 5)

function hourLabel(hour: number): string {
  if (hour >= 24) return 'midnight'
  if (hour === 12) return '12 pm'
  return hour < 12 ? `${hour} am` : `${hour - 12} pm`
}

export function HouseholdDetails({ householdId, household, isAdmin, householdSize }: HouseholdDetailsProps) {
  const queryClient = useQueryClient()

  const [householdName, setHouseholdName] = useState('')
  const [householdSaving, setHouseholdSaving] = useState(false)
  const [householdSaved, setHouseholdSaved] = useState(false)
  const [householdError, setHouseholdError] = useState<string | null>(null)

  const [weeklyBudget, setWeeklyBudget] = useState<string>('')
  const [budgetSaving, setBudgetSaving] = useState(false)
  const [budgetSaved, setBudgetSaved] = useState(false)
  const [budgetError, setBudgetError] = useState<string | null>(null)

  const [freezerPortions, setFreezerPortions] = useState<string>('')
  const [freezerSaving, setFreezerSaving] = useState(false)
  const [freezerSaved, setFreezerSaved] = useState(false)
  const [freezerError, setFreezerError] = useState<string | null>(null)

  // The hour after which Generate leaves each of today's meals alone
  const [cutoffs, setCutoffs] = useState<Record<string, number>>(DEFAULT_CUTOFF_HOURS)
  const [cutoffsSaving, setCutoffsSaving] = useState(false)
  const [cutoffsSaved, setCutoffsSaved] = useState(false)
  const [cutoffsError, setCutoffsError] = useState<string | null>(null)
  const savedCutoffs = household?.meal_cutoff_hours
  useEffect(() => {
    setCutoffs({ ...DEFAULT_CUTOFF_HOURS, ...(savedCutoffs ?? {}) })
  }, [savedCutoffs])
  // Nothing saved yet: the planner uses the number of people in the household
  const shownFreezerPortions = household?.batch_freezer_portions ?? Math.min(20, householdSize)

  useEffect(() => {
    if (household?.name) {
      setHouseholdName(household.name)
    }
  }, [household?.name])

  useEffect(() => {
    const budget = household?.weekly_budget
    if (budget != null) {
      setWeeklyBudget(String(budget))
    }
  }, [household?.weekly_budget])

  useEffect(() => {
    setFreezerPortions(String(shownFreezerPortions))
  }, [shownFreezerPortions])

  async function handleSaveHouseholdName() {
    setHouseholdSaving(true)
    setHouseholdError(null)
    setHouseholdSaved(false)
    try {
      const { error } = await supabase
        .from('households')
        .update({ name: householdName.trim() })
        .eq('id', householdId)
      if (error) throw error
      await queryClient.invalidateQueries({ queryKey: ['household'] })
      setHouseholdSaved(true)
      setTimeout(() => setHouseholdSaved(false), 2000)
    } catch (err) {
      setHouseholdError(err instanceof Error ? err.message : 'Failed to save household name.')
    } finally {
      setHouseholdSaving(false)
    }
  }

  async function handleSaveWeeklyBudget() {
    setBudgetSaving(true)
    setBudgetError(null)
    setBudgetSaved(false)
    try {
      const parsed = weeklyBudget.trim() === '' ? null : parseFloat(weeklyBudget)
      const { error } = await supabase
        .from('households')
        .update({ weekly_budget: parsed })
        .eq('id', householdId)
      if (error) throw error
      await queryClient.invalidateQueries({ queryKey: ['household'] })
      setBudgetSaved(true)
      setTimeout(() => setBudgetSaved(false), 2000)
    } catch (err) {
      setBudgetError(err instanceof Error ? err.message : 'Failed to save budget.')
    } finally {
      setBudgetSaving(false)
    }
  }

  async function handleSaveCutoffs() {
    setCutoffsSaving(true)
    setCutoffsError(null)
    setCutoffsSaved(false)
    try {
      const { error } = await supabase
        .from('households')
        .update({ meal_cutoff_hours: cutoffs })
        .eq('id', householdId)
      if (error) throw error
      await queryClient.invalidateQueries({ queryKey: ['household'] })
      setCutoffsSaved(true)
      setTimeout(() => setCutoffsSaved(false), 2000)
    } catch (err) {
      setCutoffsError(err instanceof Error ? err.message : 'Failed to save.')
    } finally {
      setCutoffsSaving(false)
    }
  }

  async function handleSaveFreezerPortions() {
    const parsed = Number(freezerPortions)
    if (freezerPortions.trim() === '' || !Number.isInteger(parsed) || parsed < 0 || parsed > 20) {
      setFreezerError('Enter a whole number from 0 to 20.')
      return
    }
    setFreezerSaving(true)
    setFreezerError(null)
    setFreezerSaved(false)
    try {
      const { error } = await supabase
        .from('households')
        .update({ batch_freezer_portions: parsed })
        .eq('id', householdId)
      if (error) throw error
      await queryClient.invalidateQueries({ queryKey: ['household'] })
      setFreezerSaved(true)
      setTimeout(() => setFreezerSaved(false), 2000)
    } catch (err) {
      setFreezerError(err instanceof Error ? err.message : 'Failed to save.')
    } finally {
      setFreezerSaving(false)
    }
  }

  return (
    <div>
      <div style={{ padding: '14px 0', borderBottom: '1px dashed var(--rule-soft)' }}>
        <label className="eyebrow block mb-1">Household Name</label>
        {isAdmin ? (
          <>
            <div className="flex gap-2">
              <input
                type="text"
                value={householdName}
                onChange={(e) => setHouseholdName(e.target.value)}
                className="flex-1"
                style={fieldStyle}
              />
              <button
                onClick={handleSaveHouseholdName}
                disabled={householdSaving}
                className="btn btn-primary btn-sm"
              >
                {householdSaving ? 'Saving...' : householdSaved ? 'Saved!' : 'Save'}
              </button>
            </div>
            {householdError && <p className="serif-italic mt-1" style={{ fontSize: 12, color: 'var(--tomato)' }}>{householdError}</p>}
          </>
        ) : (
          <p className="serif" style={{ fontSize: 15 }}>{household?.name}</p>
        )}
      </div>

      <div style={{ padding: '14px 0', borderBottom: '1px dashed var(--rule-soft)' }}>
        <label className="eyebrow block mb-1">Weekly Budget</label>
        {isAdmin ? (
          <>
            <div className="flex gap-2 items-center">
              <span className="mono" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>$</span>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={weeklyBudget}
                onChange={(e) => setWeeklyBudget(e.target.value)}
                className="flex-1 mono tnum"
                style={fieldStyle}
              />
              <button
                onClick={handleSaveWeeklyBudget}
                disabled={budgetSaving}
                className="btn btn-primary btn-sm"
              >
                {budgetSaving ? 'Saving...' : budgetSaved ? 'Saved!' : 'Save'}
              </button>
            </div>
            {budgetError && <p className="serif-italic mt-1" style={{ fontSize: 12, color: 'var(--tomato)' }}>{budgetError}</p>}
          </>
        ) : (
          <p className="serif" style={{ fontSize: 15 }}>
            {household?.weekly_budget != null ? `$${household.weekly_budget.toFixed(0)}` : 'Not set'}
          </p>
        )}
      </div>

      <div style={{ padding: '14px 0', borderBottom: '1px dashed var(--rule-soft)' }}>
        <label className="eyebrow block mb-1" htmlFor="batch-freezer-portions">Extra servings on Batch meals</label>
        {isAdmin ? (
          <>
            <div className="flex gap-2 items-center">
              <input
                id="batch-freezer-portions"
                type="number"
                min="0"
                max="20"
                step="1"
                inputMode="numeric"
                value={freezerPortions}
                onChange={(e) => setFreezerPortions(e.target.value)}
                className="flex-1 mono tnum"
                style={fieldStyle}
              />
              <button
                onClick={handleSaveFreezerPortions}
                disabled={freezerSaving}
                className="btn btn-primary btn-sm"
              >
                {freezerSaving ? 'Saving...' : freezerSaved ? 'Saved!' : 'Save'}
              </button>
            </div>
            {freezerError && <p className="serif-italic mt-1" style={{ fontSize: 12, color: 'var(--tomato)' }}>{freezerError}</p>}
          </>
        ) : (
          <p className="serif" style={{ fontSize: 15 }}>{shownFreezerPortions}</p>
        )}
        <p className="serif-italic mt-1" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>
          Cooked on top of what the meal needs, for the freezer. Starts at the number of people in your household. 0 turns it off.
        </p>
      </div>

      <div style={{ padding: '14px 0', borderBottom: '1px dashed var(--rule-soft)' }}>
        <span className="eyebrow block mb-1">Today's meals: too late to plan after</span>
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
          {CUTOFF_MEALS.map(meal => (
            <label key={meal} className="block">
              <span style={{ fontSize: 12, color: 'var(--ink-dim)' }}>{meal}</span>
              {isAdmin ? (
                <select
                  value={cutoffs[meal]}
                  onChange={(e) => setCutoffs(current => ({ ...current, [meal]: Number(e.target.value) }))}
                  aria-label={`${meal}: too late to plan after`}
                  className="w-full mono tnum"
                  style={fieldStyle}
                >
                  {CUTOFF_HOUR_CHOICES.map(hour => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}
                </select>
              ) : (
                <p className="serif" style={{ fontSize: 15 }}>{hourLabel(cutoffs[meal])}</p>
              )}
            </label>
          ))}
        </div>
        {isAdmin && (
          <button onClick={handleSaveCutoffs} disabled={cutoffsSaving} className="btn btn-primary btn-sm mt-2">
            {cutoffsSaving ? 'Saving...' : cutoffsSaved ? 'Saved!' : 'Save'}
          </button>
        )}
        {cutoffsError && <p className="serif-italic mt-1" style={{ fontSize: 12, color: 'var(--tomato)' }}>{cutoffsError}</p>}
        <p className="serif-italic mt-1" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>
          When you Generate during the day, a meal of today's is left as it is once its time has passed. Earlier days are always left alone.
        </p>
      </div>

      <HouseholdAppliances householdId={householdId} isAdmin={isAdmin} />
    </div>
  )
}
