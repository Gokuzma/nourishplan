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

/**
 * How glad the household would be of a recipe this week, for choosing among
 * meals that would all do: favourites a little ahead, anything cooked in the
 * last two weeks well behind, and the rest taking turns from week to week.
 */
export function recipePreference(
  recipe: { id: string; tier_hint: "favorite" | "liked" | "novel"; last_cooked_date: string | null },
  weekStart: string,
): number {
  const liked = recipe.tier_hint === "favorite" ? 0.5 : recipe.tier_hint === "liked" ? 0.25 : 0;
  const days = recipe.last_cooked_date
    ? (Date.parse(weekStart) - Date.parse(recipe.last_cooked_date.slice(0, 10))) / DAY_MS
    : Infinity;
  const recent = days <= 14 ? 2 : days <= 28 ? 0.5 : 0;
  return liked - recent + weeklyTurn(recipe.id, weekStart);
}
