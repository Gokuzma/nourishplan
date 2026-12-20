import { usePlanSnacks, useSetPlanSnacks } from '../../hooks/usePlanSnacks'

/**
 * Snacks on the plan or not, for the whole household (households.plan_snacks),
 * in Settings → Planning. Off hides the Snacks row, Generate Plan leaves
 * snacks out, and the snacks planned from today on (unlocked) come off the
 * plan; days gone by stay.
 */
export function PlanSnacksSwitch() {
  const { planSnacks } = usePlanSnacks()
  const setPlanSnacks = useSetPlanSnacks()

  function handleToggle() {
    const on = !planSnacks
    if (!on && !window.confirm('Leave snacks off the plan? Snacks planned from today on come off the plan; locked ones and past days stay.')) return
    setPlanSnacks.mutate(on)
  }

  return (
    <div style={{ padding: '14px 0' }}>
      <label className="eyebrow block mb-1" htmlFor="plan-snacks-switch">Snacks on the Plan</label>
      <p className="serif-italic mb-2" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>
        Plan a snack each day. Off: the Plan and Today show no Snacks, Generate Plan leaves them out, and snacks planned from today on come off the plan.
      </p>
      <button
        id="plan-snacks-switch"
        type="button"
        role="switch"
        aria-checked={planSnacks}
        data-testid="plan-snacks-switch"
        onClick={handleToggle}
        disabled={setPlanSnacks.isPending}
        className={`btn btn-sm ${planSnacks ? 'btn-primary' : ''}`}
      >
        {setPlanSnacks.isPending ? 'Saving...' : planSnacks ? 'On' : 'Off'}
      </button>
      {setPlanSnacks.isError && (
        <p role="alert" className="text-xs mt-1" style={{ color: 'var(--tomato)' }}>
          Could not change snacks: {setPlanSnacks.error instanceof Error ? setPlanSnacks.error.message : 'try again'}
        </p>
      )}
    </div>
  )
}
