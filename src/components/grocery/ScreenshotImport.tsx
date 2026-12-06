import { useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { prepareReceiptImage, MAX_RECEIPT_PHOTOS } from '../../utils/receiptImage'
import { useAddManualGroceryItem } from '../../hooks/useAddManualGroceryItem'
import { useUpdateGroceryItem } from '../../hooks/useUpdateGroceryItem'
import { matchPlaceholder } from '../../utils/groceryPlaceholder'
import { useSaveHouseholdItemPrice, useSavePurchasedFoodPrice } from '../../hooks/useFoodPrices'
import { categorizeFoodName, isNonFoodCategory } from '../../utils/groceryGeneration'
import { SIZE_UNITS, missingForSavedFood, savedFoodPrice, sizeOfOne, type SizeUnit } from '../../utils/savedFood'
import { SuggestInput } from '../SuggestInput'

interface ScreenshotImportProps {
  listId?: string
  weekStart: string
  /** Names already on the list (lower case): those are not added again. */
  namesOnList: string[]
  knownStores: string[]
  /** Items jotted on the list by name: a product read that stands for one replaces it. */
  placeholders?: { id: string; listId: string; name: string }[]
  /** Opened for one placeholder: the button asks for a photo, and the product read replaces it. */
  forPlaceholder?: boolean
  /** Told once the items are added or replaced. */
  onDone?: () => void
}

interface Row {
  name: string
  /** The food in plain words, so recipes find its price ("lemon juice"). */
  plainName: string
  brand: string
  quantity: string
  unit: string
  gramsEach: string
  eachUnit: SizeUnit
  price: string
  /** The placeholder this product replaces; '' to add it as a new item. */
  replaces: string
}

const UNITS = ['g', 'kg', 'ml', 'L', 'units']

function numberOrNull(text: string): number | null {
  const value = Number(text)
  return text.trim() !== '' && Number.isFinite(value) && value > 0 ? value : null
}

/**
 * "Add from a screenshot": reads a cart screenshot (Instacart, a store's site)
 * into items, shows them to be checked and corrected, then puts them on the
 * list. An item with everything filled in is also remembered as a saved food.
 */
export function ScreenshotImport({ listId, weekStart, namesOnList, knownStores, placeholders = [], forPlaceholder = false, onDone }: ScreenshotImportProps) {
  const fileInput = useRef<HTMLInputElement>(null)
  const addManualItem = useAddManualGroceryItem()
  const updateItem = useUpdateGroceryItem()
  const saveHouseholdItemPrice = useSaveHouseholdItemPrice()
  const savePurchasedFoodPrice = useSavePurchasedFoodPrice()
  const [reading, setReading] = useState(false)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [store, setStore] = useState('')
  const [done, setDone] = useState<string | null>(null)

  async function handleFiles(files: File[]) {
    setError(null)
    setDone(null)
    if (files.length === 0) return
    if (files.length > MAX_RECEIPT_PHOTOS) {
      setError(`Pick up to ${MAX_RECEIPT_PHOTOS} screenshots at a time.`)
      return
    }
    setReading(true)
    try {
      const images = await Promise.all(files.map(prepareReceiptImage))
      const { data, error: fnError } = await supabase.functions.invoke('read-cart-screenshot', { body: { images } })
      if (fnError) throw fnError
      if (!data?.success) throw new Error(data?.error || 'Could not read that screenshot.')
      const items = data.items as { name: string; plain_name?: string | null; brand?: string | null; quantity: number | null; unit: string | null; grams_each: number | null; each_unit?: string | null; price: number | null }[]
      // Each placeholder is replaced once: by the product it best matches, or, opened
      // for one placeholder, by the first product read
      const taken = new Set<string>()
      setRows(items.map((item, index) => {
        const match = matchPlaceholder(`${item.name} ${item.plain_name ?? ''}`, placeholders.filter(p => !taken.has(p.id)))
          ?? (forPlaceholder && index === 0 && placeholders[0] && !taken.has(placeholders[0].id) ? placeholders[0] : null)
        if (match) taken.add(match.id)
        return { replaces: match?.id ?? '', ...readRow(item) }
      }))
      setStore(typeof data.store === 'string' ? data.store : '')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that screenshot. Try again.')
    } finally {
      setReading(false)
    }
  }

  function readRow(item: { name: string; plain_name?: string | null; brand?: string | null; quantity: number | null; unit: string | null; grams_each: number | null; each_unit?: string | null; price: number | null }): Omit<Row, 'replaces'> {
    return {
        name: item.name,
        plainName: item.plain_name ?? '',
        brand: item.brand ?? '',
        quantity: item.quantity != null ? String(item.quantity) : '',
        unit: item.unit ?? '',
        gramsEach: item.grams_each != null ? String(item.grams_each) : '',
        eachUnit: item.each_unit === 'ml' ? 'ml' : 'g',
        price: item.price != null ? String(item.price) : '',
    }
  }

  function updateRow(index: number, patch: Partial<Row>) {
    setRows(current => (current ?? []).map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }

  const isOnList = (name: string) => namesOnList.includes(name.trim().toLowerCase())
  const toAdd = (rows ?? []).filter(row => row.name.trim() !== '' && (row.replaces !== '' || !isOnList(row.name)))
  const replacing = toAdd.filter(row => row.replaces !== '').length

  function savedFoodInput(row: Row) {
    return {
      name: row.name.trim(),
      category: categorizeFoodName(row.name),
      quantity: numberOrNull(row.quantity),
      unit: row.unit || null,
      cost: numberOrNull(row.price),
      store: store.trim(),
      ...sizeOfOne(numberOrNull(row.gramsEach), row.eachUnit),
    }
  }

  async function handleAddAll() {
    setAdding(true)
    setError(null)
    try {
      let currentListId = listId
      for (const row of toAdd) {
        const item = savedFoodInput(row)
        const placeholder = placeholders.find(p => p.id === row.replaces)
        if (placeholder) {
          // The placeholder becomes the product, where it is on the list
          await updateItem.mutateAsync({
            id: placeholder.id,
            list_id: placeholder.listId,
            food_name: item.name,
            quantity: item.quantity,
            unit: item.unit,
            estimated_cost: item.cost,
            notes: item.store ? `Added by you · ${item.store}` : 'Added by you',
          })
        } else {
          const added = await addManualItem.mutateAsync({
            listId: currentListId,
            weekStart,
            name: item.name,
            pack: item.cost != null ? { quantity: item.quantity, unit: item.unit, cost: item.cost, store: item.store || null } : undefined,
          })
          currentListId = added.list_id
        }
        if (item.cost == null || missingForSavedFood(item).length > 0) continue
        if (isNonFoodCategory(item.category)) {
          const count = item.unit === 'units' && item.quantity ? item.quantity : 1
          saveHouseholdItemPrice.mutate({ name: item.name, store: item.store, costEach: item.cost / count })
        } else {
          const price = savedFoodPrice(item)
          if (price) {
            // Saved under the product's title, and under its plain name so recipes find the price
            const plainName = row.plainName.trim()
            const names = plainName && plainName.toLowerCase() !== item.name.toLowerCase() ? [item.name, plainName] : [item.name]
            for (const name of names) {
              await savePurchasedFoodPrice.mutateAsync({ name, store: item.store, packPrice: item.cost, sourceNote: `${item.name} (${price.packSize})`, brand: row.brand, ...price })
            }
          }
        }
      }
      const added = toAdd.length - replacing
      setDone([
        added > 0 ? `Added ${added} item${added === 1 ? '' : 's'} to the list.` : '',
        replacing > 0 ? `Replaced ${replacing} placeholder${replacing === 1 ? '' : 's'}.` : '',
      ].filter(Boolean).join(' '))
      setRows(null)
      onDone?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add those items. Try again.')
    } finally {
      setAdding(false)
    }
  }

  const fieldStyle = { background: 'transparent', border: '1px solid var(--rule-c)', padding: '5px 6px', fontSize: 13, color: 'var(--ink)' }

  return (
    <div className="mt-2" data-testid="screenshot-import">
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label="Screenshots of a cart"
        onChange={e => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          handleFiles(files)
        }}
      />
      {!rows && (
        <button type="button" onClick={() => fileInput.current?.click()} disabled={reading} className="btn btn-sm">
          {reading ? 'Reading it…' : forPlaceholder ? 'From a photo or screenshot' : 'Add from a screenshot'}
        </button>
      )}
      {done && <p className="mt-2" style={{ fontSize: 13 }} role="status">{done}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}

      {rows && (
        <div style={{ padding: 12, border: '1px dashed var(--rule-c)', background: 'var(--paper-2)' }}>
          <p className="eyebrow">From your screenshot</p>
          <p className="serif-italic mt-1" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
            Check each one before adding. The amount is the whole pack (40 units, 4 L). An item with a store, amount and price is also saved to your foods.
          </p>
          <label className="block mt-2">
            <span className="eyebrow">Store for all of these</span>
            <SuggestInput value={store} onValueChange={setStore} options={knownStores} maxLength={60} placeholder="e.g. Costco Instacart" aria-label="Store" className="w-full mt-1" style={fieldStyle} />
          </label>
          <ul className="mt-2">
            {rows.map((row, index) => {
              const onList = isOnList(row.name)
              const item = savedFoodInput(row)
              const missing = missingForSavedFood(item)
              const countUnit = row.unit === 'units'
              return (
                <li key={index} style={{ padding: '8px 0', borderTop: '1px dashed var(--rule-soft)', opacity: onList && row.replaces === '' ? 0.55 : 1 }}>
                  <div className="flex gap-2">
                    <input type="text" value={row.name} onChange={e => updateRow(index, { name: e.target.value })} maxLength={80} aria-label="Item name" className="flex-1 min-w-0" style={fieldStyle} />
                    <button type="button" onClick={() => setRows(current => (current ?? []).filter((_, i) => i !== index))} aria-label={`Leave out ${row.name}`} className="btn btn-sm">×</button>
                  </div>
                  <label className="flex items-center gap-2 mt-1">
                    <span style={{ fontSize: 12, color: 'var(--ink-soft)', whiteSpace: 'nowrap' }}>Brand</span>
                    <input type="text" value={row.brand} onChange={e => updateRow(index, { brand: e.target.value })} maxLength={60} aria-label="Brand" className="flex-1 min-w-0" style={fieldStyle} />
                  </label>
                  <label className="flex items-center gap-2 mt-1">
                    <span style={{ fontSize: 12, color: 'var(--ink-soft)', whiteSpace: 'nowrap' }}>In recipes as</span>
                    <input type="text" value={row.plainName} onChange={e => updateRow(index, { plainName: e.target.value })} maxLength={60} placeholder="e.g. lemon juice" aria-label="Plain name for recipes" className="flex-1 min-w-0" style={fieldStyle} />
                  </label>
                  <div className="grid gap-2 mt-1" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
                    <input type="number" inputMode="decimal" min={0} step="any" value={row.quantity} onChange={e => updateRow(index, { quantity: e.target.value })} placeholder="Amount" aria-label="Amount" className="w-full mono tnum" style={fieldStyle} />
                    <select value={row.unit} onChange={e => updateRow(index, { unit: e.target.value })} aria-label="Unit" className="w-full" style={fieldStyle}>
                      <option value="">unit</option>
                      {UNITS.map(unit => <option key={unit} value={unit}>{unit}</option>)}
                    </select>
                    <input type="number" inputMode="decimal" min={0} step="0.01" value={row.price} onChange={e => updateRow(index, { price: e.target.value })} placeholder="Price" aria-label="Price" className="w-full mono tnum" style={fieldStyle} />
                  </div>
                  {countUnit && (
                    <div className="flex items-center gap-2 mt-1">
                      <span style={{ fontSize: 12, color: 'var(--ink-soft)' }}>Size of one</span>
                      <input type="number" inputMode="decimal" min={0} step="any" value={row.gramsEach} onChange={e => updateRow(index, { gramsEach: e.target.value })} aria-label="Size of one" className="mono tnum" style={{ ...fieldStyle, width: 90 }} />
                      <select value={row.eachUnit} onChange={e => updateRow(index, { eachUnit: e.target.value as SizeUnit })} aria-label="Unit for the size of one" style={fieldStyle}>
                        {SIZE_UNITS.map(sizeUnit => <option key={sizeUnit} value={sizeUnit}>{sizeUnit}</option>)}
                      </select>
                    </div>
                  )}
                  {placeholders.length > 0 && (
                    <label className="flex items-center gap-2 mt-1">
                      <span style={{ fontSize: 12, color: 'var(--ink-soft)', whiteSpace: 'nowrap' }}>Replaces</span>
                      <select
                        value={row.replaces}
                        onChange={e => updateRow(index, { replaces: e.target.value })}
                        aria-label={`What ${row.name} replaces on the list`}
                        className="flex-1 min-w-0"
                        style={fieldStyle}
                        data-testid="screenshot-replaces"
                      >
                        <option value="">nothing: add it</option>
                        {placeholders
                          .filter(p => p.id === row.replaces || !rows.some(other => other.replaces === p.id))
                          .map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </label>
                  )}
                  <p style={{ fontSize: 11, marginTop: 3, color: onList || missing.length === 0 ? 'var(--ink-soft)' : 'var(--tomato)' }}>
                    {row.replaces === '' && onList
                      ? 'Already on the list: not added again.'
                      : missing.length === 0
                        ? 'Will be saved to your foods.'
                        : `On the list only. To save it too, add ${missing.join(', ')}.`}
                  </p>
                </li>
              )
            })}
          </ul>
          <div className="flex gap-2 mt-2">
            <button type="button" onClick={handleAddAll} disabled={adding || toAdd.length === 0} className="btn btn-primary btn-sm">
              {adding ? 'Adding…' : replacing === 0 ? `Add ${toAdd.length} to the list` : replacing === toAdd.length ? `Replace ${replacing}` : `Add ${toAdd.length - replacing}, replace ${replacing}`}
            </button>
            <button type="button" onClick={() => setRows(null)} disabled={adding} className="btn btn-sm">Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}
