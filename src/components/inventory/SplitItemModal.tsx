import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useHousehold } from '../../hooks/useHousehold'
import { queryKeys } from '../../lib/queryKeys'
import type { InventoryItem, StorageLocation } from '../../types/database'
import { ModalCloseButton } from '../ModalCloseButton'

interface SplitItemModalProps {
  item: InventoryItem
  onClose: () => void
}

interface Part {
  name: string
  amount: string
  place: StorageLocation
}

const PLACES: { label: string; value: StorageLocation }[] = [
  { label: 'Fridge', value: 'fridge' },
  { label: 'Freezer', value: 'freezer' },
  { label: 'Pantry', value: 'pantry' },
]

const round2 = (value: number) => Math.round(value * 100) / 100

/**
 * Splits one inventory item into several: portions of the same food kept in
 * different places (half the chicken in the freezer), or a pack that holds
 * different foods (sliced chicken, turkey and ham). Each part becomes its own
 * item with its own name, amount and place. A part keeping the item's name
 * keeps its nutrition; a renamed part gets its own. What was paid is shared
 * between the parts by amount, and a saved price for the pack is carried to
 * each new name. A part left without an amount is skipped. Portaled to body.
 */
export function SplitItemModal({ item, onClose }: SplitItemModalProps) {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const half = round2(Number(item.quantity_remaining) / 2)
  const [parts, setParts] = useState<Part[]>([
    { name: item.food_name, amount: String(half), place: item.storage_location },
    { name: item.food_name, amount: String(round2(Number(item.quantity_remaining) - half)), place: item.storage_location },
  ])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const filled = parts.filter(part => Number(part.amount) > 0)
  const sameFood = (name: string) => name.trim().toLowerCase() === item.food_name.trim().toLowerCase()
  const valid = filled.length >= 2 && filled.every(part => part.name.trim() !== '' && Number(part.amount) > 0)
  const total = round2(filled.reduce((sum, part) => sum + (Number(part.amount) || 0), 0))
  const setPart = (index: number, next: Partial<Part>) =>
    setParts(current => current.map((part, position) => (position === index ? { ...part, ...next } : part)))

  async function split() {
    if (!valid || !householdId || !session) return
    setSaving(true)
    setError(null)
    const rows = filled.map(part => ({
      household_id: householdId,
      added_by: session.user.id,
      food_name: part.name.trim(),
      brand: item.brand,
      quantity_remaining: Number(part.amount),
      unit: item.unit,
      unit_size: item.unit_size ?? null,
      unit_size_unit: item.unit_size_unit ?? null,
      storage_location: part.place,
      // The same food keeps what is known about it
      ...(sameFood(part.name) ? {
        food_id: item.food_id,
        serving_grams: item.serving_grams,
        serving_description: item.serving_description,
        serving_unit: item.serving_unit,
        serving_calories: item.serving_calories,
        serving_protein_g: item.serving_protein_g,
        serving_carbs_g: item.serving_carbs_g,
        serving_fat_g: item.serving_fat_g,
        serving_fiber_g: item.serving_fiber_g,
        serving_sugar_g: item.serving_sugar_g,
        serving_sodium_mg: item.serving_sodium_mg,
        serving_micronutrients: item.serving_micronutrients ?? {},
        nutrition_source: item.nutrition_source,
        servings_per_unit: item.servings_per_unit,
        piece_grams: item.piece_grams,
      } : {}),
      is_opened: item.is_opened,
      purchased_at: item.purchased_at,
      expires_at: item.expires_at,
      eat_as_is: item.eat_as_is ?? false,
      // What was paid for the pack, shared by amount
      purchase_price: item.purchase_price != null && total > 0 ? round2((item.purchase_price * Number(part.amount)) / total) : null,
    }))
    const { error: insertError } = await supabase.from('inventory_items').insert(rows)
    if (insertError) {
      setSaving(false)
      setError('The parts could not be saved. Nothing was changed.')
      return
    }
    const { error: removeError } = await supabase
      .from('inventory_items')
      .update({ removed_at: new Date().toISOString(), removed_reason: 'merged' })
      .eq('id', item.id)
    // A price saved for the pack is carried to each part's name, so recipes that use a part are costed
    const { data: packPrices } = await supabase
      .from('food_prices')
      .select('*')
      .eq('household_id', householdId)
      .ilike('food_name', item.food_name.replace(/[%_\\]/g, match => `\\${match}`))
      .limit(1)
    const packPrice = packPrices?.[0]
    if (packPrice) {
      for (const part of filled.filter(part => !sameFood(part.name))) {
        const name = part.name.trim()
        const { id: _id, created_at: _created, updated_at: _updated, ...rest } = packPrice
        // Already priced under that name at that store: left as it is
        await supabase.from('food_prices').insert({ ...rest, food_name: name, food_id: `name:${name.toLowerCase()}` })
      }
    }
    queryClient.invalidateQueries({ queryKey: ['inventory', householdId] })
    queryClient.invalidateQueries({ queryKey: queryKeys.foodPrices.list(householdId) })
    setSaving(false)
    if (removeError) {
      setError('The parts were added, but the original could not be removed. Remove it by hand.')
      return
    }
    onClose()
  }

  const fieldStyle = { background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-label={`Split ${item.food_name}`}>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-md max-h-[85vh] flex flex-col">
        <div className="p-4 border-b border-accent/20">
          <ModalCloseButton onClose={onClose} />
          <h3 className="font-semibold text-text font-sans">Split {item.food_name}</h3>
          <p className="text-xs text-text/60 font-sans mt-1">
            Into portions kept in different places, or a pack with different foods in it (rename each part). You have {round2(Number(item.quantity_remaining))} {item.unit} to share out; a part left at 0 is skipped.
          </p>
        </div>
        <div className="overflow-y-auto flex-1 p-4 flex flex-col gap-2">
          {parts.map((part, index) => (
            <div key={index} className="flex items-center gap-2">
              <input
                type="text"
                value={part.name}
                onChange={event => setPart(index, { name: event.target.value })}
                placeholder={`Part ${index + 1}, e.g. Sliced Turkey`}
                aria-label={`Name of part ${index + 1}`}
                maxLength={120}
                className="flex-1 min-w-0"
                style={fieldStyle}
              />
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={part.amount}
                onChange={event => setPart(index, { amount: event.target.value })}
                aria-label={`Amount of part ${index + 1}`}
                className="w-[84px] mono tnum"
                style={fieldStyle}
              />
              <span className="mono" style={{ fontSize: 11, color: 'var(--ink-dim)' }}>{item.unit}</span>
              <select
                value={part.place}
                onChange={event => setPart(index, { place: event.target.value as StorageLocation })}
                aria-label={`Where part ${index + 1} goes`}
                style={fieldStyle}
              >
                {PLACES.map(place => <option key={place.value} value={place.value}>{place.label}</option>)}
              </select>
            </div>
          ))}
          <button type="button" className="text-xs text-text/60 underline self-start" onClick={() => setParts(current => [...current, { name: item.food_name, amount: '', place: item.storage_location }])}>
            + another part
          </button>
          <p className="text-xs font-sans" style={{ color: Math.abs(total - Number(item.quantity_remaining)) > 0.01 ? 'var(--tomato)' : 'var(--ink-soft)' }}>
            The parts add up to {total} {item.unit}
            {Math.abs(total - Number(item.quantity_remaining)) > 0.01 ? `, not the ${round2(Number(item.quantity_remaining))} ${item.unit} you have. That is fine if it is what is there.` : '.'}
          </p>
          <p className="text-xs text-text/50 font-sans">
            The brand, dates and what was paid carry over (the price shared by amount). A part keeping the name keeps its nutrition; a renamed part needs its own, added by editing it.
          </p>
          {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 p-3 border-t border-accent/20">
          <button type="button" onClick={onClose} disabled={saving} className="btn btn-sm">Cancel</button>
          <button type="button" onClick={split} disabled={!valid || saving} className="btn btn-primary btn-sm">
            {saving ? 'Splitting…' : `Split into ${filled.length}`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
