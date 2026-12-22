// A side from the house's food (frozen perogies) cooked once for more than one
// meal: tomorrow's are made with tonight's and eaten as leftovers. The later
// side keeps the day it is cooked on (make_on_day). It only counts while the
// same food is still a side on that day; without it, the later one is cooked
// fresh on its own day again.

import type { SlotSide } from '../hooks/useSlotSides'

/** Leftovers keep about three days in the fridge: no side is cooked further ahead than that. */
export const COOK_TOGETHER_DAYS = 3

type Side = Pick<SlotSide, 'id' | 'day_index' | 'slot_name' | 'inventory_item_id' | 'make_on_day'>

interface TogetherSlot {
  id: string
  day_index: number
  slot_name: string
  meal_id: string | null
  leftover_of_day: number | null
  leftover_of_slot?: string | null
}

const isCookedEarlier = (side: Side) => !!side.inventory_item_id && side.make_on_day != null && side.make_on_day < side.day_index

/** The earlier side this one is cooked with; null when it is cooked fresh for its own meal. */
export function cookedWith<T extends Side>(side: Side, sides: T[]): T | null {
  if (!isCookedEarlier(side)) return null
  return sides.find(other =>
    other.id !== side.id && other.inventory_item_id === side.inventory_item_id
    && other.day_index === side.make_on_day && !isCookedEarlier(other)) ?? null
}

/** The later sides cooked together with this one, soonest first. */
export function cookedAlong<T extends Side>(side: Side, sides: T[]): T[] {
  return sides
    .filter(other => other.id !== side.id && cookedWith(other, sides)?.id === side.id)
    .sort((a, b) => a.day_index - b.day_index)
}

/**
 * The meals of the next days this side could be cooked for as well: those that
 * already have the same food, and those eating this meal's leftovers (which do
 * not have it yet: `side` is then null).
 */
export function togetherChoices<S extends Side, T extends TogetherSlot>(side: Side, sides: S[], slots: T[]): { slot: T; side: S | null }[] {
  if (!side.inventory_item_id || cookedWith(side, sides)) return []
  return slots
    .filter(slot => !!slot.meal_id && slot.day_index > side.day_index && slot.day_index <= side.day_index + COOK_TOGETHER_DAYS)
    .flatMap((slot): { slot: T; side: S | null }[] => {
      const same = sides.find(other => other.day_index === slot.day_index && other.slot_name === slot.slot_name && other.inventory_item_id === side.inventory_item_id)
      if (same) {
        const source = cookedWith(same, sides)
        // Cooked with another one already, or others are cooked with it
        if ((source && source.id !== side.id) || cookedAlong(same, sides).length > 0) return []
        return [{ slot, side: same }]
      }
      return slot.leftover_of_day === side.day_index && slot.leftover_of_slot === side.slot_name ? [{ slot, side: null }] : []
    })
    .sort((a, b) => a.slot.day_index - b.slot.day_index)
}

/** The earlier side this one could be cooked with instead of fresh: the nearest one of the same food. */
export function earlierChoice<T extends Side>(side: Side, sides: T[]): T | null {
  if (!side.inventory_item_id || cookedAlong(side, sides).length > 0) return null
  return sides
    .filter(other => other.id !== side.id && other.inventory_item_id === side.inventory_item_id && !cookedWith(other, sides)
      && other.day_index < side.day_index && other.day_index >= side.day_index - COOK_TOGETHER_DAYS)
    .sort((a, b) => b.day_index - a.day_index)[0] ?? null
}
