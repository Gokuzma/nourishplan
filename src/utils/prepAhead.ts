// What to prep tonight for the meals coming up: a recipe marked "prep the
// night before" (overnight oats), or a meal the planner filled as "make
// ahead". Tomorrow's are the ones to do; the day after's can be done in the
// same go.

import { slotLabel, slotRecipeId } from './slotStates'

export interface PrepSlot {
  id: string
  day_index: number
  slot_name: string
  meal_id: string | null
  fill_source: string | null
  leftover_of_day: number | null
  /** This meal is made the day before it is eaten (set on the plan). */
  make_day_before?: boolean
  /** The plan's day it is made on, when one was chosen (Monday for Wednesday's). */
  make_on_day?: number | null
  meals: { name: string; meal_items: { item_type: string; item_id: string }[] } | null
}

export interface PrepNotice {
  slotId: string
  recipeId: string
  meal: string
  /** "Thu breakfast" */
  when: string
  dayIndex: number
  /** How many times the plan makes the recipe for that meal. */
  scale: number
  /** True for tomorrow's meal (prep it tonight); false for the day after's (it can be done now too). */
  tonight: boolean
  /** 'make': the whole thing is made the evening before (that is its cook). 'start': something is started; the cooking stays with its day. */
  kind: 'make' | 'start'
  /** Made on a day chosen for it: 'today' on that day, 'late' on a later one while it is still not made. */
  chosenDay?: 'today' | 'late'
  /** That day's name ("Monday"), for a chosen day. */
  makeOn?: string
}

/** The day of the plan a meal is cooked on: a day chosen for it, the day before, or its own. */
export function makeDayOf(slot: { day_index: number; make_day_before?: boolean; make_on_day?: number | null }): number {
  if (slot.make_on_day != null && slot.make_on_day <= slot.day_index) return slot.make_on_day
  return slot.day_index - (slot.make_day_before ? 1 : 0)
}

/** "2026-12-22": the date of a day of the plan. */
export function planDate(weekStart: string, dayIndex: number): string {
  const date = new Date(weekStart + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + dayIndex)
  return date.toISOString().slice(0, 10)
}

/** "Monday": the weekday of a day of the plan. */
export function planWeekday(weekStart: string, dayIndex: number): string {
  const date = new Date(weekStart + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + dayIndex)
  return date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })
}

/** Days ahead that prep is offered: tomorrow, and the day after. */
export const PREP_DAYS_AHEAD = 2

/**
 * The meals of the next two days to prep on `fromDayIndex`'s evening, soonest
 * first. A meal that is leftovers of another is not prepped. `scaleBySlotId`
 * is how many times each slot's recipe is made (1 when not given).
 */
export function prepNotices(
  slots: PrepSlot[],
  prepAheadRecipeIds: Set<string>,
  fromDayIndex: number,
  weekStart: string,
  scaleBySlotId?: Map<string, number>,
  /** The recipes only started the evening before; the others marked are made then. */
  startOnlyRecipeIds?: Set<string>,
): PrepNotice[] {
  // A meal with a day chosen to make it shows from that day until it is eaten; the others the two days before
  const chosen = (slot: PrepSlot) => slot.make_on_day != null && slot.make_on_day < slot.day_index
  return slots
    .filter(slot => chosen(slot)
      ? slot.make_on_day! <= fromDayIndex && slot.day_index > fromDayIndex
      : slot.day_index > fromDayIndex && slot.day_index <= fromDayIndex + PREP_DAYS_AHEAD)
    .filter(slot => !!slot.meals && slot.fill_source !== 'leftover' && slot.leftover_of_day == null)
    .flatMap(slot => {
      const recipeId = slotRecipeId(slot)
      if (!recipeId) return []
      if (!prepAheadRecipeIds.has(recipeId) && slot.fill_source !== 'make_ahead' && !slot.make_day_before) return []
      return [{
        slotId: slot.id,
        recipeId,
        meal: slot.meals!.name,
        when: slotLabel(weekStart, slot.day_index, slot.slot_name),
        dayIndex: slot.day_index,
        scale: scaleBySlotId?.get(slot.id) ?? 1,
        tonight: chosen(slot) || slot.day_index === fromDayIndex + 1,
        kind: slot.fill_source !== 'make_ahead' && !slot.make_day_before && startOnlyRecipeIds?.has(recipeId) ? 'start' as const : 'make' as const,
        ...(chosen(slot) ? { chosenDay: slot.make_on_day === fromDayIndex ? 'today' as const : 'late' as const, makeOn: planWeekday(weekStart, slot.make_on_day!) } : {}),
      }]
    })
    .sort((a, b) => a.dayIndex - b.dayIndex)
}
