// Fits a planned week to the budget: while the week costs more to buy than the
// budget allows, make the single recipe swap that lowers the cost the most.
// Greedy and deterministic. The caller supplies the cost of a whole assignment
// (so stock, shared ingredients and leftovers are all accounted for) and the
// recipes each slot type may take.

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

export function fitToBudget(opts: BudgetFitOptions): BudgetFitResult {
  const maxSwaps = opts.maxSwaps ?? 12;
  const candidatesPerSlot = opts.candidatesPerSlot ?? 6;
  const current = new Map<string, string | null>(opts.slots.map((s) => [s.key, s.recipe_id]));
  const swaps: BudgetSwap[] = [];
  let cost = opts.costOf(current);

  while (cost > opts.budget && swaps.length < maxSwaps) {
    const uses = new Map<string, number>();
    for (const id of current.values()) {
      if (id) uses.set(id, (uses.get(id) ?? 0) + 1);
    }

    let best: { key: string; from: string; to: string; cost: number } | null = null;
    for (const slot of opts.slots) {
      if (opts.outOfTime?.()) break;
      const from = current.get(slot.key) ?? null;
      if (!slot.swappable || !from) continue;
      let candidates = opts.poolFor(slot.slot_name).filter((id) => id !== from && (uses.get(id) ?? 0) < opts.maxUsesPerRecipe);
      if (opts.standaloneCost) {
        const standalone = opts.standaloneCost;
        candidates = candidates
          .map((id, index) => ({ id, index, price: standalone(id) }))
          .sort((a, b) => a.price - b.price || a.index - b.index)
          .map((c) => c.id);
      }
      for (const to of candidates.slice(0, candidatesPerSlot)) {
        current.set(slot.key, to);
        const trialCost = opts.costOf(current);
        current.set(slot.key, from);
        if (best === null || trialCost < best.cost) best = { key: slot.key, from, to, cost: trialCost };
      }
    }

    if (best === null || cost - best.cost <= (opts.minSaving ?? MIN_SAVING)) break;
    current.set(best.key, best.to);
    swaps.push({ key: best.key, from: best.from, to: best.to, saved: cost - best.cost });
    cost = best.cost;
  }

  return { recipeIdByKey: current, swaps, cost, fits: cost <= opts.budget };
}
