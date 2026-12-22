import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useInventoryItems } from '../../hooks/useInventory'
import { sidePeople, usePortionShares, useSlotSides, type SlotSide } from '../../hooks/useSlotSides'
import { linkStyle, servingsInHouse } from '../../utils/houseFood'
import { cookedAlong, cookedWith, earlierChoice, togetherChoices } from '../../utils/sidesTogether'
import { planWeekday } from '../../utils/prepAhead'
import { useHousehold } from '../../hooks/useHousehold'
import { useAuth } from '../../hooks/useAuth'
import { useWeekSides } from './weekSides'

interface SideAmountProps {
  side: SlotSide
  /** How many people have it at that meal. */
  people: number
  /** Who eats the meal it goes with. */
  eaterIds: string[]
}

const servingsWord = (count: number) => `${count} serving${count === 1 ? '' : 's'}`
const round = (value: number) => Math.round(value * 100) / 100

/** What a side is cooked with: the later meals made in the same go, or the earlier one it is leftovers of, in servings. */
function useCookedTogether(side: SlotSide, eaterIds: string[]) {
  const week = useWeekSides()
  const shares = usePortionShares()
  const { data: sides = [] } = useSlotSides(week?.planId === side.plan_id ? side.plan_id : undefined)
  const servingsOf = (of: SlotSide) => {
    const slot = week?.slots.find(candidate => candidate.day_index === of.day_index && candidate.slot_name === of.slot_name)
    const ids = of.id === side.id ? eaterIds : (slot && week?.eaterIdsBySlotId.get(slot.id)) ?? eaterIds
    return Number(of.servings_each) * Math.max(1, sidePeople(of, ids, shares))
  }
  const along = cookedAlong(side, sides)
  return {
    week,
    sides,
    source: cookedWith(side, sides),
    along,
    /** Everything cooked in one go with this side, its own meal's included. */
    inAll: round([side, ...along].reduce((sum, one) => sum + servingsOf(one), 0)),
    dayName: (dayIndex: number) => (week ? planWeekday(week.weekStart, dayIndex) : ''),
  }
}

/**
 * The name of something added to a meal from the house's food (fries with the
 * nuggets). Tapped, it says how much is used at that meal and lets it be
 * changed, or set to all of it, as a ready meal's amount is: Close the day
 * takes out that much. Anything else added to a meal is just its name.
 */
export function SideName({ side, eaterIds }: { side: SlotSide; /** Who eats the meal it goes with. */ eaterIds: string[] }) {
  const [open, setOpen] = useState(false)
  if (!side.inventory_item_id || !(Number(side.servings_each) > 0)) return <>{side.description}</>
  return <HouseSideName side={side} eaterIds={eaterIds} open={open} setOpen={setOpen} />
}

