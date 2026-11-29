import type { InventoryFocus } from '../../../supabase/functions/_shared/planFocus'

interface InventoryFocusSliderProps {
  value: InventoryFocus
  onChange: (value: InventoryFocus) => void
  /** Names of the three positions, left to right. */
  labels: [string, string, string]
  disabled?: boolean
}

/**
 * Three-position slider between new recipes (left) and using what is already
 * in the house (right). Shared by Discover and the plan's Generate step.
 */
export function InventoryFocusSlider({ value, onChange, labels, disabled }: InventoryFocusSliderProps) {
  return (
    <div>
      <input
        type="range"
        min={0}
        max={2}
        step={1}
        value={value}
        disabled={disabled}
        onChange={e => onChange(Number(e.target.value) as InventoryFocus)}
        aria-label="New recipes or what we have"
        aria-valuetext={labels[value]}
        className="w-full accent-primary"
      />
      <div className="flex justify-between gap-2">
        {labels.map((label, position) => (
          <button
            key={label}
            type="button"
            disabled={disabled}
            onClick={() => onChange(position as InventoryFocus)}
            className={`text-xs ${position === 1 ? 'text-center' : position === 2 ? 'text-right' : 'text-left'} ${
              value === position ? 'font-semibold text-text' : 'text-text/50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
