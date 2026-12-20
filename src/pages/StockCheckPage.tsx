import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useDoneMarks } from '../hooks/useDoneMarks'
import type { InventoryItem, StorageLocation } from '../types/database'
import { useInventoryItems, useRemoveInventoryItem, useUpdateInventoryItem } from '../hooks/useInventory'
import { AddInventoryItemModal } from '../components/inventory/AddInventoryItemModal'
import { StoryHead } from '../components/editorial'
import { PARTS, startingCount, countedAmount, shareOf, partFromWeight, parseFraction, stockCheckKey } from '../utils/stockCheck'

const PLACES: { value: StorageLocation; label: string }[] = [
  { value: 'fridge', label: 'Fridge' },
  { value: 'freezer', label: 'Freezer' },
  { value: 'pantry', label: 'Pantry' },
  { value: 'household', label: 'Household' },
]

type Checked = 'kept' | 'changed' | 'gone'

// What the stock says now: "0.9 × 370 ml (about 333 ml)", "2 units", "450 g"
function recorded(item: InventoryItem): string {
  const quantity = Number(item.quantity_remaining)
  if (item.unit === 'units' && item.unit_size != null) {
    const size = Number(item.unit_size)
    const unit = item.unit_size_unit ?? 'g'
    return `${quantity} × ${size} ${unit}${quantity === 1 ? '' : ` (about ${Math.round(quantity * size)} ${unit})`}`
  }
  return `${quantity} ${item.unit}`
}

