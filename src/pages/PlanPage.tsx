import { useState, useMemo } from 'react'
import { useHousehold, useHouseholdMembers, useMemberProfiles } from '../hooks/useHousehold'
import { useAuth } from '../hooks/useAuth'
import { useMealPlan, useCreateMealPlan, useMealPlanSlots, usePlanWeekStart } from '../hooks/useMealPlan'
import { useRepeatLastWeek, useLoadTemplate } from '../hooks/useMealPlanTemplates'
import { useNutritionTarget } from '../hooks/useNutritionTargets'
import { supabase } from '../lib/supabase'
import { useQueryClient } from '@tanstack/react-query'
import { PlanGrid } from '../components/plan/PlanGrid'
import { MemberSelector } from '../components/plan/MemberSelector'
import { NewWeekPrompt } from '../components/plan/NewWeekPrompt'
import { StockCheckFirst } from '../components/plan/StockCheckFirst'
import { TemplateManager } from '../components/plan/TemplateManager'
import { ResetWeekMenu } from '../components/plan/ResetWeekMenu'
import { BudgetStrip } from '../components/plan/BudgetStrip'
import { IssuesPanel } from '../components/plan/IssuesPanel'
import { usePlanViolations } from '../hooks/usePlanViolations'
import { useMonotonyWarnings } from '../hooks/useMonotonyWarnings'
import { useMissingIngredients } from '../hooks/useMissingIngredients'
import { Nameplate, StoryHead, Folio } from '../components/editorial'
import { PlanReminderDay } from '../components/plan/PlanReminderDay'
import { PlanSnacksSwitch } from '../components/plan/PlanSnacksSwitch'
import { usePlanSnacks } from '../hooks/usePlanSnacks'

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function formatWeekRange(weekStart: string): string {
  const start = new Date(weekStart + 'T00:00:00Z')
  const end = new Date(weekStart + 'T00:00:00Z')
  end.setUTCDate(start.getUTCDate() + 6)
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  return `${fmt(start)} – ${fmt(end)}`
}

function formatLong(weekStart: string): string {
  const start = new Date(weekStart + 'T00:00:00Z')
  const end = new Date(weekStart + 'T00:00:00Z')
  end.setUTCDate(start.getUTCDate() + 6)
  const fmt = (d: Date, withMonth = false) =>
    d.toLocaleDateString('en-US', withMonth
      ? { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }
      : { weekday: 'short', day: 'numeric', timeZone: 'UTC' })
  return `${fmt(start)} — ${fmt(end, true)}`.toUpperCase()
}

/**
 * /plan — weekly meal plan rendered in the Sunday Supper Gazette editorial style.
 * Mobile: nameplate.sm + day-pill scrubber inside PlanGrid.
 * Desktop: full nameplate + 7×4 ruled grid inside PlanGrid.
 */
const CHOSEN_WEEK_KEY = 'plan-chosen-week'

