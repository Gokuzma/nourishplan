import { useEffect, useState } from 'react'

interface FreezerPortionsProps {
  /** The meal the control belongs to, where several meals share one place ("Dinner"). */
  slotName?: string
  /** Extra servings this meal makes for the freezer. */
  portions: number
  onChange: (portions: number) => void
}

const MAX_FREEZER_PORTIONS = 20
const stepClass = 'w-6 h-6 rounded border border-accent/30 text-text leading-none disabled:opacity-40'

/**
 * "For the freezer: N servings" on a cooked meal, with − and +. The servings
 * are cooked on top of what the meal needs, and the grocery list buys for
 * them. A quiet link while the meal makes none.
 */
export function FreezerPortions({ slotName, portions, onChange }: FreezerPortionsProps) {
  // The number shown follows the taps at once, so quick taps count from it
  // and not from the saved number, which arrives a moment later.
  const [shown, setShown] = useState(portions)
  useEffect(() => {
    setShown(portions)
  }, [portions])

  function change(next: number) {
    setShown(next)
    onChange(next)
  }

  if (shown <= 0) {
    return (
      <button
        type="button"
        onClick={() => change(1)}
        className="text-xs text-primary underline font-sans text-left"
        data-testid="freezer-portions-add"
      >
        {slotName ? `${slotName}: make extra for the freezer` : 'Make extra for the freezer'}
      </button>
    )
  }
  return (
    <div className="flex items-center gap-1.5 flex-wrap text-xs text-text/70 font-sans" data-testid="freezer-portions">
      <span>{slotName ? `${slotName}, for the freezer:` : 'For the freezer:'}</span>
      <button type="button" onClick={() => change(shown - 1)} aria-label="One serving fewer for the freezer" className={stepClass}>
        &minus;
      </button>
      <span className="font-semibold text-text tnum">{shown} serving{shown === 1 ? '' : 's'}</span>
      <button
        type="button"
        onClick={() => change(shown + 1)}
        disabled={shown >= MAX_FREEZER_PORTIONS}
        aria-label="One more serving for the freezer"
        className={stepClass}
      >
        +
      </button>
    </div>
  )
}
