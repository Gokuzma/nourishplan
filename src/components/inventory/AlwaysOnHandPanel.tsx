import { useState } from 'react'
import type { InventoryItem } from '../../types/database'
import { useAlwaysOnHand, useAddAlwaysOnHand, useSetOnHand, useRemoveAlwaysOnHand, type AlwaysOnHand } from '../../hooks/useAlwaysOnHand'
import { useAddManualGroceryItem } from '../../hooks/useAddManualGroceryItem'
import { useRemoveInventoryItem } from '../../hooks/useInventory'
import { usePlanWeekStart } from '../../hooks/useMealPlan'
import { categorizeFoodName } from '../../utils/groceryGeneration'
import { isBasicFor } from '../../../supabase/functions/_shared/foodNames'
import { Link } from 'react-router-dom'

// Offered to add when they are not on the list yet
const COMMON_BASICS = [
  'Salt', 'Black pepper', 'Olive oil', 'Vegetable oil', 'Cooking spray', 'All-purpose flour', 'White sugar', 'Brown sugar',
  'Baking soda', 'Baking powder', 'Vanilla extract', 'Soy sauce', 'White vinegar', 'Garlic powder', 'Onion powder',
]

const fieldStyle = { background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }
const smallText = { fontSize: 12, color: 'var(--ink-dim)' }

/**
 * The basics the household always has, to run down and check: while one is
 * switched on, the planner and the grocery list count it as in the house
 * whatever the stock says. Switched off, they go by the stock.
 */
export function AlwaysOnHandPanel({ stock }: { stock: InventoryItem[] }) {
  const { data: basics = [], isPending } = useAlwaysOnHand()
  const addBasics = useAddAlwaysOnHand()
  const setOnHand = useSetOnHand()
  const removeBasic = useRemoveAlwaysOnHand()
  const addToList = useAddManualGroceryItem()
  const removeStock = useRemoveInventoryItem()
  const weekStart = usePlanWeekStart()
  const [name, setName] = useState('')
  // What was just done to each, said beside it
  const [notes, setNotes] = useState<Record<string, string>>({})

  const listed = (food: string) => basics.some(basic => isBasicFor(basic.name, food) || isBasicFor(food, basic.name))
  const commonToAdd = COMMON_BASICS.filter(food => !listed(food))
  // Jars and sauces in the stock that are not on the list yet
  const fromStock = [...new Set(stock
    .filter(item => !item.is_leftover && !item.is_ready_meal && !item.eat_as_is && categorizeFoodName(item.food_name) === 'Condiments & Spices')
    .map(item => item.food_name))]
    .filter(food => !listed(food))
    .sort((a, b) => a.localeCompare(b))
  const onCount = basics.filter(basic => basic.on_hand).length

  function add(names: string[]) {
    addBasics.mutate({ names, existing: basics })
  }

  function putOnList(basic: AlwaysOnHand) {
    addToList.mutate(
      { weekStart, name: basic.name },
      { onSuccess: () => setNotes(current => ({ ...current, [basic.id]: 'On the grocery list' })) },
    )
  }

  // Out of it: no longer assumed, the stock says it is gone, and it goes on the list
  function markOut(basic: AlwaysOnHand) {
    setOnHand.mutate({ id: basic.id, onHand: false })
    for (const item of stock.filter(item => isBasicFor(basic.name, item.food_name))) {
      removeStock.mutate({ id: item.id, reason: 'used' })
    }
    putOnList(basic)
  }

  return (
    <div className="mt-4" data-testid="always-on-hand-panel">
      <p className="serif-italic" style={{ fontSize: 14, color: 'var(--ink-dim)' }}>
        Basics you always have. While one is switched on, the planner and the grocery list count it as in the house,
        whatever the stock says. Switch one off when you don't want it assumed; the stock is used instead.
      </p>
      <p className="mono mt-2" style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-soft)' }} role="status">
        {onCount} assumed in the house · {basics.length - onCount} going by the stock
      </p>

      {isPending ? (
        <div className="h-16 bg-paper-2 animate-pulse mt-3" />
      ) : basics.length === 0 ? (
        <p className="serif-italic py-6 text-center" style={{ fontSize: 16, color: 'var(--ink-soft)' }}>— nothing on the list yet —</p>
      ) : (
        <div className="flex flex-col mt-2">
          {basics.map(basic => (
            <div key={basic.id} className="flex items-center gap-2 flex-wrap" style={{ borderBottom: '1px dashed var(--rule-softer)', padding: '8px 0' }}>
              <label className="flex items-center gap-2 flex-1 min-w-0" style={{ fontSize: 15, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={basic.on_hand}
                  onChange={() => setOnHand.mutate({ id: basic.id, onHand: !basic.on_hand })}
                  aria-label={`${basic.name}: assume we have it`}
                  style={{ width: 18, height: 18 }}
                />
                <span style={{ color: basic.on_hand ? 'var(--ink)' : 'var(--ink-dim)' }}>{basic.name}</span>
                {!basic.on_hand && <span style={smallText}>going by the stock</span>}
                {notes[basic.id] && <span style={smallText}>· {notes[basic.id]}</span>}
              </label>
              {basic.on_hand && (
                <>
                  <button type="button" className="btn btn-sm" onClick={() => putOnList(basic)} title="Still have some, but buy more">
                    Running low
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => markOut(basic)} title="Stop assuming it, take it out of the stock and put it on the grocery list">
                    We're out
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => removeBasic.mutate(basic.id)}
                aria-label={`Take ${basic.name} off the list`}
                title="Take it off this list"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-2 mt-3">
        <input
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && name.trim()) { add([name]); setName('') } }}
          maxLength={60}
          placeholder="Add a basic, e.g. sesame oil"
          aria-label="Add a basic"
          className="flex-1 min-w-0"
          style={fieldStyle}
        />
        <button type="button" className="btn btn-sm" disabled={!name.trim() || addBasics.isPending} onClick={() => { add([name]); setName('') }}>
          Add
        </button>
      </div>

      {commonToAdd.length > 0 && (
        <div className="mt-3">
          <span style={smallText}>Common basics</span>
          <div className="flex gap-1.5 flex-wrap mt-1">
            {commonToAdd.map(food => (
              <button key={food} type="button" className="btn btn-sm" onClick={() => add([food])} disabled={addBasics.isPending}>
                + {food}
              </button>
            ))}
          </div>
        </div>
      )}

      {fromStock.length > 0 && (
        <div className="mt-3">
          {/* One at a time: a jar of mayonnaise or a sauce is not always in the house the way salt is */}
          <span style={smallText}>Sauces and spices in your stock, to add one by one</span>
          <div className="flex gap-1.5 flex-wrap mt-1">
            {fromStock.map(food => (
              <button key={food} type="button" className="btn btn-sm" onClick={() => add([food])} disabled={addBasics.isPending}>
                + {food}
              </button>
            ))}
          </div>
        </div>
      )}
      {(addBasics.isError || setOnHand.isError || removeBasic.isError || addToList.isError) && (
        <p className="serif-italic mt-2" style={{ fontSize: 12, color: 'var(--tomato)' }}>Could not save. Try again.</p>
      )}
      <p className="mt-4" style={smallText}>
        Foods you always use in place of another (Greek yogurt for sour cream) are under <Link to="/settings#always-swaps" style={{ textDecoration: 'underline' }}>Settings, Always swaps</Link>.
      </p>
    </div>
  )
}
