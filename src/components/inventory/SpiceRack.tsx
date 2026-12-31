import { useState } from 'react'
import type { InventoryItem } from '../../types/database'
import { useAlwaysOnHand, useAddAlwaysOnHand, useSetOnHand, type AlwaysOnHand } from '../../hooks/useAlwaysOnHand'
import { useAddManualGroceryItem } from '../../hooks/useAddManualGroceryItem'
import { useRemoveInventoryItem } from '../../hooks/useInventory'
import { usePlanWeekStart } from '../../hooks/useMealPlan'
import { isBasicFor } from '../../../supabase/functions/_shared/foodNames'

const smallText = { fontSize: 12, color: 'var(--ink-dim)' }

/**
 * The spice rack: the jars that are always there (the always-on-hand list), all at a
 * glance and never counted. A jar that is used up stays in its place, empty, and goes
 * on the grocery list; tapped again once it is bought, it is full again.
 */
export function SpiceRack({ stock }: { stock: InventoryItem[] }) {
  const { data: jars = [], isPending } = useAlwaysOnHand()
  const setOnHand = useSetOnHand()
  const addJars = useAddAlwaysOnHand()
  const addToList = useAddManualGroceryItem()
  const removeStock = useRemoveInventoryItem()
  const weekStart = usePlanWeekStart()
  const [name, setName] = useState('')
  // What was just done to each, said under it
  const [notes, setNotes] = useState<Record<string, string>>({})

  const empty = jars.filter(jar => !jar.on_hand).length

  // Used up: no longer assumed, its jar in the stock is gone, and it goes on the list
  function usedUp(jar: AlwaysOnHand) {
    setOnHand.mutate({ id: jar.id, onHand: false })
    for (const item of stock.filter(item => isBasicFor(jar.name, item.food_name))) {
      removeStock.mutate({ id: item.id, reason: 'used' })
    }
    addToList.mutate(
      { weekStart, name: jar.name },
      { onSuccess: () => setNotes(current => ({ ...current, [jar.id]: 'on the list' })) },
    )
  }

  function refilled(jar: AlwaysOnHand) {
    setOnHand.mutate(
      { id: jar.id, onHand: true },
      { onSuccess: () => setNotes(current => ({ ...current, [jar.id]: 'refilled' })) },
    )
  }

  function add() {
    if (!name.trim()) return
    addJars.mutate({ names: [name], existing: jars })
    setName('')
  }

  return (
    <div className="mt-4" data-testid="spice-rack">
      <p className="text-sm" style={{ color: 'var(--ink-dim)' }}>
        These are always there, so they are never counted. Tap a jar when it is used up: it stays on the rack, empty, and goes on the grocery list. It is full again when you buy it, or when you tap it.
      </p>
      <p className="mono mt-2" style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-soft)' }} role="status">
        {isPending ? 'Loading…' : `${jars.length} jars${empty ? ` · ${empty} empty` : ''}`}
      </p>

      <ul className="grid gap-2 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}>
        {jars.map(jar => (
          <li key={jar.id}>
            <button
              type="button"
              onClick={() => (jar.on_hand ? usedUp(jar) : refilled(jar))}
              disabled={setOnHand.isPending}
              aria-pressed={!jar.on_hand}
              aria-label={jar.on_hand ? `${jar.name}: mark used up` : `${jar.name}: empty, mark refilled`}
              className="w-full text-left"
              style={{
                minHeight: 52,
                padding: '8px 10px',
                border: jar.on_hand ? '1px solid var(--rule-c)' : '1px dashed var(--ink-soft)',
                background: jar.on_hand ? 'var(--paper-2, transparent)' : 'transparent',
                color: jar.on_hand ? 'var(--ink)' : 'var(--ink-soft)',
                cursor: 'pointer',
              }}
              data-testid="spice-jar"
            >
              <span style={{ display: 'block', fontSize: 14, fontWeight: 500, lineHeight: 1.25 }}>{jar.name}</span>
              <span style={{ display: 'block', ...smallText, color: jar.on_hand ? 'var(--ink-soft)' : 'var(--tomato)' }}>
                {jar.on_hand ? (notes[jar.id] ?? 'full') : `empty${notes[jar.id] ? ` · ${notes[jar.id]}` : ''}`}
              </span>
            </button>
          </li>
        ))}
      </ul>

      <div className="flex gap-2 mt-4">
        <input
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') add() }}
          maxLength={60}
          placeholder="Add a jar, e.g. smoked paprika"
          aria-label="Add a jar to the spice rack"
          className="flex-1 min-w-0 rounded-[--radius-btn] border border-secondary bg-background px-2 py-1 text-sm text-text"
        />
        <button type="button" className="btn btn-sm" disabled={!name.trim() || addJars.isPending} onClick={add}>Add</button>
      </div>
      {(setOnHand.isError || addJars.isError || addToList.isError) && (
        <p className="mt-2" style={{ fontSize: 12, color: 'var(--tomato)' }}>Could not save. Try again.</p>
      )}
    </div>
  )
}
