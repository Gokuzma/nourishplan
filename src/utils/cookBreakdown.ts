import { guestsText, type MealGuests, type SlotGuests } from './guests'
import { leftoverLink, plannerLeftoversOf, slotLabel, type StateSlot } from './slotStates'

type BreakdownSlot = StateSlot & { id: string; slot_order: number }

export interface PortionGroup {
  /** "Wed dinner" */
  label: string
  /** The slot these people eat at, and its meal: where a person's servings set by hand are kept. */
  slotId?: string
  mealId?: string | null
  /** Said in place of "Cooked for…" / "Leftovers to pack for…": a second meal prepped in the same go. */
  heading?: string
  /** The household's people, then the meal's guests as one entry. */
  people: { name: string; servings: number; isChild?: boolean; memberId?: string; plannedServings?: number; familyServing?: number | null; guests?: MealGuests }[]
}

const position = (slot: Pick<StateSlot, 'day_index' | 'slot_name'>) => `${slot.day_index}:${slot.slot_name}`

/** The later meals that eat the leftovers of the meal cooked at a slot. */
function leftoversOf<T extends BreakdownSlot>(slots: T[], cooked: T): T[] {
  const linked = slots.filter(slot => {
    const link = leftoverLink(slot)
    return link !== null && link.dayIndex === cooked.day_index && link.slotName === cooked.slot_name
  })
  const planned = plannerLeftoversOf(slots, cooked.day_index, cooked.slot_name, cooked.meal_id)
  return [...new Map([...linked, ...planned].map(slot => [slot.id, slot])).values()]
    .sort((a, b) => a.day_index - b.day_index || a.slot_order - b.slot_order)
}

const guestPeople = (guests: SlotGuests | undefined): PortionGroup['people'] =>
  guests ? [{ name: `Guests: ${guestsText(guests)}`, servings: guests.servings, guests }] : []

/**
 * Who one cook feeds: the meal it is cooked at first, then each meal that
 * eats its leftovers, with every person's servings. Asked for a leftovers
 * meal, it answers for the meal those leftovers were cooked at.
 */
export function cookBreakdown<T extends BreakdownSlot>(
  slot: T,
  slots: T[],
  eatersBySlotId: Map<string, { memberName: string; servings: number; isChild?: boolean; memberId?: string; plannedServings?: number; familyServing?: number | null }[]>,
  weekStart: string,
  guestsBySlotId: Map<string, SlotGuests> = new Map(),
): { cooked: T; groups: PortionGroup[] } {
  const link = leftoverLink(slot)
  const cooked =
    (link && slots.find(candidate => candidate.day_index === link.dayIndex && candidate.slot_name === link.slotName && candidate.meals))
    || slots.find(candidate => candidate.id !== slot.id && leftoversOf(slots, candidate).some(fed => position(fed) === position(slot)))
    || slot
  const groups = [cooked, ...leftoversOf(slots, cooked)]
    .map(meal => ({
      label: slotLabel(weekStart, meal.day_index, meal.slot_name),
      slotId: meal.id,
      mealId: meal.meal_id,
      ...(meal.cooked_on ? { heading: `Leftovers for ${slotLabel(weekStart, meal.day_index, meal.slot_name)}` } : {}),
      people: [...(eatersBySlotId.get(meal.id) ?? []).map(eater => ({ name: eater.memberName, servings: eater.servings, isChild: eater.isChild, memberId: eater.memberId, plannedServings: eater.plannedServings, familyServing: eater.familyServing })), ...guestPeople(guestsBySlotId.get(meal.id))],
    }))
    .filter(group => group.people.length > 0)
  return { cooked, groups }
}