/** A side from the house's food: its name opens how much of it the meal uses. */
function HouseSideName({ side, eaterIds, open, setOpen }: { side: SlotSide; eaterIds: string[]; open: boolean; setOpen: (open: boolean) => void }) {
  const shares = usePortionShares()
  // The servings its eaters have between them: their shares when it goes by share, else a count of them
  const people = sidePeople(side, eaterIds, shares)
  const { source, along, inAll, dayName } = useCookedTogether(side, eaterIds)
  return (
    <>
      <button
        type="button"
        onClick={event => { event.stopPropagation(); setOpen(true) }}
        onPointerDown={event => event.stopPropagation()}
        aria-label={`View ${side.description}`}
        style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit', letterSpacing: 'inherit', lineHeight: 'inherit', textAlign: 'left', cursor: 'pointer', textDecoration: 'underline' }}
      >
        {side.description}
      </button>
      {source && <span data-testid="side-together"> · leftovers from {dayName(source.day_index)}</span>}
      {along.length > 0 && <span data-testid="side-together"> · cook {servingsWord(inAll)}, {along.map(one => dayName(one.day_index)).join(' and ')}'s too</span>}
      {open && createPortal(
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-label={side.description} data-testid="side-amount-dialog"
          // Inside a meal's card on the plan: taps here are not taps on the card
          onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-md max-h-[80vh] overflow-y-auto p-4">
            <div className="flex justify-end">
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="text-text/60 text-lg leading-none">×</button>
            </div>
            <SideAmount side={side} people={people} eaterIds={eaterIds} />
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

export function SideAmount({ side, people, eaterIds }: SideAmountProps) {
  const queryClient = useQueryClient()
  const { data: inventoryItems } = useInventoryItems()
  const source = (inventoryItems ?? []).find(item => item.id === side.inventory_item_id)
  const each = Number(side.servings_each)
  const having = Math.max(1, people)
  const using = round(each * having)
  const allOfIt = servingsInHouse(source)
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const typed = Number(text)

  // A total for the meal, shared by the people having it; what each has goes with it
  async function save(total: number) {
    const nextEach = total / having
    const ratio = nextEach / each
    const updates = {
      servings_each: Math.round(nextEach * 10000) / 10000,
      calories: Math.round(side.calories * ratio * 10) / 10,
      protein_g: Math.round(side.protein_g * ratio * 10) / 10,
      carbs_g: Math.round(side.carbs_g * ratio * 10) / 10,
      fat_g: Math.round(side.fat_g * ratio * 10) / 10,
    }
    setSaving(true)
    setFailed(false)
    const { error } = await supabase.from('slot_sides').update(updates).eq('id', side.id)
    setSaving(false)
    if (error) {
      setFailed(true)
      return
    }
    setEditing(false)
    queryClient.invalidateQueries({ queryKey: ['slot-sides'] })
  }

  return (
    <div data-testid="side-amount" style={{ fontSize: 13, lineHeight: 1.5 }}>
      <div className="serif" style={{ fontSize: 15 }}>{side.description}</div>
      <div>
        Using {servingsWord(using)}{having > 1 ? ` (${round(each)} ${side.by_share ? 'for a full portion' : 'each'})` : ''}
        {source && <span style={{ color: 'var(--ink-soft)' }}> · have {round(Number(source.quantity_remaining))} {source.unit}</span>}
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
            aria-label="Servings to use in all"
            className="w-20 px-2 py-1 text-sm rounded border border-accent/20 bg-transparent text-text"
          />
          <span>servings in all</span>
          <button type="button" className="btn btn-sm" disabled={saving || !(typed > 0 && typed < 1000)} onClick={() => save(round(typed))}>Save</button>
          {allOfIt !== null && (
            <button type="button" style={linkStyle} disabled={saving} onClick={() => save(allOfIt)} data-testid="side-amount-all">
              all of it ({servingsWord(allOfIt)})
            </button>
          )}
          <button type="button" style={linkStyle} onClick={() => setEditing(false)}>cancel</button>
        </div>
      ) : (
        <div style={{ color: 'var(--ink-soft)' }}>
          <button type="button" style={linkStyle} onClick={() => { setText(String(using)); setEditing(true) }} data-testid="side-amount-change">
            change amount
          </button>
          {' '}For this meal only; Close the day takes out this much.
        </div>
      )}
      <CookTogether side={side} eaterIds={eaterIds} />
      {failed && <div role="alert" style={{ color: 'var(--tomato)' }}>That could not be saved. Try again.</div>}
    </div>
  )
}

/**
 * Cooking a side once for more than one meal: on tonight's, a tick for each
 * later meal it can be made for too (the borscht's leftovers get the perogies
 * with them); on tomorrow's, a tick to cook it with tonight's. Unticked, each
 * is cooked fresh for its own meal.
 */
function CookTogether({ side, eaterIds }: { side: SlotSide; eaterIds: string[] }) {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const { week, sides, source, along, inAll, dayName } = useCookedTogether(side, eaterIds)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!week) return null
  const later = togetherChoices(side, sides, week.slots)
  const earlier = source ?? earlierChoice(side, sides)
  if (later.length === 0 && !earlier) return null

  async function run(write: () => PromiseLike<{ error: unknown }>) {
    setSaving(true)
    setFailed(false)
    const { error } = await write()
    await queryClient.invalidateQueries({ queryKey: ['slot-sides'] })
    setSaving(false)
    setFailed(!!error)
  }
  const cookOn = (id: string, day: number | null) => run(() => supabase.from('slot_sides').update({ make_on_day: day }).eq('id', id))
  // The later meal does not have it yet: it gets the same, cooked with this one
  const addTo = (slot: { day_index: number; slot_name: string }) => run(() => supabase.from('slot_sides').insert({
    household_id: membership!.household_id,
    plan_id: side.plan_id,
    day_index: slot.day_index,
    slot_name: slot.slot_name,
    description: side.description,
    calories: side.calories,
    protein_g: side.protein_g,
    carbs_g: side.carbs_g,
    fat_g: side.fat_g,
    inventory_item_id: side.inventory_item_id,
    servings_each: side.servings_each,
    by_share: side.by_share ?? false,
    not_for: side.not_for ?? [],
    make_on_day: side.day_index,
    created_by: session!.user.id,
  }))

  return (
    <div data-testid="cook-together" style={{ marginTop: 10 }}>
      {later.map(({ slot, side: theirs }) => {
        const ticked = !!theirs && along.some(one => one.id === theirs.id)
        return (
          <label key={slot.id} className="flex items-start gap-2 cursor-pointer py-1">
            <input
              type="checkbox"
              checked={ticked}
              disabled={saving}
              onChange={() => (theirs ? cookOn(theirs.id, ticked ? null : side.day_index) : addTo(slot))}
              style={{ marginTop: 3 }}
            />
            <span>Cook {dayName(slot.day_index)} {slot.slot_name.toLowerCase()}'s too{theirs || !slot.meals ? '' : `, to have with the ${slot.meals.name}`}</span>
          </label>
        )
      })}
      {earlier && (
        <label className="flex items-start gap-2 cursor-pointer py-1">
          <input
            type="checkbox"
            checked={!!source}
            disabled={saving}
            onChange={() => cookOn(side.id, source ? null : earlier.day_index)}
            style={{ marginTop: 3 }}
          />
          <span>Cooked with {dayName(earlier.day_index)} {earlier.slot_name.toLowerCase()}'s: this is leftovers</span>
        </label>
      )}
      {along.length > 0 && <div style={{ color: 'var(--ink-soft)' }}>Cook {servingsWord(inAll)} in all. Untick it to cook {along.length === 1 ? `${dayName(along[0].day_index)}'s` : 'them'} fresh; Close the day takes it all out on {dayName(side.day_index)}.</div>}
      {source && <div style={{ color: 'var(--ink-soft)' }}>It comes out of the inventory when {dayName(source.day_index)} is closed.</div>}
      {failed && <div role="alert" style={{ color: 'var(--tomato)' }}>That could not be saved. Try again.</div>}
    </div>
  )
}
