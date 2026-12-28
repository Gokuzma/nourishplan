import type { SlotWithMeal } from '../../hooks/useMealPlan'
import { DEFAULT_SLOTS, type DefaultSlotName } from '../../utils/mealPlan'

interface WeekListProps {
  weekStart: string
  /** The meals listed: no Snacks when the household does not plan them. */
  slotNames?: readonly DefaultSlotName[]
  todayDateStr: string
  slots: SlotWithMeal[]
  /** Opens that day as on the day view. */
  onOpenDay: (dayIndex: number) => void
}

const SHORT: Record<string, string> = { Breakfast: 'B', Lunch: 'L', Dinner: 'D', Snacks: 'S' }

// The whole week at a glance on a phone: each day's meals by name, a day
// opened with a tap
export function WeekList({ weekStart, slotNames = DEFAULT_SLOTS, todayDateStr, slots, onOpenDay }: WeekListProps) {
  return (
    <ul data-testid="plan-week-list" style={{ borderTop: '2px solid var(--rule-c)' }}>
      {Array.from({ length: 7 }, (_, dayIndex) => {
        const date = new Date(weekStart + 'T00:00:00Z')
        date.setUTCDate(date.getUTCDate() + dayIndex)
        const dateStr = date.toISOString().slice(0, 10)
        const label = date.toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
        const daySlots = slots.filter(slot => slot.day_index === dayIndex)
        return (
          <li key={dayIndex} style={{ borderBottom: '1px solid var(--rule-soft)' }}>
            <button
              type="button"
              onClick={() => onOpenDay(dayIndex)}
              className="w-full text-left"
              style={{ background: dateStr === todayDateStr ? 'var(--paper-2)' : 'transparent', border: 0, padding: '10px 4px', cursor: 'pointer' }}
              aria-label={`Open ${label}`}
            >
              <div className="flex items-baseline justify-between">
                <span className="mono" style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: dateStr === todayDateStr ? 'var(--tomato)' : 'var(--ink-soft)' }}>
                  {label}{dateStr === todayDateStr ? ' · today' : ''}
                </span>
                <span style={{ fontSize: 12, color: 'var(--ink-soft)' }}>›</span>
              </div>
              {slotNames.map(slotName => {
                const slot = daySlots.find(s => s.slot_name === slotName)
                const name = slot?.meals?.name ?? null
                const leftovers = slot?.leftover_of_day != null || !!slot?.cooked_on
                return (
                  <div key={slotName} className="flex gap-2" style={{ fontSize: 13, padding: '1px 0' }}>
                    <span className="mono" style={{ width: 14, color: 'var(--ink-soft)', fontSize: 11 }} aria-label={slotName}>{SHORT[slotName]}</span>
                    <span className="flex-1 min-w-0 truncate" style={{ color: name ? 'var(--ink)' : 'var(--ink-soft)' }}>
                      {name ? `${name}${leftovers ? ' (leftovers)' : ''}` : '—'}
                    </span>
                  </div>
                )
              })}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
