import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useDoneMarks } from '../hooks/useDoneMarks'
import type { InventoryItem, StorageLocation } from '../types/database'
import { useGoneInCheck, useInventoryItems, useRemoveInventoryItem, useSplitInventoryItem, useUpdateInventoryItem } from '../hooks/useInventory'
import { AddInventoryItemModal } from '../components/inventory/AddInventoryItemModal'
import { StoryHead } from '../components/editorial'
import { SpiceRack } from '../components/inventory/SpiceRack'
import { useAlwaysOnHand, useAddAlwaysOnHand } from '../hooks/useAlwaysOnHand'
import { useAddManualGroceryItem } from '../hooks/useAddManualGroceryItem'
import { useGroceryList } from '../hooks/useGroceryList'
import { useGroceryItems } from '../hooks/useGroceryItems'
import { useDeleteGroceryItem } from '../hooks/useUpdateGroceryItem'
import { usePlanWeekStart } from '../hooks/useMealPlan'
import { isBasicFor } from '../../supabase/functions/_shared/foodNames'
import { PARTS, startingCount, countedAmount, shareOf, partFromWeight, parseFraction, stockCheckKey } from '../utils/stockCheck'

// The spice rack is no place in the stock: its jars are always there, and only marked when used up
type Place = StorageLocation | 'spices'
const PLACES: { value: Place; label: string }[] = [
  { value: 'fridge', label: 'Fridge' },
  { value: 'freezer', label: 'Freezer' },
  { value: 'pantry', label: 'Pantry' },
  { value: 'spices', label: 'Spice rack' },
  { value: 'household', label: 'Household' },
]
const STOCK_PLACES = PLACES.filter((p): p is { value: StorageLocation; label: string } => p.value !== 'spices')

