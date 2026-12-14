import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useInventoryItems } from '../../hooks/useInventory'
import type { MealItem } from '../../types/database'

interface HouseFoodNutritionProps {
  /** The meal's one item: a food from the house, its values per serving. */
  item: MealItem
  name: string
  /** The planned meal, so the amount used can be set on it, and how many servings the plan has for it. */
  slot?: { id: string; meal_id: string | null; cook_servings?: number | null; cook_servings_meal_id?: string | null } | null
  plannedServings?: number
}

const linkStyle = { background: 'none', border: 0, padding: 0, color: 'inherit', font: 'inherit', cursor: 'pointer', textDecoration: 'underline' } as const

const amount = (value: number) => `${Math.round(value * 10) / 10} g`

/** What one serving of a planned food from the house has. */
export function HouseFoodNutritionCard({ item, name, slot, plannedServings }: HouseFoodNutritionProps) {
  const queryClient = useQueryClient()
  const { data: inventoryItems } = useInventoryItems()
  const inventoryId = item.item_id?.replace('ready:', '')
  const source = (inventoryItems ?? []).find(inventoryItem => inventoryItem.id === inventoryId)
  const liquid = source?.unit === 'ml' || source?.unit === 'L' || source?.unit_size_unit === 'ml'
  const servingSize = source?.serving_grams != null ? `${Math.round(source.serving_grams)} ${liquid ? 'ml' : 'g'}` : null

  // The servings used at this meal, set by hand like a recipe's servings: Close the day takes out that much
  const servingsSet = slot && Number(slot.cook_servings) > 0 && !!slot.meal_id && slot.cook_servings_meal_id === slot.meal_id ? Number(slot.cook_servings) : null
  const planned = Math.round((plannedServings ?? 0) * 100) / 100
  const using = servingsSet ?? planned
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  // Everything in the house of it, in servings
  const remaining = Number(source?.quantity_remaining ?? 0)
  const allServings = !source || !(remaining > 0) ? null
    : source.unit === 'units'
      ? remaining * (Number(source.servings_per_unit) > 0 ? Number(source.servings_per_unit) : 1)
      : Number(source.serving_grams) > 0
        ? remaining * (source.unit === 'kg' || source.unit === 'L' ? 1000 : source.unit === 'g' || source.unit === 'ml' ? 1 : 0) / Number(source.serving_grams)
        : null
  const allOfIt = allServings != null && allServings > 0 ? Math.round(allServings * 100) / 100 : null
  async function save(next: number | null) {
    if (!slot) return
    setSaving(true)
    setFailed(false)
    const updates = next === null ? { cook_servings: null, cook_servings_meal_id: null } : { cook_servings: next, cook_servings_meal_id: slot.meal_id }
    const { error } = await supabase.from('meal_plan_slots').update(updates).eq('id', slot.id)
    setSaving(false)
    if (error) {
      setFailed(true)
      return
    }
    queryClient.setQueriesData<{ id: string }[]>({ queryKey: ['meal-plan-slots'] }, rows =>
      Array.isArray(rows) ? rows.map(row => (row.id === slot.id ? { ...row, ...updates } : row)) : rows,
    )
    setEditing(false)
    queryClient.invalidateQueries({ queryKey: ['meal-plan-slots'] })
  }
  const typed = Number(text)
  const servingsWord = (count: number) => `${count} serving${count === 1 ? '' : 's'}`

  return (
    <div
      data-testid="house-food-nutrition"
      style={{ marginTop: 6, padding: '8px 10px', border: '1px solid var(--rule-c)', background: 'var(--paper-2)', fontSize: 12, lineHeight: 1.5, textAlign: 'left' }}
    >
      <div className="serif" style={{ fontSize: 13 }}>{source?.brand ? `${source.brand} ` : ''}{name}</div>
      <div style={{ color: 'var(--ink-soft)' }}>
        One serving{servingSize ? ` (${servingSize})` : ''}{source?.nutrition_source === 'estimate' ? ', estimate' : ''}
      </div>
      {item.calories_per_100g > 0 ? (
        <div className="tnum">
          <div>Calories {Math.round(item.calories_per_100g)}</div>
          <div>Protein {amount(item.protein_per_100g)}</div>
          <div>Carbs {amount(item.carbs_per_100g)}</div>
          <div>Fat {amount(item.fat_per_100g)}</div>
        </div>
      ) : (
        <div>No nutrition saved for this food yet. Add it on the item in the Inventory.</div>
      )}
      {slot?.meal_id && (
        <div data-testid="house-food-amount" style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--rule-c)' }}>
          <div>
            Using {servingsWord(using)}
            {servingsSet !== null && <span style={{ color: 'var(--tomato)' }}> set by hand (the plan has {planned})</span>}
          </div>
          {editing ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
              <input
                type="number"
                inputMode="decimal"
                min={0.5}
                step={0.5}
                value={text}
                onChange={event => setText(event.target.value)}
                aria-label="Servings to use"
                className="w-20 px-2 py-1 text-sm rounded border border-accent/20 bg-transparent text-text"
              />
              <span>servings</span>
              <button type="button" className="btn btn-sm" disabled={saving || !(typed > 0 && typed < 1000)} onClick={() => save(Math.round(typed * 100) / 100)}>Save</button>
              {allOfIt !== null && allOfIt < 1000 && (
                <button type="button" style={linkStyle} disabled={saving} onClick={() => save(allOfIt)} data-testid="house-food-all">
                  all of it ({servingsWord(allOfIt)})
                </button>
              )}
              <button type="button" style={linkStyle} onClick={() => setEditing(false)}>cancel</button>
            </div>
          ) : (
            <div style={{ color: 'var(--ink-soft)' }}>
              <button type="button" style={linkStyle} onClick={() => { setText(String(using || 1)); setEditing(true) }} data-testid="house-food-change">
                change amount
              </button>
              {servingsSet !== null && (
                <>
                  {' · '}
                  <button type="button" style={linkStyle} disabled={saving} onClick={() => save(null)}>back to the plan's {planned}</button>
                </>
              )}
              {' '}For this meal only; Close the day takes out this much.
            </div>
          )}
          {failed && <div role="alert" style={{ color: 'var(--tomato)' }}>That could not be saved. Try again.</div>}
        </div>
      )}
    </div>
  )
}

/**
 * "view nutrition" on a planned food from the house (a ready meal or a snack),
 * where a recipe has "view recipe": opens the card of what one serving has.
 */
export function HouseFoodNutrition({ item, name, slot, plannedServings }: HouseFoodNutritionProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={`View nutrition for ${name}`}
        style={{ marginLeft: 8, background: 'none', border: 0, padding: 0, color: 'var(--ink-dim)', font: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
      >
        {open ? 'hide nutrition' : 'view nutrition'}
      </button>
      {open && <HouseFoodNutritionCard item={item} name={name} slot={slot} plannedServings={plannedServings} />}
    </>
  )
}
