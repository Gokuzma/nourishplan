// Slot states set by hand on the Plan page:
//   open     — "decide on the day": holds a meal's place with no recipe
//   leftover — eats the leftovers of an earlier slot of the same week, or of a
//              meal of the week before (cooked_on), which is cooked already
// Both are locked so Generate Plan leaves them where they are.

const SLOT_ORDER = ['Breakfast', 'Lunch', 'Dinner', 'Snacks']

/** Leftovers keep for this many days (the planner's own leftover rule). */
export const LEFTOVER_MAX_DAYS = 3

export interface StateSlot {
  day_index: number
  slot_name: string
  meal_id: string | null
  fill_source: string | null
  is_placeholder: boolean
  leftover_of_day: number | null
  leftover_of_slot: string | null
  /** Leftovers of a meal cooked before this week: the date it was cooked. */
  cooked_on?: string | null
  meals: { name: string } | null
}

/** What a meal left open should give one person: the slot's share of their daily targets. */
export interface SlotTarget {
  memberId: string
  memberName: string
  calories: number | null
  protein: number | null
  carbs: number | null
  fat: number | null
}

/** Values the Plan page works out for a slot and shows on its card. They are not stored. */
export interface SlotDisplay {
  /** How many times the slot's recipe has to be made for the people eating it. */
  cook_scale?: number
  /** Later meals that eat this meal's leftovers ("Tue lunch"). */
  leftover_for?: string[]
  /** For a meal left open: what it should give each person eating it. */
  open_targets?: SlotTarget[]
}

export interface LeftoverSource {
  dayIndex: number
  slotName: string
  /** null when nothing is planned there yet: the link follows whatever is chosen. */
  mealName: string | null
}

/** Lunch and dinner can carry each other's leftovers; breakfast and snacks only their own kind. */
function mealKind(slotName: string): string {
  return slotName === 'Lunch' || slotName === 'Dinner' ? 'main' : slotName
}

function timeIndex(dayIndex: number, slotName: string): number {
  return dayIndex * SLOT_ORDER.length + SLOT_ORDER.indexOf(slotName)
}

/** The recipe a slot's meal was planned from, or null (a ready meal or a hand-built meal has none). */
export function slotRecipeId(slot: { meals: { meal_items: { item_type: string; item_id: string }[] } | null } | null | undefined): string | null {
  return slot?.meals?.meal_items.find(item => item.item_type === 'recipe')?.item_id ?? null
}

export function isOpenSlot(slot: Pick<StateSlot, 'is_placeholder' | 'meal_id'> | null | undefined): boolean {
  return !!slot?.is_placeholder && !slot.meal_id
}

/** A planned meal cooked at its own slot: not the leftovers of another meal, not a ready meal from inventory. */
export function isCookedSlot(slot: Pick<StateSlot, 'meal_id' | 'fill_source' | 'leftover_of_day' | 'meals'> | null | undefined): boolean {
  return !!slot?.meal_id && !!slot.meals && slot.fill_source !== 'leftover' && slot.fill_source !== 'ready_meal' && slot.leftover_of_day == null
}

export function leftoverLink(slot: Pick<StateSlot, 'leftover_of_day' | 'leftover_of_slot'> | null | undefined): { dayIndex: number; slotName: string } | null {
  if (!slot || slot.leftover_of_day == null || !slot.leftover_of_slot) return null
  return { dayIndex: slot.leftover_of_day, slotName: slot.leftover_of_slot }
}

/**
 * The earlier meals of the week whose leftovers a slot could eat, latest
 * first: same kind of meal, at most LEFTOVER_MAX_DAYS back. A slot that is
 * itself leftovers, a ready meal or left open is not cooked, so it cannot be
 * a source.
 */
export function leftoverSources(slots: StateSlot[], dayIndex: number, slotName: string): LeftoverSource[] {
  if (!SLOT_ORDER.includes(slotName)) return []
  // A meal that already feeds later meals has to be cooked: it cannot become
  // leftovers itself, or the meals it feeds would be cooked nowhere.
  const feedsOthers = slots.some(slot => {
    const link = leftoverLink(slot)
    return link !== null && link.dayIndex === dayIndex && link.slotName === slotName
  })
  if (feedsOthers) return []
  const byPosition = new Map(slots.map(slot => [`${slot.day_index}:${slot.slot_name}`, slot]))
  const here = timeIndex(dayIndex, slotName)
  const sources: LeftoverSource[] = []
  for (let day = dayIndex; day >= Math.max(0, dayIndex - LEFTOVER_MAX_DAYS); day--) {
    for (const name of [...SLOT_ORDER].reverse()) {
      if (mealKind(name) !== mealKind(slotName) || timeIndex(day, name) >= here) continue
      const slot = byPosition.get(`${day}:${name}`)
      const notCooked = !!slot && (
        slot.is_placeholder || leftoverLink(slot) !== null ||
        slot.fill_source === 'leftover' || slot.fill_source === 'ready_meal'
      )
      if (notCooked) continue
      sources.push({ dayIndex: day, slotName: name, mealName: slot?.meal_id ? slot.meals?.name ?? null : null })
    }
  }
  return sources
}

