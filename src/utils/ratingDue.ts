/** A cook of a recipe, as spend_logs records it. */
export interface RatingCook {
  recipe_id: string
  log_date: string
  /** The planned meals it was cooked for; null or [] when it names none. */
  slot_ids: string[] | null
}

/** The day a planned meal falls on, and the meal planned there. */
export interface RatingSlotDay {
  date: string
  mealId: string | null
}

/** One day earlier, for a YYYY-MM-DD date. */
export function dayBefore(date: string): string {
  const day = new Date(date + 'T00:00:00Z')
  day.setUTCDate(day.getUTCDate() - 1)
  return day.toISOString().slice(0, 10)
}

/**
 * The recipes to ask about on `today`, each with the day it was eaten: today,
 * or yesterday for a meal not rated on its own day (asked once more, then let go).
 *
 * A meal counts as eaten on its day when it was cooked that day, or when it was
 * made ahead and has been logged on its day. A cook that names no planned meal
 * counts as eaten on the day it was cooked. When a recipe was eaten on both
 * days, today's wins.
 */
export function dueRatingDays(
  cooks: RatingCook[],
  slotDay: Map<string, RatingSlotDay>,
  loggedMealIdsByDate: Map<string, Set<string>>,
  today: string,
): Map<string, string> {
  const yesterday = dayBefore(today)
  const eatenOn = (cook: RatingCook, date: string) => {
    const days = (cook.slot_ids ?? []).map(id => slotDay.get(id)).filter((day): day is RatingSlotDay => !!day)
    if (days.length === 0) return cook.log_date === date
    const logged = loggedMealIdsByDate.get(date)
    return days.some(day => day.date === date && (cook.log_date === date || (day.mealId !== null && !!logged?.has(day.mealId))))
  }

  const due = new Map<string, string>()
  for (const cook of cooks) {
    if (eatenOn(cook, today)) due.set(cook.recipe_id, today)
    else if (eatenOn(cook, yesterday) && due.get(cook.recipe_id) !== today) due.set(cook.recipe_id, yesterday)
  }
  return due
}

/**
 * Whether a rating already answers the question for a meal eaten on `eatenOn`:
 * given that day or later, or 4 stars or more at any time (a recipe given 3 or
 * less is asked about again, to see whether it got better).
 */
export function ratingSettles(rating: { rating: number; rated_at: string }, eatenOn: string): boolean {
  return rating.rated_at >= eatenOn || Number(rating.rating) >= 4
}
