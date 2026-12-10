import { useState } from 'react'
import type { PortionUnit } from '../../utils/portionUnits'

export type { PortionUnit }

interface PortionStepperProps {
  value: number
  onChange: (v: number) => void
  min?: number
  step?: number
  units?: PortionUnit[]
  selectedUnit?: PortionUnit
  onUnitChange?: (unit: PortionUnit) => void
}

const PRESETS = [0.5, 1.0, 1.5, 2.0]

/**
 * How much of a food: a number that can be typed, and the unit it is counted
 * in beside it. The − and + buttons step it; the presets are for servings.
 */
export function PortionStepper({
  value,
  onChange,
  min = 0.01,
  step,
  units,
  selectedUnit,
  onUnitChange,
}: PortionStepperProps) {
  const hasUnits = units !== undefined && units.length > 0
  // Typed text is kept as typed ("0." on the way to "0.5") and follows the value when it changes elsewhere
  const [text, setText] = useState(String(value))
  const [textFor, setTextFor] = useState(value)
  if (value !== textFor) {
    setTextFor(value)
    setText(current => (parseFloat(current) === value ? current : String(value)))
  }

  // Grams and millilitres step by 10; servings, spoons and cups by a quarter
  const resolvedStep = step ?? (hasUnits && selectedUnit && selectedUnit.grams === 1 ? 10 : 0.25)

  function decrement() {
    onChange(Math.max(min, parseFloat((value - resolvedStep).toFixed(4))))
  }

  function increment() {
    onChange(parseFloat((value + resolvedStep).toFixed(4)))
  }

  function handleManualInput(e: React.ChangeEvent<HTMLInputElement>) {
    setText(e.target.value)
    const raw = parseFloat(e.target.value)
    if (!isNaN(raw) && raw >= min) onChange(raw)
  }

  function handleUnitChange(e: React.ChangeEvent<HTMLSelectElement>) {
    if (!units || !onUnitChange) return
    const selected = units.find(u => u.description === e.target.value)
    if (selected) onUnitChange(selected)
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={decrement}
          disabled={value <= min}
          className="w-9 h-9 shrink-0 rounded-[--radius-btn] border border-secondary bg-surface text-text/70 hover:bg-secondary/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-lg font-semibold"
          aria-label="Decrease serving"
        >
          -
        </button>
        <input
          type="number"
          inputMode="decimal"
          value={text}
          onChange={handleManualInput}
          onBlur={() => setText(String(value))}
          min={min}
          step="any"
          className="w-20 shrink-0 rounded-[--radius-btn] border border-accent/30 bg-surface px-2 py-1.5 text-base font-semibold text-text text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/40"
          aria-label="Manual serving input"
        />
        <button
          type="button"
          onClick={increment}
          className="w-9 h-9 shrink-0 rounded-[--radius-btn] border border-secondary bg-surface text-text/70 hover:bg-secondary/30 transition-colors text-lg font-semibold"
          aria-label="Increase serving"
        >
          +
        </button>
        {hasUnits && units ? (
          <select
            value={selectedUnit?.description ?? units[0].description}
            onChange={handleUnitChange}
            className="flex-1 min-w-0 rounded-[--radius-btn] border border-accent/30 bg-surface px-2 py-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-primary/40"
            aria-label="Select unit"
          >
            {units.map(unit => (
              <option key={unit.description} value={unit.description}>
                {unit.label ?? unit.description}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-sm text-text/60">serving{value === 1 ? '' : 's'}</span>
        )}
      </div>

      {/* Presets suit servings, spoons and cups, not grams */}
      {resolvedStep < 1 && (
        <div className="flex gap-2">
          {PRESETS.map(preset => (
            <button
              key={preset}
              type="button"
              onClick={() => onChange(preset)}
              className={`flex-1 rounded-[--radius-btn] py-1.5 text-sm font-medium transition-colors border ${
                value === preset
                  ? 'bg-primary text-white border-primary'
                  : 'border-secondary bg-surface text-text/60 hover:bg-secondary/30 hover:text-text'
              }`}
            >
              {preset % 1 === 0 ? preset.toFixed(0) : preset}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