/** A meal of the week before whose leftovers a slot could eat. */
export interface LastWeekSource {
  /** The date it was (or will be) cooked, YYYY-MM-DD. */
  cookedOn: string
  slotName: string
  mealId: string
  mealName: string
  /** The recipe it was cooked from; null for a hand-built meal. */
  recipeId: string | null
}

/** The week before's plan, with the recipe of each meal. */
export interface LastWeekMeals {
  weekStart: string
  slots: (Omit<StateSlot, 'meals'> & { meals: { name: string; meal_items: { item_type: string; item_id: string }[] } | null })[]
}

/**
 * The same for the meals of the week before, for the first days of a week:
 * Sunday's dinner on Monday. Only meals that were cooked there, so an empty
 * slot is not offered.
 */
export function lastWeekLeftoverSources(
  slots: StateSlot[],
  lastWeek: LastWeekMeals | null | undefined,
  dayIndex: number,
  slotName: string,
): LastWeekSource[] {
  if (!lastWeek || !SLOT_ORDER.includes(slotName)) return []
  const feedsOthers = slots.some(slot => {
    const link = leftoverLink(slot)
    return link !== null && link.dayIndex === dayIndex && link.slotName === slotName
  })
  if (feedsOthers) return []
  return lastWeek.slots
    .filter(slot => isCookedSlot(slot) && mealKind(slot.slot_name) === mealKind(slotName) && dayIndex + 7 - slot.day_index <= LEFTOVER_MAX_DAYS)
    .sort((a, b) => timeIndex(b.day_index, b.slot_name) - timeIndex(a.day_index, a.slot_name))
    .map(slot => ({
      cookedOn: slotDate(lastWeek.weekStart, slot.day_index),
      slotName: slot.slot_name,
      mealId: slot.meal_id!,
      mealName: slot.meals!.name,
      recipeId: slotRecipeId(slot),
    }))
}

function slotDate(weekStart: string, dayIndex: number): string {
  const date = new Date(weekStart + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + dayIndex)
  return date.toISOString().slice(0, 10)
}

/** "Mon dinner" for a slot of the week starting on weekStart (YYYY-MM-DD). */
export function slotLabel(weekStart: string, dayIndex: number, slotName: string): string {
  const date = new Date(weekStart + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + dayIndex)
  const day = date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
  return `${day} ${slotName.toLowerCase()}`
}

/**
 * The earlier meal that is the same recipe as this one, planned as a cook of
 * its own up to three days before: likely one batch that was never marked as
 * leftovers. Lunches and dinners only; eggs two mornings running are cooked twice.
 */
export function sameMealBefore<T extends StateSlot>(slots: T[], slot: T): T | null {
  if (mealKind(slot.slot_name) !== 'main' || !isCookedSlot(slot)) return null
  const earlier = slots.filter(other =>
    other.meal_id === slot.meal_id && isCookedSlot(other) && mealKind(other.slot_name) === 'main' &&
    timeIndex(other.day_index, other.slot_name) < timeIndex(slot.day_index, slot.slot_name) &&
    slot.day_index - other.day_index <= LEFTOVER_MAX_DAYS)
  return earlier.sort((a, b) => timeIndex(b.day_index, b.slot_name) - timeIndex(a.day_index, a.slot_name))[0] ?? null
}

/** Labels of the slots that eat the given slot's leftovers, in week order. */
export function leftoversFedBy(slots: StateSlot[], source: Pick<StateSlot, 'day_index' | 'slot_name'>, weekStart: string): string[] {
  return slots
    .filter(slot => {
      const link = leftoverLink(slot)
      return link !== null && link.dayIndex === source.day_index && link.slotName === source.slot_name
    })
    .sort((a, b) => timeIndex(a.day_index, a.slot_name) - timeIndex(b.day_index, b.slot_name))
    .map(slot => slotLabel(weekStart, slot.day_index, slot.slot_name))
}

/**
 * The planner's leftovers slots that eat the meal cooked at a slot: later
 * meals within the days leftovers keep, filled as leftovers with that same
 * meal. When the cooked meal is changed, these change with it.
 */
export function plannerLeftoversOf<T extends Pick<StateSlot, 'day_index' | 'slot_name' | 'meal_id' | 'fill_source' | 'cooked_on'>>(
  slots: T[],
  dayIndex: number,
  slotName: string,
  cookedMealId: string | null,
): T[] {
  if (!cookedMealId) return []
  const cookedAt = timeIndex(dayIndex, slotName)
  return slots.filter(slot =>
    slot.fill_source === 'leftover' &&
    !slot.cooked_on &&
    slot.meal_id === cookedMealId &&
    timeIndex(slot.day_index, slot.slot_name) > cookedAt &&
    slot.day_index - dayIndex <= LEFTOVER_MAX_DAYS,
  )
}