export function PlanPage() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const household = membership?.households

  // The week of the plan that covers today (it may have been started on any
  // day), until the user moves to another week.
  const currentWeekStart = usePlanWeekStart()
  // The week last worked on is kept, so coming back opens it again; a week
  // already past is not, and this week is the plain default
  const [chosenWeekStart, setChosenWeekStartState] = useState<string | null>(() => {
    try {
      return localStorage.getItem(CHOSEN_WEEK_KEY)
    } catch {
      return null
    }
  })
  // Moved to on this visit: any week, past ones too
  const [movedThisVisit, setMovedThisVisit] = useState(false)
  function setChosenWeekStart(week: string | null) {
    setChosenWeekStartState(week)
    setMovedThisVisit(true)
    try {
      if (week) localStorage.setItem(CHOSEN_WEEK_KEY, week)
      else localStorage.removeItem(CHOSEN_WEEK_KEY)
    } catch {
      // Storage refused (private browsing): the week is kept for this visit only
    }
  }
  const weekStart = chosenWeekStart && (movedThisVisit || chosenWeekStart > currentWeekStart) ? chosenWeekStart : currentWeekStart

  const [selectedMemberId, setSelectedMemberId] = useState(session?.user.id ?? '')
  const [selectedMemberType, setSelectedMemberType] = useState<'user' | 'profile'>('user')

  const householdId = membership?.household_id

  const { data: plan, isPending: planPending } = useMealPlan(weekStart)

  const priorWeekStart = useMemo(() => {
    const [y, m, d] = weekStart.split('-').map(Number)
    const date = new Date(Date.UTC(y, m - 1, d))
    date.setUTCDate(date.getUTCDate() - 7)
    return date.toISOString().slice(0, 10)
  }, [weekStart])

  const { data: priorWeekPlan } = useMealPlan(priorWeekStart)
  const { data: slots = [] } = useMealPlanSlots(plan?.id)
  const { data: householdMembers = [] } = useHouseholdMembers()
  const { data: memberProfiles = [] } = useMemberProfiles()

  const members = useMemo(() => {
    const result: { id: string; name: string }[] = []
    for (const hm of householdMembers) {
      result.push({ id: hm.user_id, name: hm.profiles?.display_name ?? hm.user_id.slice(0, 8) })
    }
    for (const p of memberProfiles) {
      result.push({ id: p.id, name: p.name })
    }
    return result
  }, [householdMembers, memberProfiles])

  const { violations, hasAllergyViolation } = usePlanViolations(householdId, slots, members)
  const monotonyWarnings = useMonotonyWarnings(slots, weekStart)

  const missingIngredients = useMissingIngredients(weekStart, slots)

  // The warning count on each meal: restriction conflicts, plus anything it
  // needs that was taken off the grocery list and is not in the house.
  const slotViolationsByDay = useMemo(() => {
    const byDay = new Map<number, Map<string, { count: number; hasAllergy: boolean }>>()
    const bump = (dayIndex: number, mealType: string, isAllergy: boolean) => {
      let dayMap = byDay.get(dayIndex)
      if (!dayMap) {
        dayMap = new Map()
        byDay.set(dayIndex, dayMap)
      }
      const existing = dayMap.get(mealType) ?? { count: 0, hasAllergy: false }
      existing.count++
      if (isAllergy) existing.hasAllergy = true
      dayMap.set(mealType, existing)
    }
    for (const v of violations) bump(v.dayIndex, v.mealType, v.strength === 'allergy')
    for (const m of missingIngredients.missing) {
      for (const need of m.neededFor) bump(need.dayIndex, need.slotName, false)
    }
    return byDay
  }, [violations, missingIngredients.missing])

  const createPlan = useCreateMealPlan()
  const repeatLastWeek = useRepeatLastWeek()
  const loadTemplate = useLoadTemplate()
  const { data: memberTarget } = useNutritionTarget(householdId, selectedMemberId, selectedMemberType)

  function handlePrevWeek() {
    setChosenWeekStart(addDays(weekStart, -7))
  }

  function handleNextWeek() {
    setChosenWeekStart(addDays(weekStart, 7))
  }

  function handleMemberSelect(id: string, type: 'user' | 'profile') {
    setSelectedMemberId(id)
    setSelectedMemberType(type)
  }

  async function handleEditBudget(newBudget: number | null) {
    if (!householdId) return
    await supabase.from('households').update({ weekly_budget: newBudget }).eq('id', householdId)
    queryClient.invalidateQueries({ queryKey: ['household'] })
  }

  async function handleNewWeekChoice(choice: 'fresh' | 'repeat' | 'template', templateId?: string, planStart?: string) {
    const targetWeekStart = planStart ?? weekStart
    if (planStart && planStart !== weekStart) {
      setChosenWeekStart(planStart)
    }
    const newPlan = await createPlan.mutateAsync(targetWeekStart)

    if (choice === 'repeat') {
      const previousWeekStart = addDays(targetWeekStart, -7)
      await repeatLastWeek.mutateAsync({ currentPlanId: newPlan.id, previousWeekStart })
    } else if (choice === 'template' && templateId) {
      await loadTemplate.mutateAsync({ templateId, planId: newPlan.id })
    }
  }

  // A past day's snack is not counted while snacks are off: it is not shown
  const { planSnacks, slotNames } = usePlanSnacks()
  const filledCount = slots.filter(s => s.meal_id != null && (planSnacks || s.slot_name !== 'Snacks')).length
  const lockedCount = slots.filter(s => s.is_locked).length

  return (
    <div className="paper px-4 md:px-8 pt-4 md:pt-6 pb-24 md:pb-8 font-sans">
      {/* Nameplate — full on desktop, compact on mobile */}
      <div className="hidden md:block">
        <Nameplate
          left={formatLong(weekStart)}
          title={<>The <span className="amp">Week</span></>}
          right={`${filledCount} of ${slotNames.length * 7} slots · ${lockedCount} locked`}
        />
      </div>
      {/* Story head */}
      <StoryHead
        kicker="PLAN"
        headline="The Week"
        byline={household?.name ?? null}
        size="sm"
      />

      {/* Toolbar — week segment + member selector */}
      <div className="flex items-center justify-between gap-3 flex-wrap mt-4 mb-4 no-print">
        <div className="seg">
          <button type="button" onClick={handlePrevWeek} aria-label="Previous week">← Prev</button>
          <button type="button" className="active" aria-current="page" title={formatLong(weekStart)}>
            {formatWeekRange(weekStart)}
          </button>
          <button type="button" onClick={handleNextWeek} aria-label="Next week">Next →</button>
        </div>
        <PlanSnacksSwitch />
        {session?.user.id && (
          <MemberSelector
            selectedMemberId={selectedMemberId}
            onSelect={handleMemberSelect}
          />
        )}
      </div>

      {/* Shown once the plan can keep its reminder day (migration 118) */}
      {plan && 'reminder_day' in plan && <PlanReminderDay plan={plan} />}

      {weekStart !== currentWeekStart && (
        <div
          role="status"
          data-testid="other-week-notice"
          className="flex items-center justify-between gap-3 flex-wrap mb-4"
          style={{ border: '1.5px solid var(--tomato)', padding: '8px 12px', background: 'var(--paper-2)' }}
        >
          <span style={{ fontSize: 14 }}>
            You are on the plan for <strong>{formatWeekRange(weekStart)}</strong>, not this week's ({formatWeekRange(currentWeekStart)}).
          </span>
          <button type="button" className="btn btn-sm" onClick={() => setChosenWeekStart(null)}>Back to this week</button>
        </div>
      )}

      {/* Plan content */}
      {planPending ? (
        <div className="flex flex-col gap-3 mt-6">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-48 bg-paper-2 animate-pulse" style={{ border: '1px solid var(--rule-soft)' }} />
          ))}
        </div>
      ) : !plan ? (
        <div className="mt-6">
          <StockCheckFirst weekStart={weekStart}>
            <NewWeekPrompt weekStart={weekStart} onChoice={handleNewWeekChoice} hasPriorWeek={!!priorWeekPlan} />
          </StockCheckFirst>
        </div>
      ) : (
        <>
          {/* Budget strip — ticket stub */}
          <div className="mb-6">
            <BudgetStrip
              weeklyBudget={household?.weekly_budget ?? null}
              weekStart={weekStart}
              householdId={householdId}
              onEditBudget={handleEditBudget}
            />
          </div>

          {/* Template manager — Save/Load — and week reset */}
          <div className="no-print mb-4 flex items-start justify-between gap-2 flex-wrap">
            <TemplateManager planId={plan.id} />
            <ResetWeekMenu
              planId={plan.id}
              weekStart={weekStart}
              lockedCount={lockedCount}
              canDelete={plan.created_by === session?.user.id || membership?.role === 'admin'}
            />
          </div>

          {/* The grid */}
          <PlanGrid
            planId={plan.id}
            weekStart={weekStart}
            weekStartDay={household?.week_start_day ?? 0}
            memberTarget={memberTarget ?? null}
            householdId={householdId}
            currentUserId={session?.user.id}
            selectedMemberId={selectedMemberId}
            selectedMemberType={selectedMemberType}
            weeklyBudget={household?.weekly_budget ?? null}
            onEditBudget={handleEditBudget}
            slotViolationsByDay={slotViolationsByDay}
          />

          <div className="mt-4 no-print">
            <IssuesPanel
              violations={violations}
              monotonyWarnings={monotonyWarnings}
              hasAllergyViolation={hasAllergyViolation}
              hasMeals={filledCount > 0}
              planId={plan?.id}
              weekStart={weekStart}
              missing={missingIngredients.missing}
              onHaveIt={missingIngredients.haveIt}
              onPutBack={missingIngredients.putBack}
              onDismissMissing={missingIngredients.dismiss}
              onLeaveOut={missingIngredients.leaveOut}
              onUseInstead={missingIngredients.useInstead}
              stockNames={missingIngredients.stockNames}
              missingBusy={missingIngredients.isSaving}
            />
          </div>

          <div className="print-only mt-4">
            <p className="text-xs font-semibold">Meal plan for week of {formatWeekRange(weekStart)}</p>
          </div>

          {/* Folio — page footer */}
          <div className="hidden md:block">
            <Folio
              num="04"
              title="The Plan"
              tagline={household?.name ? `A week, composed — for ${household.name}.` : 'A week, composed.'}
              pageOf="PAGE 4 OF 10"
            />
          </div>
        </>
      )}
    </div>
  )
}
