// Fits a planned week to the budget: while the week costs more to buy than the
// budget allows, make the single recipe swap that lowers the cost the most.
// Greedy and deterministic. The caller supplies the cost of a whole assignment
// (so stock, shared ingredients and leftovers are all accounted for) and the
// recipes each slot type may take.

import { unusedFirst } from "./planRepeats.ts";
import { variedFirst, type VarietyClash } from "./mealVariety.ts";

export interface FitSlot {
  key: string;
  slot_name: string;
  recipe_id: string | null;
  swappable: boolean;
}

/** The same slots, with those holding one of the given recipes left untouched. */
export function keepingRecipes(slots: FitSlot[], keep: Set<string>): FitSlot[] {
  return slots.map((slot) => (slot.recipe_id && keep.has(slot.recipe_id) ? { ...slot, swappable: false } : slot));
}

export interface BudgetSwap {
  key: string;
  from: string;
  to: string;
  saved: number;
}

export interface BudgetFitOptions {
  slots: FitSlot[];
  budget: number;
  costOf: (recipeIdByKey: Map<string, string | null>) => number;
  poolFor: (slotName: string) => string[];
  maxUsesPerRecipe: number;
  // Meals of each recipe already decided outside these slots (locked meals)
  usedElsewhere?: Map<string, number>;
  // Bring in a recipe the week does not have yet whenever there is one
  avoidRepeats?: boolean;
  // Why a recipe at a slot would make the week samey (mealVariety.ts): such a
  // recipe is tried only for a slot where every candidate would
  clash?: VarietyClash;
  // Which of several swaps that would do is the better meal (higher is better).
  // Without it, the swap that saves the most is made.
  preference?: (recipeId: string) => number;
  maxSwaps?: number;
  candidatesPerSlot?: number;
  standaloneCost?: (recipeId: string) => number;
  // The least a swap must save to be worth making (default: any saving).
  minSaving?: number;
  // Stops the search with the swaps made so far: the server ends a run that computes too long.
  outOfTime?: () => boolean;
}

export interface BudgetFitResult {
  recipeIdByKey: Map<string, string | null>;
  swaps: BudgetSwap[];
  cost: number;
  fits: boolean;
}

const MIN_SAVING = 0.005;
// While the week is still over the budget, a swap saving at least this share of
// the biggest saving is good enough to be chosen for the meal it brings.
const GOOD_SAVING = 0.7;

// Of the swaps that bring the week inside the budget (or, when none does, those
// that save nearly as much as the best one), the one that improves the plan most.
function preferredSwap<T extends { from: string; to: string; cost: number }>(
  trials: T[], cost: number, lowest: number, budget: number, preference: (recipeId: string) => number,
): T {
  const enough = lowest <= budget ? budget : cost - (cost - lowest) * GOOD_SAVING;
  const gain = (trial: T) => preference(trial.to) - preference(trial.from);
  return trials
    .filter((trial) => trial.cost <= enough && trial.cost < cost)
    .sort((a, b) => gain(b) - gain(a) || a.cost - b.cost)[0];
}

export function fitToBudget(opts: BudgetFitOptions): BudgetFitResult {
  const maxSwaps = opts.maxSwaps ?? 12;
  const candidatesPerSlot = opts.candidatesPerSlot ?? 6;
  const current = new Map<string, string | null>(opts.slots.map((s) => [s.key, s.recipe_id]));
  const swaps: BudgetSwap[] = [];
  let cost = opts.costOf(current);

  while (cost > opts.budget && swaps.length < maxSwaps) {
    const uses = new Map<string, number>(opts.usedElsewhere ?? []);
    for (const id of current.values()) {
      if (id) uses.set(id, (uses.get(id) ?? 0) + 1);
    }

    let best: { key: string; from: string; to: string; cost: number } | null = null;
    const trials: { key: string; from: string; to: string; cost: number }[] = [];
    for (const slot of opts.slots) {
      if (opts.outOfTime?.()) break;
      const from = current.get(slot.key) ?? null;
      if (!slot.swappable || !from) continue;
      let candidates = opts.poolFor(slot.slot_name).filter((id) => id !== from && (uses.get(id) ?? 0) < opts.maxUsesPerRecipe);
      if (opts.avoidRepeats) candidates = unusedFirst(candidates.map((id) => ({ id })), uses).map((c) => c.id);
      candidates = variedFirst(candidates, slot.key, current, opts.clash);
      if (opts.standaloneCost) {
        const standalone = opts.standaloneCost;
        const preference = opts.preference;
        // To the dollar when there is a preference: 20 cents does not decide a meal
        candidates = candidates
          .map((id, index) => ({ id, index, price: preference ? Math.floor(standalone(id)) : standalone(id), liked: preference?.(id) ?? 0 }))
          .sort((a, b) => a.price - b.price || b.liked - a.liked || a.index - b.index)
          .map((c) => c.id);
      }
      for (const to of candidates.slice(0, candidatesPerSlot)) {
        current.set(slot.key, to);
        const trialCost = opts.costOf(current);
        current.set(slot.key, from);
        if (opts.preference) trials.push({ key: slot.key, from, to, cost: trialCost });
        if (best === null || trialCost < best.cost) best = { key: slot.key, from, to, cost: trialCost };
      }
    }

    if (best === null || cost - best.cost <= (opts.minSaving ?? MIN_SAVING)) break;
    if (opts.preference) best = preferredSwap(trials, cost, best.cost, opts.budget, opts.preference);
    current.set(best.key, best.to);
    swaps.push({ key: best.key, from: best.from, to: best.to, saved: cost - best.cost });
    cost = best.cost;
  }

  return { recipeIdByKey: current, swaps, cost, fits: cost <= opts.budget };
}
