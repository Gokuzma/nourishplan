import type { InventoryFocus } from '../../../supabase/functions/_shared/planFocus'

interface InventoryFocusSliderProps {
  value: InventoryFocus
  onChange: (value: InventoryFocus) => void
  /** Names of the positions, left to right. */
  labels: string[]
  disabled?: boolean
}

/**
 * Slider between new recipes (left) and using what is already in the house
 * (right). Shared by Discover (three positions) and the plan's Generate step
 * (four: the last plans only from what is in the house).
 */
export function InventoryFocusSlider({ value, onChange, labels, disabled }: InventoryFocusSliderProps) {
  return (
    <div>
      <input
        type="range"
        min={0}
        max={labels.length - 1}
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
            className={`text-xs ${position === 0 ? 'text-left' : position === labels.length - 1 ? 'text-right' : 'text-center'} ${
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
