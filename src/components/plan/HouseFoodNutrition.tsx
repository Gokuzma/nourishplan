import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useInventoryItems } from '../../hooks/useInventory'
import type { MealItem } from '../../types/database'
import type { MemberPortion } from '../../hooks/useNutritionGaps'
import { linkStyle, servingsInHouse } from '../../utils/houseFood'
import { isSharedHouseItem } from '../../utils/planPortions'
import { shareMark } from '../../utils/portionShares'
import { memberServingsSet } from '../../utils/planPortions'
import { guestsText } from '../../utils/guests'
import { useWeekSides } from './weekSides'

interface HouseFoodNutritionProps {
  /** The meal's one item: a food from the house, its values per serving. */
  item: MealItem
  name: string
  /** The planned meal, so the amount used can be set on it, and how many servings the plan has for it. */
  slot?: { id: string; meal_id: string | null; cook_servings?: number | null; cook_servings_meal_id?: string | null; member_servings?: unknown; member_servings_meal_id?: string | null } | null
  plannedServings?: number
  /** Who is down to have it and how many servings each: each changed here, the plan's total following. */
  eaters?: MemberPortion[]
}


const amount = (value: number) => `${Math.round(value * 10) / 10} g`

/** What one serving of a planned food from the house has. */
export function HouseFoodNutritionCard({ item, name, slot, plannedServings, eaters }: HouseFoodNutritionProps) {
  const queryClient = useQueryClient()
  const { data: inventoryItems } = useInventoryItems()
  const inventoryId = item.item_id?.replace('ready:', '')
  const source = (inventoryItems ?? []).find(inventoryItem => inventoryItem.id === inventoryId)
  // Shared out of (a box, a can, a leftover pack): each person's share of what is used, "⅖"
  const shared = !!source && isSharedHouseItem(source)
  // People from outside the household having it too: their servings are part of what is used
  const guests = useWeekSides()?.guestsBySlotId?.get(slot?.id ?? '')
  const eatersTotal = (eaters ?? []).reduce((sum, eater) => sum + eater.servings, guests?.servings ?? 0)
  const liquid = source?.unit === 'ml' || source?.unit === 'L' || source?.unit_size_unit === 'ml'
  const servingSize = source?.serving_grams != null ? `${Math.round(source.serving_grams)} ${liquid ? 'ml' : 'g'}` : null

  // The servings used at this meal, set by hand like a recipe's servings: Close the day takes out that much
  const servingsSet = slot && Number(slot.cook_servings) > 0 && !!slot.meal_id && slot.cook_servings_meal_id === slot.meal_id ? Number(slot.cook_servings) : null
  const planned = Math.round((eaters ? eatersTotal : plannedServings ?? 0) * 100) / 100
  const using = servingsSet ?? planned
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const allOfIt = servingsInHouse(source)
  async function save(next: number | null) {
    const updates = next === null ? { cook_servings: null, cook_servings_meal_id: null } : { cook_servings: next, cook_servings_meal_id: slot?.meal_id ?? null }
    if (await saveSlot(updates)) setEditing(false)
  }
  async function saveSlot(updates: Record<string, unknown>): Promise<boolean> {
    if (!slot) return false
    setSaving(true)
    setFailed(false)
    const { error } = await supabase.from('meal_plan_slots').update(updates).eq('id', slot.id)
    setSaving(false)
    if (error) {
      setFailed(true)
      return false
    }
    queryClient.setQueriesData<{ id: string }[]>({ queryKey: ['meal-plan-slots'] }, rows =>
      Array.isArray(rows) ? rows.map(row => (row.id === slot.id ? { ...row, ...updates } : row)) : rows,
    )
    queryClient.invalidateQueries({ queryKey: ['meal-plan-slots'] })
    return true
  }

  // One person's servings, set by hand: kept on the meal with everyone else's as they are,
  // and the amount used goes back to the total of everyone's
  const [editingPerson, setEditingPerson] = useState<string | null>(null)
  const [personText, setPersonText] = useState('')
  const sharesSet = (eaters ?? []).some(eater => eater.plannedServings !== undefined)
  async function savePerson(memberId: string, servings: number) {
    // Anyone set by hand before stays as set (someone at 0 is no longer listed)
    const kept: Record<string, number> = slot ? Object.fromEntries(memberServingsSet(slot)) : {}
    for (const eater of eaters ?? []) kept[eater.memberId] = eater.memberId === memberId ? servings : eater.servings
    const saved = await saveSlot({ member_servings: kept, member_servings_meal_id: slot?.meal_id ?? null, cook_servings: null, cook_servings_meal_id: null })
    if (saved) setEditingPerson(null)
  }
  async function resetPeople() {
    if (await saveSlot({ member_servings: null, member_servings_meal_id: null, cook_servings: null, cook_servings_meal_id: null })) setEditingPerson(null)
  }
  const personTyped = Number(personText)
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
      {slot?.meal_id && eaters && eaters.length > 0 && (
        <div data-testid="house-food-people" style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--rule-c)' }}>
          <div>Each person</div>
          {eaters.map(eater => (
            <div key={eater.memberId} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
              <span style={{ minWidth: 70 }}>{eater.memberName}</span>
              {editingPerson === eater.memberId ? (
                <>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step={0.5}
                    value={personText}
                    onChange={event => setPersonText(event.target.value)}
                    onKeyDown={event => { if (event.key === 'Enter' && personText !== '' && personTyped >= 0 && personTyped < 100) savePerson(eater.memberId, Math.round(personTyped * 100) / 100) }}
                    aria-label={`Servings for ${eater.memberName}`}
                    className="w-20 px-2 py-1 text-base rounded border border-accent/20 bg-transparent text-text"
                    autoFocus
                  />
                  <button type="button" className="btn btn-sm" disabled={saving || personText === '' || !(personTyped >= 0 && personTyped < 100)} onClick={() => savePerson(eater.memberId, Math.round(personTyped * 100) / 100)}>Save</button>
                  <button type="button" style={linkStyle} onClick={() => setEditingPerson(null)}>cancel</button>
                </>
              ) : (
                <>
                  <span className="tnum">
                    {shared && eatersTotal > 0 && `${shareMark(eater.servings / eatersTotal)} · `}
                    {servingsWord(Math.round(eater.servings * 100) / 100)}
                  </span>
                  {eater.plannedServings !== undefined && <span style={{ color: 'var(--tomato)' }}>(plan: {Math.round(eater.plannedServings * 100) / 100})</span>}
                  <button
                    type="button"
                    style={linkStyle}
                    onClick={() => { setPersonText(String(Math.round(eater.servings * 100) / 100)); setEditingPerson(eater.memberId) }}
                    aria-label={`Change ${eater.memberName}'s servings`}
                  >
                    change
                  </button>
                </>
              )}
            </div>
          ))}
          {guests && (
            <div data-testid="house-food-guests" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
              <span style={{ minWidth: 70 }}>Guests: {guestsText(guests)}</span>
              <span className="tnum">{shared && eatersTotal > 0 && `${shareMark(guests.servings / eatersTotal)} · `}{servingsWord(Math.round(guests.servings * 100) / 100)}</span>
            </div>
          )}
          {sharesSet && (
            <div style={{ color: 'var(--ink-soft)', marginTop: 2 }}>
              <button type="button" style={linkStyle} disabled={saving} onClick={resetPeople}>back to the plan's portions</button>
            </div>
          )}
        </div>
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
export function HouseFoodNutrition({ item, name, slot, plannedServings, eaters }: HouseFoodNutritionProps) {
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
      {open && <HouseFoodNutritionCard item={item} name={name} slot={slot} plannedServings={plannedServings} eaters={eaters} />}
    </>
  )
}
