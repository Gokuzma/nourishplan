// How often a recipe may be on one week's plan, and which recipe to take when
// several would do. A lunch or dinner is cooked once a week, with its leftovers
// as the second time; a breakfast or snack may come back once. Meals already
// decided (locked) count, and so does a frozen leftover of a recipe.

export const MAX_MEALS_PER_RECIPE = 2;

export function isMainMeal(slotName: string): boolean {
  return slotName === "Lunch" || slotName === "Dinner";
}

/** Recipes not on the week's plan yet, or all of them when every one already is. */
export function unusedFirst<T extends { id: string }>(candidates: T[], uses: Map<string, number>): T[] {
  const unused = candidates.filter((candidate) => (uses.get(candidate.id) ?? 0) === 0);
  return unused.length > 0 ? unused : candidates;
}

export interface PlannedSlot {
  key: string;
  day_index: number;
  slot_name: string;
  recipe_id: string | null;
  // Eats what was cooked earlier: the fill decides what it holds
  eatsLeftovers: boolean;
  // Never swapped (uses up a leftover in the fridge, or was asked for)
  keep: boolean;
}

export interface RepeatSwap {
  key: string;
  from: string;
  to: string;
}

/**
 * The swaps that bring every recipe down to its limit, the later meals first
 * to go. With no recipe free for a slot, the repeat stays: better than no meal.
 */
export function capRepeats(opts: {
  slots: PlannedSlot[];
  usedElsewhere: Map<string, number>;
  poolFor: (slotName: string) => string[];
  preference: (recipeId: string) => number;
}): RepeatSwap[] {
  const uses = new Map(opts.usedElsewhere);
  for (const slot of opts.slots) {
    if (slot.recipe_id) uses.set(slot.recipe_id, (uses.get(slot.recipe_id) ?? 0) + 1);
  }
  const seen = new Map(opts.usedElsewhere);
  const swaps: RepeatSwap[] = [];
  // Kept meals first, so it is the others that make way
  const ordered = [...opts.slots].sort((a, b) =>
    Number(b.keep) - Number(a.keep) || Number(a.eatsLeftovers) - Number(b.eatsLeftovers) || a.day_index - b.day_index
  );
  for (const slot of ordered) {
    const from = slot.recipe_id;
    if (!from) continue;
    const already = seen.get(from) ?? 0;
    const limit = isMainMeal(slot.slot_name) && !slot.eatsLeftovers ? 1 : MAX_MEALS_PER_RECIPE;
    if (slot.keep || already < limit) {
      seen.set(from, already + 1);
      continue;
    }
    const free = opts.poolFor(slot.slot_name).filter((id) => id !== from && (uses.get(id) ?? 0) === 0);
    const to = free.sort((a, b) => opts.preference(b) - opts.preference(a))[0];
    if (!to) {
      seen.set(from, already + 1);
      continue;
    }
    uses.set(from, (uses.get(from) ?? 1) - 1);
    uses.set(to, 1);
    seen.set(to, 1);
    swaps.push({ key: slot.key, from, to });
  }
  return swaps;
}

const DAY_MS = 86_400_000;

// 0 to 1, the same for one recipe all week and different the next week
function weeklyTurn(recipeId: string, weekStart: string): number {
  let hash = 2166136261;
  for (const char of recipeId + weekStart) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return ((hash >>> 0) % 1000) / 1000;
}

/** How far back past weeks' plans are read: a recipe last had before that is as good as new. */
export const RECENT_DAYS = 56;

export interface PastPlan {
  week_start: string;
  meal_plan_slots: { day_index: number; meals: { meal_items: { item_type: string; item_id: string | null }[] | null } | null }[] | null;
}

/** The last day each recipe was cooked, or was on a past week's plan. */
export function lastHadDates(pastPlans: PastPlan[], lastCooked: Record<string, string | null>): Map<string, string> {
  const last = new Map<string, string>();
  const note = (recipeId: string, day: string) => {
    if (day > (last.get(recipeId) ?? "")) last.set(recipeId, day);
  };
  for (const [recipeId, day] of Object.entries(lastCooked)) if (day) note(recipeId, day.slice(0, 10));
  for (const plan of pastPlans) {
    for (const slot of plan.meal_plan_slots ?? []) {
      const day = new Date(Date.parse(plan.week_start) + slot.day_index * DAY_MS).toISOString().slice(0, 10);
      for (const item of slot.meals?.meal_items ?? []) if (item.item_type === "recipe" && item.item_id) note(item.item_id, day);
    }
  }
  return last;
}

/**
 * How much it is a recipe's turn this week, for choosing among meals that would
 * all do. Never cooked comes ahead of anything cooked, so that the whole
 * cookbook gets tried; what was cooked or planned lately waits, longest for the
 * last two weeks; the rest take turns from week to week. Ratings play no part.
 */
export function recipePreference(
  recipe: { id: string; cooked_before: boolean; last_had_date: string | null },
  weekStart: string,
): number {
  const untried = recipe.cooked_before ? 0 : 1;
  const days = recipe.last_had_date
    ? (Date.parse(weekStart) - Date.parse(recipe.last_had_date.slice(0, 10))) / DAY_MS
    : Infinity;
  const recent = days <= 14 ? 3 : days <= 28 ? 2 : days <= RECENT_DAYS ? 1 : 0;
  return untried - recent + weeklyTurn(recipe.id, weekStart);
}
