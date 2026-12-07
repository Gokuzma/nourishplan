import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useDoneMarks } from '../../hooks/useDoneMarks'

/** The mark a week's stock check leaves, done or skipped. */
export const stockCheckKey = (weekStart: string) => `stock-check:${weekStart}`

/**
 * Before a week is planned, the stock is checked: the plan and the grocery list
 * are built from it. Once it is done (or skipped) for that week, what it wraps
 * shows instead.
 */
export function StockCheckFirst({ weekStart, children }: { weekStart: string; children: ReactNode }) {
  const navigate = useNavigate()
  const { keys, markDone, loaded } = useDoneMarks('stock-check:')
  const done = keys.some(key => key === stockCheckKey(weekStart) || key === `${stockCheckKey(weekStart)}:skipped`)
  if (!loaded) return null
  if (done) return <>{children}</>

  return (
    <div data-testid="stock-check-first" className="rounded-[--radius-card] border border-accent/30 bg-surface p-5">
      <h3 className="text-base font-bold text-primary mb-1">First, check the stock</h3>
      <p className="text-sm text-text/60 mb-4">
        The plan uses what is in the house, and the grocery list leaves it off. Go through the fridge,
        the freezer, the pantry and the household supplies, then plan the week.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => navigate(`/inventory/check?where=fridge&for=${weekStart}`)}
        >
          Start the stock check
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => { void markDone(`${stockCheckKey(weekStart)}:skipped`) }}
        >
          Skip it this week
        </button>
      </div>
    </div>
  )
}
