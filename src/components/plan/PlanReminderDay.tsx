import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import type { MealPlan } from '../../types/database'
import { DEFAULT_REMINDER_DAY } from '../../utils/planReminder'

interface PlanReminderDayProps {
  plan: MealPlan
}

// When Today starts reminding the household to make the next week's plan:
// chosen with this plan, for a busy last day
export function PlanReminderDay({ plan }: PlanReminderDayProps) {
  const queryClient = useQueryClient()
  // The day just picked shows at once; the saved one comes back with the plan
  const [picked, setPicked] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)
  const chosen = picked ?? plan.reminder_day ?? DEFAULT_REMINDER_DAY

  async function choose(day: number) {
    setPicked(day)
    setFailed(false)
    const { error } = await supabase.from('meal_plans').update({ reminder_day: day } as never).eq('id', plan.id)
    if (error) {
      setPicked(null)
      setFailed(true)
      return
    }
    queryClient.invalidateQueries({ queryKey: ['meal-plan'] })
  }

  return (
    <label className="flex items-center gap-2 flex-wrap mb-4 no-print" style={{ fontSize: 13, color: 'var(--ink-dim)' }} data-testid="plan-reminder-day">
      Remind us to make next week's plan from
      <select
        value={chosen}
        onChange={e => choose(Number(e.target.value))}
        className="rounded-[--radius-btn] border border-secondary bg-background px-2 py-1 text-sm text-text"
      >
        {Array.from({ length: 7 }, (_, day) => {
          const date = new Date(plan.week_start + 'T00:00:00Z')
          date.setUTCDate(date.getUTCDate() + day)
          const label = date.toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })
          return <option key={day} value={day}>{label}{day === DEFAULT_REMINDER_DAY ? ' (the day before it ends)' : day === 6 ? ' (its last day)' : ''}</option>
        })}
      </select>
      {failed && <span className="text-xs text-red-600">Could not save that day. Try again.</span>}
    </label>
  )
}
