import { useState } from 'react'
import type { InventoryItem } from '../../types/database'
import { useInventoryItems, useUpdateInventoryItem } from '../../hooks/useInventory'
import { useAlwaysOnHand, useAddAlwaysOnHand } from '../../hooks/useAlwaysOnHand'
import { useFoodPrices } from '../../hooks/useFoodPrices'
import { gramsEachFromPrices, itemGrams } from '../../utils/inventory'
import { categorizeFoodName } from '../../utils/groceryGeneration'
import { basicCovering } from '../../../supabase/functions/_shared/foodNames'

const fieldStyle = 'w-20 rounded-[--radius-btn] border border-secondary bg-background px-2 py-1 text-xs text-text'
const buttonStyle = 'rounded-[--radius-btn] border border-secondary px-2 py-1 text-xs font-semibold text-text/70 hover:text-text transition-colors'

/**
 * Before a plan made only from what is in the house: the things counted by
 * the piece whose weight nobody knows (7 bananas, a bag of tortillas). The
 * planner cannot tell how much of a recipe they cover, so it takes them as
 * enough, or as none for meat. Each can be given the weight of one, marked
 * always on hand, or skipped.
 */
export function NoAmountCheck() {
  const { data: pantry = [] } = useInventoryItems('pantry')
  const { data: fridge = [] } = useInventoryItems('fridge')
  const { data: freezer = [] } = useInventoryItems('freezer')
  const { data: basics = [] } = useAlwaysOnHand()
  const { data: prices = [] } = useFoodPrices()
  const addBasics = useAddAlwaysOnHand()
  const update = useUpdateInventoryItem()
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [weights, setWeights] = useState<Record<string, string>>({})

  const gramsEach = gramsEachFromPrices(prices)
  const unmeasured = [...fridge, ...freezer, ...pantry].filter((item: InventoryItem) =>
    item.quantity_remaining > 0 &&
    !item.is_leftover && !item.is_ready_meal && !item.eat_as_is &&
    itemGrams(item, gramsEach) === null &&
    !basicCovering(basics, item.food_name) &&
    !skipped.has(item.id),
  )

  if (unmeasured.length === 0) return null

  function saveWeight(item: InventoryItem) {
    const grams = Number(weights[item.id])
    if (!(grams > 0)) return
    update.mutate({ id: item.id, updates: { unit_size: grams, unit_size_unit: 'g' } })
  }

  return (
    <div className="mt-3 rounded-[--radius-card] border border-amber-400/50 p-3" data-testid="no-amount-check">
      <p className="text-sm font-semibold text-text">
        {unmeasured.length} thing{unmeasured.length === 1 ? ' has' : 's have'} no weight
      </p>
      <p className="text-xs text-text/60 mb-2">
        These are counted by the piece and nobody has said what one weighs, so the planner can&apos;t tell how
        much of a recipe they cover. It takes them as enough, except meat, which it takes as none. Give the weight
        of one, mark it always on hand, or skip it.
      </p>
      <ul className="flex flex-col divide-y divide-accent/20">
        {unmeasured.map(item => (
          <li key={item.id} className="flex items-center gap-2 flex-wrap py-1.5">
            <span className="text-sm text-text flex-1 min-w-[8rem]">
              {item.food_name}
              <span className="text-xs text-text/50"> · {Number(item.quantity_remaining)} in the {item.storage_location}</span>
              {categorizeFoodName(item.food_name) === 'Meat & Seafood' && <span className="text-xs text-amber-700 dark:text-amber-400"> · counted as none</span>}
            </span>
            <input
              type="number"
              inputMode="decimal"
              min={1}
              value={weights[item.id] ?? ''}
              onChange={e => setWeights(current => ({ ...current, [item.id]: e.target.value }))}
              onKeyDown={e => { if (e.key === 'Enter') saveWeight(item) }}
              placeholder="g each"
              aria-label={`What one ${item.food_name} weighs, in grams`}
              className={fieldStyle}
            />
            <button type="button" className={buttonStyle} disabled={!(Number(weights[item.id]) > 0) || update.isPending} onClick={() => saveWeight(item)}>
              Save
            </button>
            <button type="button" className={buttonStyle} disabled={addBasics.isPending} onClick={() => addBasics.mutate({ names: [item.food_name], existing: basics })}>
              Always on hand
            </button>
            <button type="button" className={buttonStyle} onClick={() => setSkipped(current => new Set(current).add(item.id))}>
              Skip
            </button>
          </li>
        ))}
      </ul>
      {(update.isError || addBasics.isError) && <p className="text-xs text-red-600 mt-1">Could not save. Try again.</p>}
    </div>
  )
}
