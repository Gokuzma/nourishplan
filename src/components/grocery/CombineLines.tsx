import { useState } from 'react'
import { amountText, lineNameOf, whyNotCombined, type SameAsRow } from '../../utils/groceryCombine'
import type { GroceryItem } from '../../types/database'

interface CombineFormProps {
  /** The line that stays, with its name. */
  item: GroceryItem
  /** The other lines still to buy. */
  others: GroceryItem[]
  busy: boolean
  /** Why the last try did not go through, in words. */
  problem: string | null
  onCombine: (others: GroceryItem[]) => void
  onCancel: () => void
}

/**
 * "Combine with…" on a list line: tick the other lines that are the same
 * thing to buy. They are added to this line, and the household's choice is
 * remembered for the lists made after this one.
 */
export function CombineForm({ item, others, busy, problem, onCombine, onCancel }: CombineFormProps) {
  const [picked, setPicked] = useState<string[]>([])
  const [finding, setFinding] = useState('')

  // Lines that share a word with this one come first: they are the likely ones
  const words = new Set(lineNameOf(item.food_name).split(' '))
  const sharesWord = (other: GroceryItem) => lineNameOf(other.food_name).split(' ').some(word => words.has(word))
  const typed = finding.trim().toLowerCase()
  const shown = others
    .filter(other => typed === '' || other.food_name.toLowerCase().includes(typed) || picked.includes(other.id))
    .sort((a, b) => Number(sharesWord(b)) - Number(sharesWord(a)) || a.food_name.localeCompare(b.food_name))
  const toggle = (id: string) => setPicked(current => (current.includes(id) ? current.filter(other => other !== id) : [...current, id]))

  return (
    <div data-testid="combine-form" style={{ paddingLeft: 42, paddingBottom: 12 }}>
      <p style={{ fontSize: 12, color: 'var(--ink-soft)', marginBottom: 6 }}>
        Tick what is the same thing to buy as {item.food_name}. The amounts are added to this line, and they stay on one line each time the list is made.
      </p>
      {others.length > 8 && (
        <input
          type="text"
          value={finding}
          onChange={event => setFinding(event.target.value)}
          placeholder="Find on the list…"
          aria-label="Find a line to combine"
          className="w-full max-w-xs bg-transparent border border-accent/30 rounded-[--radius-btn] px-2 py-1 text-sm mb-2"
        />
      )}
      <div style={{ maxHeight: 220, overflowY: 'auto' }}>
        {shown.map(other => {
          const reason = whyNotCombined(item, other)
          return (
            <label
              key={other.id}
              className="flex items-baseline gap-2"
              style={{ padding: '4px 0', fontSize: 14, opacity: reason ? 0.55 : 1, cursor: reason ? 'default' : 'pointer' }}
            >
              <input
                type="checkbox"
                checked={picked.includes(other.id)}
                disabled={!!reason || busy}
                onChange={() => toggle(other.id)}
              />
              <span className="serif">{other.food_name}</span>
              <span className="mono tnum" style={{ fontSize: 11, color: 'var(--ink-dim)' }}>{amountText(other)}</span>
              {reason && <span style={{ fontSize: 11, color: 'var(--ink-soft)' }}>{reason}</span>}
            </label>
          )
        })}
        {shown.length === 0 && <p style={{ fontSize: 12, color: 'var(--ink-soft)' }}>Nothing on the list by that name.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 mt-2">
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={busy || picked.length === 0}
          onClick={() => onCombine(others.filter(other => picked.includes(other.id)))}
        >
          {busy ? 'Combining…' : picked.length > 1 ? `Combine ${picked.length + 1} lines` : 'Combine'}
        </button>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
      {problem && <p role="alert" style={{ fontSize: 12, color: 'var(--tomato)', marginTop: 6 }}>{problem}</p>}
    </div>
  )
}

interface CombinedFoodsProps {
  pairs: SameAsRow[]
  busy: boolean
  onKeepApart: (pair: SameAsRow) => void
}

/** The foods the household combined on the list by hand, each with a way to keep it apart again. */
export function CombinedFoods({ pairs, busy, onKeepApart }: CombinedFoodsProps) {
  const [open, setOpen] = useState(false)
  if (pairs.length === 0) return null
  return (
    <div className="mt-4" data-testid="combined-foods">
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        className="mono"
        style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer', fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}
      >
        {open ? '▾' : '▸'} Combined by you — {pairs.length}
      </button>
      {open && (
        <>
          <p style={{ fontSize: 12, color: 'var(--ink-soft)', margin: '6px 0' }}>
            These share a line each time the list is made. Kept apart, a food gets a line of its own from the next time the list is regenerated.
          </p>
          {pairs.map(pair => (
            <div key={pair.id} className="flex items-baseline justify-between gap-3" style={{ padding: '6px 0', borderBottom: '1px dashed var(--rule-softer)' }}>
              <span className="serif" style={{ fontSize: 14 }}>
                {pair.name} <span style={{ color: 'var(--ink-soft)' }}>is bought as</span> {pair.same_as}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => onKeepApart(pair)}
                aria-label={`Keep ${pair.name} apart from ${pair.same_as}`}
              >
                Keep apart
              </button>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
