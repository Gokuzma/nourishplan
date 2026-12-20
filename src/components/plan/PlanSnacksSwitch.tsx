import { usePlanSnacks, useSetPlanSnacks } from '../../hooks/usePlanSnacks'

/**
 * Snacks on the plan or not, for the whole household (households.plan_snacks).
 * Off hides the Snacks row, Generate Plan leaves snacks out, and the snacks
 * planned from today on (unlocked) come off the plan; days gone by stay.
 */
export function PlanSnacksSwitch() {
  const { planSnacks } = usePlanSnacks()
  const setPlanSnacks = useSetPlanSnacks()

  function handleChange(on: boolean) {
    if (!on && !window.confirm('Leave snacks off the plan? Snacks planned from today on come off the plan; locked ones and past days stay.')) return
    setPlanSnacks.mutate(on)
  }

  return (
    <div className="flex flex-col">
      <label className="flex items-center gap-2 text-sm cursor-pointer select-none" title="Plan snacks for the household">
        <input
          type="checkbox"
          role="switch"
          data-testid="plan-snacks-switch"
          checked={planSnacks}
          disabled={setPlanSnacks.isPending}
          onChange={event => handleChange(event.target.checked)}
        />
        Snacks
      </label>
      {setPlanSnacks.isError && (
        <span role="alert" className="text-xs" style={{ color: 'var(--tomato)' }}>
          Could not change snacks: {setPlanSnacks.error instanceof Error ? setPlanSnacks.error.message : 'try again'}
        </span>
      )}
    </div>
  )
}
