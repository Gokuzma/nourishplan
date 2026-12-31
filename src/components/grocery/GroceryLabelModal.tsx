import { useState } from 'react'
import type { CustomFood, GroceryItem } from '../../types/database'
import { ModalCloseButton } from '../ModalCloseButton'
import { LabelFields } from '../inventory/LabelFields'
import { NO_SERVING, servingTextFrom, microsTextFrom, typedLabel, labelPreviewRows, type LabelValues } from '../../utils/labelFields'
import type { PastLabel } from '../../hooks/usePastLabels'

export type GroceryLabel = LabelValues & { brand: string | null; unit_size: number | null; unit_size_unit: 'g' | 'ml' | null }

interface GroceryLabelModalProps {
  item: GroceryItem
  /** The label this food had in stock before, offered when the item has none of its own */
  pastLabel?: PastLabel | null
  /** Every label the house has had in stock, by name in lower case, to copy one from */
  labels?: Map<string, PastLabel>
  /** The house's own foods (My Foods), to copy one's nutrition from */
  ownFoods?: CustomFood[]
  /** Products the house buys (with a saved store price), offered to copy from by name */
  products?: string[]
  onSave: (label: GroceryLabel) => void
  onClose: () => void
}

const NO_LABEL: GroceryLabel = {
  brand: null, unit_size: null, unit_size_unit: null,
  serving_description: null, serving_unit: null, serving_grams: null, servings_per_unit: null,
  serving_calories: null, serving_protein_g: null, serving_carbs_g: null, serving_fat_g: null,
  serving_fiber_g: null, serving_sugar_g: null, serving_sodium_mg: null, serving_micronutrients: {},
}

// A list item's nutrition, as the package's label gives it: typed, read from a
// photo or a store's screenshot, or carried from the last time it was in stock.
// It goes into the stock with the item when the item is recorded as bought.
/** One of the house's own foods as a label: one serving of it, worked out from its figures per 100 g. */
function ownFoodLabel(food: CustomFood): PastLabel {
  const grams = Number(food.serving_grams) > 0 ? Number(food.serving_grams) : 100
  const per = (value: number | null | undefined) => (value == null ? null : Math.round((Number(value) * grams) / 100 * 10) / 10)
  return {
    name: food.name,
    label: {
      serving_description: food.serving_description,
      serving_unit: food.is_liquid ? 'ml' : 'g',
      serving_grams: grams,
      servings_per_unit: null,
      serving_calories: per(food.calories_per_100g),
      serving_protein_g: per(food.protein_per_100g),
      serving_carbs_g: per(food.carbs_per_100g),
      serving_fat_g: per(food.fat_per_100g),
      serving_fiber_g: per(food.fiber_per_100g),
      serving_sugar_g: per(food.sugar_per_100g),
      serving_sodium_mg: per(food.sodium_per_100g),
      serving_micronutrients: Object.fromEntries(Object.entries(food.micronutrients ?? {}).map(([key, value]) => [key, per(value) ?? 0])),
    },
    brand: food.brand ?? null,
    unit_size: null,
    unit_size_unit: null,
    unchecked: false,
    source: null,
  }
}

/** A food to copy nutrition from: its name, where it is from, and its label (null when none is saved). */
interface CopySource {
  name: string
  from: 'stock' | 'mine' | 'bought'
  label: PastLabel | null
}

