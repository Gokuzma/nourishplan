import { useState } from 'react'

export interface TakeOutRow {
  key: string
  name: string
  /** What the amount is counted in: "g", "ml", or nothing for a plain count. */
  unit: string
  /** The amount this cook used, as worked out from the recipe. */
  amount: number
  /** False when the house holds nothing by this name: listed, but nothing to take. */
  inStock: boolean
}

interface CookTakeOutProps {
  mealName: string
  rows: TakeOutRow[]
  busy: boolean
  failed: boolean
  /** The rows to take out, with the amounts as corrected. */
  onConfirm: (chosen: { key: string; amount: number }[]) => void
  onSkip: () => void
}

/**
 * The question at the end of a cook: take what it used out of the inventory?
 * Each ingredient is listed with the amount the recipe gives, to tick off or
 * correct, as "Close the day" does. Leaving it for now takes nothing out; the
 * day's closing will offer it again.
 */
export function CookTakeOut({ mealName, rows, busy, failed, onConfirm, onSkip }: CookTakeOutProps) {
  const [choices, setChoices] = useState<Record<string, { ticked: boolean; amount: string }>>({})
  const choiceFor = (row: TakeOutRow) => choices[row.key] ?? { ticked: row.inStock, amount: String(row.amount) }
  const chosen = rows
    .map(row => ({ row, choice: choiceFor(row) }))
    .filter(({ row, choice }) => row.inStock && choice.ticked && Number(choice.amount) > 0)

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-label="Take the ingredients out of the inventory">
      <div className="absolute inset-0 bg-black/40" />
      <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-lg max-h-[88vh] flex flex-col">
        <div className="p-4 border-b border-accent/20">
          <h3 className="font-semibold text-text font-sans">Cooked: {mealName}</h3>
          <p className="text-sm text-text/70 font-sans mt-1">Take what it used out of the inventory? Untick what you did not use and correct any amount.</p>
        </div>
        <ul className="overflow-y-auto flex-1 px-4 py-2" data-testid="cook-take-out">
          {rows.map(row => {
            const choice = choiceFor(row)
            const set = (next: Partial<{ ticked: boolean; amount: string }>) => setChoices(current => ({ ...current, [row.key]: { ...choice, ...next } }))
            return (
              <li key={row.key} className="flex items-center gap-3 py-2 border-b border-dashed border-secondary/50 last:border-0">
                <input
                  type="checkbox"
                  checked={row.inStock && choice.ticked}
                  disabled={!row.inStock}
                  onChange={() => set({ ticked: !choice.ticked })}
                  aria-label={`Take ${row.name} out of the inventory`}
                />
                <span className="flex-1 min-w-0 text-sm font-sans">
                  <span className={row.inStock ? 'text-text' : 'text-text/40'}>{row.name}</span>
                  {!row.inStock && <span className="block text-xs text-text/40">not in the inventory</span>}
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={choice.amount}
                  disabled={!row.inStock}
                  onChange={event => set({ amount: event.target.value, ticked: Number(event.target.value) > 0 })}
                  aria-label={`How much ${row.name} was used`}
                  className="w-[84px] mono tnum text-right"
                  style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '4px 6px', fontSize: 13, color: 'var(--ink)' }}
                />
                <span className="mono w-6" style={{ fontSize: 11, color: 'var(--ink-dim)' }}>{row.unit}</span>
              </li>
            )
          })}
        </ul>
        {failed && <p role="alert" className="px-4 text-xs text-red-600">That could not be recorded. Try again.</p>}
        <div className="flex gap-2 flex-wrap p-3 border-t border-accent/20">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy || chosen.length === 0}
            onClick={() => onConfirm(chosen.map(({ row, choice }) => ({ key: row.key, amount: Number(choice.amount) })))}
          >
            {busy ? 'Updating…' : `Take ${chosen.length} out of the inventory`}
          </button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={onSkip}>Not now</button>
        </div>
        <p className="px-4 pb-3 text-xs text-text/50 font-sans">"Not now" leaves the inventory as it is. Close the day will offer these again.</p>
      </div>
    </div>
  )
}