type Checked = 'kept' | 'changed' | 'gone' | 'before'
/** Something looked at this long ago still counts: a check can be left and carried on */
const CHECK_LASTS_MS = 24 * 60 * 60 * 1000
const nowIso = () => new Date().toISOString()
/** All of it, or only the opened one of several */
type MoveWhich = 'all' | 'opened'
interface Moved { item: InventoryItem; to: Place; which: MoveWhich }
const placeLabel = (where: Place) => PLACES.find(p => p.value === where)?.label ?? where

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
  const place = PLACES.find(p => p.value === params.get('where'))?.value ?? 'fridge'
  const onRack = place === 'spices'
  // On the spice rack, all of the stock: a used-up jar is taken out wherever it is kept
  const { data: items = [], isLoading } = useInventoryItems(onRack ? undefined : place)
  const { data: jars = [] } = useAlwaysOnHand()
  const addJars = useAddAlwaysOnHand()
  // Checking before a week is planned: each place in turn, then back to the plan
  const forWeek = params.get('for')
  const navigate = useNavigate()
  const { markDone } = useDoneMarks('stock-check:')
  const nextPlace = PLACES[PLACES.findIndex(p => p.value === place) + 1]
  const goTo = (where: Place) => setParams(forWeek ? { where, for: forWeek } : { where })
  const update = useUpdateInventoryItem()
  const remove = useRemoveInventoryItem()
  // Marks made on a row (looked at, use up): on their own, so they don't hold up the other buttons
  const mark = useUpdateInventoryItem()
  const [since] = useState(() => new Date(Date.now() - CHECK_LASTS_MS).toISOString())
  const [checked, setChecked] = useState<Record<string, Checked>>({})
  // Taken out during this check, so each can be put back
  const [goneNow, setGone] = useState<InventoryItem[]>([])
  const [returned, setReturned] = useState<string[]>([])
  const { data: goneBefore = [] } = useGoneInCheck(since)
  const gone = [...goneNow, ...goneBefore.filter(g => !returned.includes(g.id) && !goneNow.some(n => n.id === g.id))]
  // Moved to another place during this check; a row that had its opened one split off starts again
  const [moved, setMoved] = useState<Moved[]>([])
  const [redrawn, setRedrawn] = useState<Record<string, number>>({})
  const split = useSplitInventoryItem()
  // Something gone can go on the grocery list: of the week being planned, else of this week
  const thisWeek = usePlanWeekStart()
  const listWeek = forWeek ?? thisWeek
  const { data: list } = useGroceryList(listWeek)
  const { data: listItems = [] } = useGroceryItems(list?.id, { live: false })
  const addToList = useAddManualGroceryItem()
  const takeOffList = useDeleteGroceryItem()
  // The list's rows added during this check, by the item they are for: put back in the stock, it comes off again
  const [listed, setListed] = useState<Record<string, { id: string; list_id: string }>>({})
  const [listFailed, setListFailed] = useState<string | null>(null)
  const [listing, setListing] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  // A jar on the spice rack is always there: not counted here
  const isOnRack = (item: InventoryItem) => jars.some(jar => jar.on_hand && isBasicFor(jar.name, item.food_name))
  const rackHere = items.filter(isOnRack).length
  // What is gone keeps its row, where it was tapped, to be put on the list or put back
  const goneHere = gone.filter(g => !onRack && g.storage_location === place && !items.some(item => item.id === g.id))
  const goneElsewhere = gone.filter(g => onRack || g.storage_location !== place)
  const shown = [...items.filter(item => !isOnRack(item)), ...goneHere].sort((a, b) => a.food_name.localeCompare(b.food_name))
  // Looked at since this check was opened, or earlier in the same check (before a reload, on another phone)
  const stateOf = (item: InventoryItem): Checked | undefined => checked[item.id]
    ?? (goneHere.includes(item) ? 'gone' : item.checked_at && Date.parse(item.checked_at) >= Date.parse(since) ? 'before' : undefined)
  const left = shown.filter(item => !stateOf(item)).length
  const nextUp = shown.find(item => !stateOf(item))

  function keep(item: InventoryItem) {
    setChecked(current => ({ ...current, [item.id]: 'kept' }))
    mark.mutate(
      { id: item.id, updates: { checked_at: nowIso() } },
      { onError: () => setChecked(({ [item.id]: _, ...rest }) => rest) },
    )
  }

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
          checked_at: nowIso(),
          ...(opened ? { is_opened: true } : {}),
          // The size of a full package, typed to weigh the opened one: kept for next time
          ...(packageSize ? { unit_size: packageSize, unit_size_unit: 'g' as const } : {}),
        },
      },
      { onSuccess: () => setChecked(current => ({ ...current, [item.id]: 'changed' })) },
    )
  }

  // Somewhere else now: all of it (with the amount as counted), or only the opened one,
  // which becomes an item of its own there while the full ones stay here
  function move(item: InventoryItem, to: StorageLocation, which: MoveWhich, count: { quantity: number; whole: number; openedPart: number }) {
    if (which === 'opened') {
      split.mutate(
        { item, part: { storage_location: to, quantity_remaining: count.openedPart, is_opened: true, checked_at: nowIso() }, rest: { quantity_remaining: count.whole, is_opened: false, checked_at: nowIso() } },
        {
          onSuccess: added => {
            setMoved(current => [...current, { item, to, which }])
            setChecked(current => ({ ...current, [item.id]: 'changed', [added.id]: 'changed' }))
            setRedrawn(current => ({ ...current, [item.id]: (current[item.id] ?? 0) + 1 }))
          },
        },
      )
      return
    }
    const counted = Number.isFinite(count.quantity) && count.quantity > 0 ? { quantity_remaining: count.quantity } : {}
    update.mutate(
      { id: item.id, updates: { storage_location: to, checked_at: nowIso(), ...counted } },
      {
        onSuccess: () => {
          setMoved(current => [...current.filter(m => m.item.id !== item.id), { item, to, which }])
          setChecked(current => ({ ...current, [item.id]: 'changed' }))
        },
      },
    )
  }

  // Always there from now on: it joins the spice rack and is not counted again
  function toRack(item: InventoryItem) {
    addJars.mutate(
      { names: [item.food_name], existing: jars },
      { onSuccess: () => setMoved(current => [...current, { item, to: 'spices', which: 'all' }]) },
    )
  }

  function moveBack(entry: Moved) {
    update.mutate(
      { id: entry.item.id, updates: { storage_location: entry.item.storage_location } },
      { onSuccess: () => setMoved(current => current.filter(m => m !== entry)) },
    )
  }

  function markGone(item: InventoryItem) {
    remove.mutate(
      { id: item.id, reason: 'used', inCheck: true },
      {
        onSuccess: () => {
          setGone(current => [...current.filter(g => g.id !== item.id), item])
          setChecked(current => ({ ...current, [item.id]: 'gone' }))
        },
      },
    )
  }

  const onList = (item: InventoryItem) => listed[item.id] != null
    || listItems.some(row => !row.is_checked && row.food_name.trim().toLowerCase() === item.food_name.trim().toLowerCase())

  function putOnList(item: InventoryItem) {
    setListFailed(null)
    setListing(item.id)
    addToList.mutate(
      { listId: list?.id, weekStart: listWeek, name: item.food_name },
      {
        onSuccess: row => setListed(current => ({ ...current, [item.id]: { id: row.id, list_id: row.list_id } })),
        onError: () => setListFailed(item.id),
        onSettled: () => setListing(null),
      },
    )
  }

  function goneActions(item: InventoryItem) {
    return (
      <span className="flex items-center gap-2 flex-wrap">
        {/* A home-cooked leftover is not something to buy */}
        {!item.is_leftover && (onList(item) ? (
          <span className="mono" style={{ fontSize: 11, color: 'var(--ink-dim)' }} role="status">ON THE LIST ✓</span>
        ) : (
          <button type="button" className="btn btn-sm btn-primary" disabled={addToList.isPending} onClick={() => putOnList(item)} aria-label={`Add ${item.food_name} to the grocery list`}>
            {listing === item.id ? 'Adding…' : 'Add to list'}
          </button>
        ))}
        <button type="button" className="btn btn-sm" disabled={update.isPending || listing === item.id} onClick={() => putBack(item)} aria-label={`Put ${item.food_name} back in the stock`}>Put back</button>
        {listFailed === item.id && <span role="alert" style={{ fontSize: 12, color: 'var(--tomato)' }}>Could not be added. Try again.</span>}
      </span>
    )
  }

  function putBack(item: InventoryItem) {
    update.mutate(
      { id: item.id, updates: { removed_at: null, removed_reason: null, checked_at: null } },
      {
        onSuccess: () => {
          setGone(current => current.filter(g => g.id !== item.id))
          setReturned(current => [...current, item.id])
          const row = listed[item.id]
          if (row) {
            takeOffList.mutate(row)
            setListed(({ [item.id]: _, ...rest }) => rest)
          }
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

      {onRack ? <SpiceRack stock={items} /> : (<>
      <div className="flex items-center justify-between flex-wrap gap-2 mt-4" data-testid="stock-check-progress">
        <span className="mono" style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>
          {isLoading ? 'Loading…' : left === 0 ? `All ${shown.length} looked at` : `${left} of ${shown.length} still to look at`}
        </span>
        {/* Carrying on part way through: past everything already looked at */}
        {nextUp && left < shown.length && (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => document.getElementById(`check-${nextUp.id}`)?.scrollIntoView({ block: 'center' })}>
            Go to the next one
          </button>
        )}
        <button type="button" className="btn btn-sm" onClick={() => setAdding(true)} data-testid="stock-check-add">
          + Something not listed
        </button>
      </div>
      {rackHere > 0 && (
        <p className="mt-1" style={{ fontSize: 12, color: 'var(--ink-dim)' }} data-testid="stock-check-rack-note">
          {rackHere} {rackHere === 1 ? 'jar is' : 'jars are'} on the spice rack, so {rackHere === 1 ? 'it is' : 'they are'} not counted here.{' '}
          <button type="button" onClick={() => goTo('spices')} style={{ textDecoration: 'underline' }}>See the spice rack</button>
        </p>
      )}

      <ul className="mt-2">
        {shown.map(item => goneHere.includes(item) ? (
          <li key={`${item.id}:gone`} className="flex items-center gap-2 flex-wrap" style={{ padding: '10px 0', borderBottom: '1px solid var(--rule-soft)' }} data-testid="stock-check-gone-row">
            <span className="flex-1" style={{ minWidth: 140, fontSize: 15 }}>
              <span style={{ textDecoration: 'line-through', color: 'var(--ink-soft)' }}>{item.food_name}</span>
              <span style={{ fontSize: 12, color: 'var(--ink-dim)' }}> · gone</span>
            </span>
            {goneActions(item)}
          </li>
        ) : (
          <CheckRow
            key={`${item.id}:${redrawn[item.id] ?? 0}`}
            item={item}
            place={place}
            state={stateOf(item)}
            busy={update.isPending || remove.isPending || split.isPending}
            onKept={() => keep(item)}
            onUseUp={() => mark.mutate({ id: item.id, updates: { use_up: !item.use_up } })}
            useUpBusy={mark.isPending}
            onSave={(quantity, opened, packageSize) => save(item, quantity, opened, packageSize)}
            onGone={() => markGone(item)}
            onMove={(to, which, count) => move(item, to, which, count)}
            onToRack={() => toRack(item)}
          />
        ))}
      </ul>
      </>)}

      {moved.length > 0 && (
        <div className="mt-6" data-testid="stock-check-moved">
          <div className="eyebrow">Moved somewhere else</div>
          <ul>
            {moved.map(entry => (
              <li key={`${entry.item.id}:${entry.to}:${entry.which}`} className="flex items-center gap-2" style={{ padding: '6px 0', borderBottom: '1px solid var(--rule-soft)', fontSize: 14 }}>
                <span className="flex-1 min-w-0">
                  {entry.item.food_name}
                  <span style={{ color: 'var(--ink-soft)' }}>{entry.which === 'opened' ? ' (the opened one)' : ''} → {placeLabel(entry.to)}</span>
                </span>
                {entry.which === 'all' && entry.to !== 'spices' && (
                  <button type="button" className="btn btn-sm" disabled={update.isPending} onClick={() => moveBack(entry)}>Put back</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {goneElsewhere.length > 0 && (
        <div className="mt-6" data-testid="stock-check-gone">
          <div className="eyebrow">Gone, taken out of the stock</div>
          <ul>
            {goneElsewhere.map(item => (
              <li key={item.id} className="flex items-center gap-2 flex-wrap" style={{ padding: '6px 0', borderBottom: '1px solid var(--rule-soft)', fontSize: 14 }}>
                <span className="flex-1" style={{ minWidth: 140, textDecoration: 'line-through', color: 'var(--ink-soft)' }}>{item.food_name}</span>
                {goneActions(item)}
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

      <AddInventoryItemModal isOpen={adding} onClose={() => setAdding(false)} defaultLocation={onRack ? 'pantry' : place} />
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
  /** The place being checked: the others are where it can move to */
  place: Place
  state: Checked | undefined
  busy: boolean
  onKept: () => void
  /** To be used up soon: the planner favours recipes with it */
  onUseUp: () => void
  useUpBusy: boolean
  onSave: (quantity: number, opened: boolean, packageSize?: number) => void
  onGone: () => void
  onMove: (to: StorageLocation, which: MoveWhich, count: { quantity: number; whole: number; openedPart: number }) => void
  onToRack: () => void
}

function CheckRow({ item, place, state, busy, onKept, onUseUp, useUpBusy, onSave, onGone, onMove, onToRack }: CheckRowProps) {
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
  // Full ones and an opened one: the opened one can go somewhere else on its own
  const splitOpened = counted && whole >= 1 && openedPart > 0 && Number.isFinite(quantity)
  // Looked at, and not changed again since: an edit after a save shows as not saved yet
  const settled = state != null && !changed

  return (
    <li id={`check-${item.id}`} style={{ padding: '10px 0', borderBottom: '1px solid var(--rule-soft)', opacity: settled ? 0.55 : 1 }} data-testid="stock-check-row">
      <div className="flex items-baseline gap-2">
        <span className="flex-1 min-w-0" style={{ fontSize: 15, fontWeight: 500 }}>
          {item.food_name}
          {item.brand && <span style={{ fontSize: 12, color: 'var(--ink-soft)' }}> · {item.brand}</span>}
        </span>
        <span className="mono" style={{ fontSize: 11, color: 'var(--ink-soft)' }}>
          {settled && state === 'before' ? 'LOOKED AT ✓' : settled && state === 'kept' ? 'AS RECORDED ✓' : settled && state === 'changed' ? 'SAVED ✓' : `${state === 'changed' ? 'saved' : 'recorded'} ${recorded(item)}`}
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
          {item.storage_location !== 'household' && (
            <button type="button" className={`btn btn-sm ${item.use_up ? 'btn-primary' : ''}`} disabled={useUpBusy} aria-pressed={!!item.use_up} onClick={onUseUp} aria-label={`Use up ${item.food_name} soon`} title="The planner picks recipes that use it first" data-testid="stock-check-use-up">
              {item.use_up ? 'Use up ✓' : 'Use up'}
            </button>
          )}
          <select
            value=""
            disabled={busy}
            onChange={e => {
              if (e.target.value === 'rack') { onToRack(); return }
              const [which, to] = e.target.value.split(':') as [MoveWhich, StorageLocation]
              if (to) onMove(to, which, { quantity, whole, openedPart: counted ? openedPart : 0 })
            }}
            aria-label={`Move ${item.food_name} somewhere else`}
            className="btn btn-sm"
            style={{ marginLeft: 'auto' }}
            data-testid="stock-check-move"
          >
            <option value="">Move to…</option>
            {STOCK_PLACES.filter(p => p.value !== place).map(p => (
              <option key={`all:${p.value}`} value={`all:${p.value}`}>{splitOpened ? `All of it to ${p.label}` : p.label}</option>
            ))}
            {splitOpened && STOCK_PLACES.filter(p => p.value !== place).map(p => (
              <option key={`opened:${p.value}`} value={`opened:${p.value}`}>The opened one to {p.label}</option>
            ))}
            {item.storage_location !== 'household' && <option value="rack">Spice rack (always there)</option>}
          </select>
        </div>
      )}
    </li>
  )
}