// Walk one place and say how much of each thing is there: the stock is
// changed as each one is saved, and what has not been looked at yet is counted
export function StockCheckPage() {
  const [params, setParams] = useSearchParams()
  const place = (PLACES.find(p => p.value === params.get('where'))?.value ?? 'fridge') as StorageLocation
  const { data: items = [], isLoading } = useInventoryItems(place)
  // Checking before a week is planned: each place in turn, then back to the plan
  const forWeek = params.get('for')
  const navigate = useNavigate()
  const { markDone } = useDoneMarks('stock-check:')
  const nextPlace = PLACES[PLACES.findIndex(p => p.value === place) + 1]
  const goTo = (where: StorageLocation) => setParams(forWeek ? { where, for: forWeek } : { where })
  const update = useUpdateInventoryItem()
  const remove = useRemoveInventoryItem()
  const [checked, setChecked] = useState<Record<string, Checked>>({})
  // Taken out during this check, so each can be put back
  const [gone, setGone] = useState<InventoryItem[]>([])
  const [adding, setAdding] = useState(false)

  const shown = [...items].sort((a, b) => a.food_name.localeCompare(b.food_name))
  const left = shown.filter(item => !checked[item.id]).length

  function save(item: InventoryItem, quantity: number, opened: boolean, packageSize?: number) {
    if (quantity <= 0) {
      markGone(item)
      return
    }
    update.mutate(
      {
        id: item.id,
        updates: {
          quantity_remaining: quantity,
          ...(opened ? { is_opened: true } : {}),
          // The size of a full package, typed to weigh the opened one: kept for next time
          ...(packageSize ? { unit_size: packageSize, unit_size_unit: 'g' as const } : {}),
        },
      },
      { onSuccess: () => setChecked(current => ({ ...current, [item.id]: 'changed' })) },
    )
  }

  function markGone(item: InventoryItem) {
    remove.mutate(
      { id: item.id, reason: 'used' },
      {
        onSuccess: () => {
          setGone(current => [...current.filter(g => g.id !== item.id), item])
          setChecked(current => ({ ...current, [item.id]: 'gone' }))
        },
      },
    )
  }

  function putBack(item: InventoryItem) {
    update.mutate(
      { id: item.id, updates: { removed_at: null, removed_reason: null } },
      {
        onSuccess: () => {
          setGone(current => current.filter(g => g.id !== item.id))
          setChecked(current => {
            const next = { ...current }
            delete next[item.id]
            return next
          })
        },
      },
    )
  }

  return (
    <div className="paper px-4 md:px-8 pt-4 md:pt-6 pb-24 md:pb-8 font-sans">
      <StoryHead kicker="INVENTORY" headline="Stock check" byline={null} size="sm" />
      <p className="text-sm" style={{ color: 'var(--ink-dim)', marginTop: 4 }}>
        Go through one place and say how much of each thing is there. Each one is saved as you go.
      </p>
      <div className="flex items-center gap-2 flex-wrap mt-3" role="group" aria-label="Which place">
        {PLACES.map(p => (
          <button
            key={p.value}
            type="button"
            onClick={() => goTo(p.value)}
            aria-pressed={place === p.value}
            className={`btn btn-sm ${place === p.value ? 'btn-primary' : ''}`}
          >
            {p.label}
          </button>
        ))}
        <Link to="/inventory" className="btn btn-sm" style={{ marginLeft: 'auto' }}>Back to the stock</Link>
      </div>

      <div className="flex items-center justify-between gap-2 mt-4" data-testid="stock-check-progress">
        <span className="mono" style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>
          {isLoading ? 'Loading…' : left === 0 ? `All ${shown.length} looked at` : `${left} of ${shown.length} still to look at`}
        </span>
        <button type="button" className="btn btn-sm" onClick={() => setAdding(true)} data-testid="stock-check-add">
          + Something not listed
        </button>
      </div>

      <ul className="mt-2">
        {shown.map(item => (
          <CheckRow
            key={item.id}
            item={item}
            state={checked[item.id]}
            busy={update.isPending || remove.isPending}
            onKept={() => setChecked(current => ({ ...current, [item.id]: 'kept' }))}
            onSave={(quantity, opened, packageSize) => save(item, quantity, opened, packageSize)}
            onGone={() => markGone(item)}
          />
        ))}
      </ul>

      {gone.length > 0 && (
        <div className="mt-6" data-testid="stock-check-gone">
          <div className="eyebrow">Gone, taken out of the stock</div>
          <ul>
            {gone.map(item => (
              <li key={item.id} className="flex items-center gap-2" style={{ padding: '6px 0', borderBottom: '1px solid var(--rule-soft)', fontSize: 14 }}>
                <span className="flex-1 min-w-0" style={{ textDecoration: 'line-through', color: 'var(--ink-soft)' }}>{item.food_name}</span>
                <button type="button" className="btn btn-sm" onClick={() => putBack(item)}>Put back</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {forWeek && (
        <div className="flex justify-end mt-6" data-testid="stock-check-next">
          {nextPlace ? (
            <button type="button" className="btn btn-primary" onClick={() => { goTo(nextPlace.value); window.scrollTo(0, 0) }}>
              Next: {nextPlace.label} →
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={async () => { await markDone(stockCheckKey(forWeek)); navigate('/plan') }}>
              Done — plan the week
            </button>
          )}
        </div>
      )}

      <AddInventoryItemModal isOpen={adding} onClose={() => setAdding(false)} defaultLocation={place} />
    </div>
  )
}

/** "2 unopened + 1 opened (1/2 full)", "1 opened (0.9 full)", "3 unopened". */
function countedLabel(whole: number, opened: string | null): string {
  const unopened = `${whole} unopened`
  if (opened === null) return unopened
  return whole > 0 ? `${unopened} + 1 opened (${opened})` : `1 opened (${opened})`
}

interface CheckRowProps {
  item: InventoryItem
  state: Checked | undefined
  busy: boolean
  onKept: () => void
  onSave: (quantity: number, opened: boolean, packageSize?: number) => void
  onGone: () => void
}

function CheckRow({ item, state, busy, onKept, onSave, onGone }: CheckRowProps) {
  const counted = item.unit === 'units'
  const start = startingCount(item.quantity_remaining)
  const [whole, setWhole] = useState(start.whole)
  const [part, setPart] = useState(start.part)
  const [amount, setAmount] = useState<string>(String(Number(item.quantity_remaining)))
  // The amount when the check began: the share buttons stay shares of it after a save,
  // so going back to change a row gives the same numbers as the first time
  const [base] = useState(() => Number(item.quantity_remaining))
  // An opened package weighed instead of guessed: its weight, and the full size when not known
  const knownSize = item.unit_size != null && item.unit_size_unit !== 'ml' ? Number(item.unit_size) : null
  const [weight, setWeight] = useState('')
  const [sizeTyped, setSizeTyped] = useState('')
  const packageSize = knownSize ?? (Number(sizeTyped) > 0 ? Number(sizeTyped) : null)
  const weighedPart = weight.trim() !== '' && packageSize ? partFromWeight(Number(weight), packageSize) : null
  // A fraction typed when none of the buttons fits ("1/16")
  const [typed, setTyped] = useState(start.typed)
  const typedPart = parseFraction(typed)
  const openedPart = weighedPart ?? typedPart ?? part
  const quantity = counted ? countedAmount(whole, openedPart) : Number(amount)
  const changed = Number.isFinite(quantity) && quantity >= 0 && Math.abs(quantity - Number(item.quantity_remaining)) > 1e-9
  // Looked at, and not changed again since: an edit after a save shows as not saved yet
  const settled = state != null && !changed

  return (
    <li style={{ padding: '10px 0', borderBottom: '1px solid var(--rule-soft)', opacity: settled ? 0.55 : 1 }} data-testid="stock-check-row">
      <div className="flex items-baseline gap-2">
        <span className="flex-1 min-w-0" style={{ fontSize: 15, fontWeight: 500 }}>
          {item.food_name}
          {item.brand && <span style={{ fontSize: 12, color: 'var(--ink-soft)' }}> · {item.brand}</span>}
        </span>
        <span className="mono" style={{ fontSize: 11, color: 'var(--ink-soft)' }}>
          {settled && state === 'kept' ? 'AS RECORDED ✓' : settled && state === 'changed' ? 'SAVED ✓' : `${state === 'changed' ? 'saved' : 'recorded'} ${recorded(item)}`}
        </span>
      </div>
      {state !== 'gone' && (
        <div className="flex items-center gap-2 flex-wrap mt-2">
          {counted ? (
            <div className="flex flex-col gap-2 w-full">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center" role="group" aria-label={`Unopened ${item.food_name}`}>
                  <button type="button" className="btn btn-sm" onClick={() => setWhole(n => Math.max(0, n - 1))} aria-label={`One fewer unopened ${item.food_name}`}>−</button>
                  <span className="mono" style={{ minWidth: 34, textAlign: 'center', fontSize: 14 }} data-testid="stock-check-whole">{whole}</span>
                  <button type="button" className="btn btn-sm" onClick={() => setWhole(n => n + 1)} aria-label={`One more unopened ${item.food_name}`}>+</button>
                </span>
                <span style={{ fontSize: 12, color: 'var(--ink-dim)' }}>unopened</span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span style={{ fontSize: 12, color: 'var(--ink-dim)' }}>Opened one, how full:</span>
                {PARTS.map(p => (
                  <button key={p.label} type="button" className={`btn btn-sm ${weighedPart == null && typedPart == null && part === p.value ? 'btn-primary' : ''}`} aria-pressed={weighedPart == null && typedPart == null && part === p.value} onClick={() => { setWeight(''); setTyped(''); setPart(current => (current === p.value ? 0 : p.value)) }}>
                    {p.label}
                  </button>
                ))}
                <span style={{ fontSize: 12, color: 'var(--ink-dim)' }}>or</span>
                <input
                  type="text"
                  value={typed}
                  onChange={e => { setTyped(e.target.value); setWeight('') }}
                  placeholder="0.9"
                  aria-label={`How full the opened ${item.food_name} is, as a fraction`}
                  className="w-16 rounded-[--radius-btn] border border-secondary bg-background px-2 py-1 text-sm text-text"
                  style={{ borderColor: typed.trim() !== '' && typedPart == null ? 'var(--tomato)' : undefined }}
                  data-testid="stock-check-fraction"
                />
              </div>
              <div className="flex items-center gap-1.5 flex-wrap" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>
                <span>or weigh the opened one:</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={weight}
                  onChange={e => { setWeight(e.target.value); setTyped('') }}
                  aria-label={`What the opened ${item.food_name} weighs, in g`}
                  className="w-20 rounded-[--radius-btn] border border-secondary bg-background px-2 py-1 text-sm text-text"
                  data-testid="stock-check-weight"
                />
                <span>g</span>
                {knownSize != null && <span>of {knownSize} g full</span>}
                {knownSize == null && weight.trim() !== '' && (
                  <span className="inline-flex items-center gap-1.5">
                    of
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={sizeTyped}
                      onChange={e => setSizeTyped(e.target.value)}
                      aria-label={`A full package of ${item.food_name}, in g`}
                      className="w-20 rounded-[--radius-btn] border border-secondary bg-background px-2 py-1 text-sm text-text"
                      data-testid="stock-check-package-size"
                    />
                    g full
                  </span>
                )}
              </div>
            </div>
          ) : (
            <>
              {PARTS.map(p => (
                <button key={p.label} type="button" className="btn btn-sm" onClick={() => { setTyped(''); setAmount(String(shareOf(base, p.value, item.unit))) }} title={`${p.label} of what was recorded`}>
                  {p.label}
                </button>
              ))}
              <input
                type="text"
                value={typed}
                onChange={e => {
                  setTyped(e.target.value)
                  const share = parseFraction(e.target.value)
                  if (share != null) setAmount(String(shareOf(base, share, item.unit)))
                }}
                placeholder="1/16"
                aria-label={`How much of the recorded ${item.food_name} is left, as a fraction`}
                className="w-16 rounded-[--radius-btn] border border-secondary bg-background px-2 py-1 text-sm text-text"
                style={{ borderColor: typed.trim() !== '' && typedPart == null ? 'var(--tomato)' : undefined }}
                data-testid="stock-check-fraction"
              />
              <span style={{ fontSize: 12, color: 'var(--ink-dim)' }}>or weigh it:</span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={amount}
                onChange={e => { setAmount(e.target.value); setTyped('') }}
                aria-label={`How much ${item.food_name}, in ${item.unit}`}
                className="w-24 rounded-[--radius-btn] border border-secondary bg-background px-2 py-1 text-sm text-text"
              />
              <span style={{ fontSize: 12, color: 'var(--ink-dim)' }}>{item.unit}</span>
            </>
          )}
        </div>
      )}
      {state !== 'gone' && (
        <div className="flex items-center gap-2 flex-wrap mt-2">
          {changed ? (
            <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => onSave(quantity, counted ? openedPart > 0 : quantity < Number(item.quantity_remaining), knownSize == null && weighedPart != null ? packageSize ?? undefined : undefined)} data-testid="stock-check-save">
              Save {counted ? countedLabel(whole, openedPart > 0 ? (weighedPart != null ? `${weight} g` : typedPart != null ? `${typed.trim()} full` : `${PARTS.find(p => p.value === part)?.label ?? ''} full`) : null) : `${quantity} ${item.unit}`}
            </button>
          ) : (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={onKept} data-testid="stock-check-kept">
              As recorded
            </button>
          )}
          <button type="button" className="btn btn-sm" disabled={busy} onClick={onGone} data-testid="stock-check-gone-button" style={{ color: 'var(--tomato)' }}>
            Gone
          </button>
        </div>
      )}
    </li>
  )
}