export function GroceryLabelModal({ item, pastLabel, labels, ownFoods = [], products = [], onSave, onClose }: GroceryLabelModalProps) {
  const own = item.serving_calories != null
  const from = own ? item : pastLabel ? { ...pastLabel.label, brand: pastLabel.brand, unit_size: pastLabel.unit_size, unit_size_unit: pastLabel.unit_size_unit } : null
  const counted = item.unit === 'units' || item.unit == null
  const [brand, setBrand] = useState(from?.brand ?? '')
  const [packSize, setPackSize] = useState<number | ''>(from?.unit_size != null ? Number(from.unit_size) : '')
  const [packUnit, setPackUnit] = useState<'g' | 'ml'>(from?.unit_size_unit === 'ml' ? 'ml' : 'g')
  const [serving, setServing] = useState(() => (from ? servingTextFrom(from, from.serving_unit === 'ml' ? 'ml' : 'g', counted) : NO_SERVING))
  const [micros, setMicros] = useState<Record<string, string>>(() => (from ? microsTextFrom(from) : {}))

  const fields = typedLabel(serving, micros, { counted, packSize: packSize === '' ? null : packSize })
  const preview = labelPreviewRows(fields, packUnit)
  // An estimate carried from the stock, saved as it is, stays an estimate: it
  // is not kept on the item, and goes into the stock flagged as before
  const [firstFields] = useState(() => JSON.stringify(fields))
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null)
  const [copiedUnchecked, setCopiedUnchecked] = useState(false)
  const keptEstimate = !own && !copiedFrom && !!pastLabel?.unchecked && JSON.stringify(fields) === firstFields

  // Another food's label copied in, such as the chicken breast bought last time under another name
  const [copyText, setCopyText] = useState('')
  // Each typed word is found in the name, spaces and dashes aside ("multigrain" finds "Multi-grain")
  const bare = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '')
  const copyWords = copyText.trim().split(/\s+/).map(bare).filter(Boolean)
  // What the house has had in stock, its own foods, and the products it buys: one entry a name
  const [sources] = useState(() => {
    const byName = new Map<string, CopySource>()
    const ownByName = new Map(ownFoods.map(food => [food.name.trim().toLowerCase(), food]))
    for (const [name, past] of labels ?? []) byName.set(name, { name, from: 'stock', label: past })
    for (const food of ownFoods) {
      const key = food.name.trim().toLowerCase()
      if (!byName.has(key)) byName.set(key, { name: food.name, from: 'mine', label: ownFoodLabel(food) })
    }
    for (const product of products) {
      const key = product.trim().toLowerCase()
      if (byName.has(key)) {
        // A product bought is said to be one even when its label is from the stock or My Foods
        byName.set(key, { ...byName.get(key)!, from: 'bought' })
        continue
      }
      const own = ownByName.get(key)
      byName.set(key, { name: product, from: 'bought', label: labels?.get(key) ?? (own ? ownFoodLabel(own) : null) })
    }
    return [...byName.values()]
  })
  const copyMatches = copyWords.length === 0 ? [] : sources.filter(source => copyWords.every(word => bare(source.name).includes(word))).slice(0, 12)
  const FROM_TEXT = { stock: '', mine: ' · my food', bought: ' · bought' }
  function copyFrom(chosen: CopySource) {
    const past = chosen.label
    if (!past) return
    const name = chosen.name
    const source = { ...past.label, brand: past.brand }
    setBrand(past.brand ?? '')
    setPackSize(past.unit_size ?? '')
    setPackUnit(past.unit_size_unit === 'ml' ? 'ml' : 'g')
    setServing(servingTextFrom(source, source.serving_unit === 'ml' ? 'ml' : 'g', counted))
    setMicros(microsTextFrom(source))
    setCopiedFrom(name)
    setCopiedUnchecked(past.unchecked)
    setCopyText('')
  }

  function save() {
    if (keptEstimate) {
      onClose()
      return
    }
    onSave({
      ...fields,
      brand: brand.trim().slice(0, 80) || null,
      unit_size: packSize === '' || !(packSize > 0) ? null : packSize,
      unit_size_unit: packSize === '' || !(packSize > 0) ? null : packUnit,
    })
  }

  return (
    <>
      <div className="fixed inset-0 bg-black/40 z-50" onClick={onClose} aria-hidden="true" />
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
        <div className="bg-surface rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md max-h-[85vh] overflow-y-auto p-6 relative" role="dialog" aria-label={`Nutrition for ${item.food_name}`} data-testid="grocery-label-modal">
          <ModalCloseButton onClose={onClose} />
          <h2 className="text-lg font-bold text-text mb-1">Nutrition for {item.food_name}</h2>
          <p className="text-xs text-text/60 mb-4">
            Goes into the stock with the item when it is recorded as bought.
            {!own && pastLabel && (
              <span className="block mt-1" data-testid="label-from-stock">
                Filled in from the last {pastLabel.brand ? `${pastLabel.brand} ` : ''}{item.food_name} in stock{pastLabel.unchecked ? ' (an estimate, not the package)' : ''}. Check it is the same product.
              </span>
            )}
          </p>
          <div className="flex flex-col gap-4">
            {sources.length > 0 && (
              <div data-testid="copy-label">
                <label className="block">
                  <span className="block text-sm font-medium text-text/70 mb-1">Copy from something we have had, buy, or in My Foods</span>
                  <input type="text" value={copyText} maxLength={80} onChange={e => setCopyText(e.target.value)} placeholder="e.g. chicken" className="w-full rounded-[--radius-btn] border border-secondary bg-background px-3 py-2 text-sm text-text focus:outline-none focus:border-primary" />
                </label>
                {copyMatches.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {copyMatches.map(source => (
                      <button key={`${source.from}:${source.name}`} type="button" onClick={() => copyFrom(source)} disabled={!source.label} className="text-xs border border-accent/40 rounded-full px-2 py-1 disabled:opacity-50">
                        {source.name}{source.label?.brand ? ` · ${source.label.brand}` : ''}{FROM_TEXT[source.from]}{source.label ? '' : ' (no nutrition saved yet)'}
                      </button>
                    ))}
                  </div>
                )}
                {copyWords.length > 0 && copyMatches.length === 0 && <p className="text-xs text-text/50 mt-1">Nothing matches.</p>}
                {copiedFrom && <p className="text-xs text-text/60 mt-1" data-testid="copied-from">Copied from {copiedFrom}{copiedUnchecked ? ' (an estimate, not the package)' : ''}. Check it is the same product.</p>}
              </div>
            )}
            <label className="block">
              <span className="block text-sm font-medium text-text/70 mb-1">Brand (optional)</span>
              <input type="text" value={brand} maxLength={80} onChange={e => setBrand(e.target.value)} placeholder="e.g. No Name" className="w-full rounded-[--radius-btn] border border-secondary bg-background px-3 py-2 text-sm text-text focus:outline-none focus:border-primary" />
            </label>
            <div>
              <span className="block text-sm font-medium text-text/70 mb-1">Size of one package (optional)</span>
              <div className="flex gap-2">
                <input type="number" inputMode="decimal" min={0} step="any" value={packSize} onChange={e => setPackSize(e.target.value === '' ? '' : Number(e.target.value))} aria-label="Size of one package" placeholder="e.g. 900" className="flex-1 rounded-[--radius-btn] border border-secondary bg-background px-3 py-2 text-sm text-text focus:outline-none focus:border-primary" />
                <select value={packUnit} onChange={e => setPackUnit(e.target.value as 'g' | 'ml')} aria-label="Unit of the package size" className="rounded-[--radius-btn] border border-secondary bg-background px-3 py-2 text-sm text-text focus:outline-none focus:border-primary">
                  <option value="g">g</option>
                  <option value="ml">ml</option>
                </select>
              </div>
            </div>
            <LabelFields
              serving={serving}
              onServingChange={setServing}
              micros={micros}
              onMicrosChange={setMicros}
              counted={counted}
              packSize={packSize === '' ? null : packSize}
              servingGrams={fields.serving_grams}
              previewRows={preview}
              onRead={read => { if (!brand.trim() && read.brand) setBrand(read.brand) }}
            />
            <div className="flex items-center gap-3 pt-2">
              <button type="button" onClick={save} disabled={fields.serving_calories == null} className="flex-1 rounded-[--radius-btn] bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-50 transition-colors" data-testid="save-grocery-label">
                {keptEstimate ? 'Keep the estimate' : 'Save nutrition'}
              </button>
              {own && (
                <button type="button" onClick={() => onSave(NO_LABEL)} className="rounded-[--radius-btn] border border-secondary px-3 py-2.5 text-sm font-medium text-text/70 hover:text-text transition-colors">
                  Clear
                </button>
              )}
              <button type="button" onClick={onClose} className="text-sm text-text/50 hover:text-text transition-colors px-2 py-2.5">Cancel</button>
            </div>
            {fields.serving_calories == null && <p className="text-xs text-text/50">Calories per serving are needed to save.</p>}
          </div>
        </div>
      </div>
    </>
  )
}
