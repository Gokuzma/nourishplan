// Fits a planned week to the household's protein targets: while someone is
// short of protein at their portion, make the single recipe swap that lowers
// the worst shortfall the most. Greedy and deterministic, like fitToBudget.
// The caller supplies the shortfall and the cost of a whole assignment, so
// portions, leftovers and stock are all accounted for.

import type { FitSlot } from "./budgetFit.ts";
import { isMainMeal } from "./planRepeats.ts";
import { variedFirst, type VarietyClash } from "./mealVariety.ts";

export interface ProteinSwap {
  key: string;
  from: string;
  to: string;
}

export interface ProteinFitOptions {
  slots: FitSlot[];
  // The largest protein shortfall of any member for an assignment; 0 = nobody short.
  shortfallOf: (recipeIdByKey: Map<string, string | null>) => number;
  poolFor: (slotName: string) => string[];
  // Protein per calorie of a recipe: richer recipes are tried first.
  proteinDensity: (recipeId: string) => number;
  maxUsesPerRecipe: number;
  // As in fitToBudget
  usedElsewhere?: Map<string, number>;
  // Never make a lunch or dinner a second time this week for its protein
  avoidRepeats?: boolean;
  // As in fitToBudget
  clash?: VarietyClash;
  // Recipes to choose from while any of them would do (never cooked before)
  tryFirst?: (recipeId: string) => boolean;
  // A swap is refused when it takes the week's cost above maxCost.
  costOf?: (recipeIdByKey: Map<string, string | null>) => number;
  maxCost?: number;
  maxSwaps?: number;
  candidatesPerSlot?: number;
  // Stops the search with the swaps made so far: the server ends a run that computes too long.
  outOfTime?: () => boolean;
}

export interface ProteinFitResult {
  recipeIdByKey: Map<string, string | null>;
  swaps: ProteinSwap[];
  shortfall: number;
}

const MIN_GAIN = 0.001;

export function fitToProtein(opts: ProteinFitOptions): ProteinFitResult {
  const maxSwaps = opts.maxSwaps ?? 8;
  const candidatesPerSlot = opts.candidatesPerSlot ?? 6;
  const current = new Map<string, string | null>(opts.slots.map((s) => [s.key, s.recipe_id]));
  const swaps: ProteinSwap[] = [];
  let shortfall = opts.shortfallOf(current);

  while (shortfall > 0 && swaps.length < maxSwaps) {
    const uses = new Map<string, number>(opts.usedElsewhere ?? []);
    for (const id of current.values()) {
      if (id) uses.set(id, (uses.get(id) ?? 0) + 1);
    }

    let best: { key: string; from: string; to: string; shortfall: number } | null = null;
    for (const slot of opts.slots) {
      if (opts.outOfTime?.()) break;
      const from = current.get(slot.key) ?? null;
      if (!slot.swappable || !from) continue;
      const fromDensity = opts.proteinDensity(from);
      const maxUses = opts.avoidRepeats && isMainMeal(slot.slot_name) ? 1 : opts.maxUsesPerRecipe;
      const richer = opts.poolFor(slot.slot_name)
        .filter((id) => id !== from && (uses.get(id) ?? 0) < maxUses && opts.proteinDensity(id) > fromDensity);
      const varied = variedFirst(richer, slot.key, current, opts.clash);
      const first = opts.tryFirst ? varied.filter(opts.tryFirst) : [];
      const candidates = (first.length > 0 ? first : varied)
        .map((id, index) => ({ id, index, density: opts.proteinDensity(id) }))
        .sort((a, b) => b.density - a.density || a.index - b.index)
        .slice(0, candidatesPerSlot);
      for (const candidate of candidates) {
        current.set(slot.key, candidate.id);
        const trial = opts.shortfallOf(current);
        // Costing the week is the slow part: only for a swap that would be taken
        const better = shortfall - trial > MIN_GAIN && (best === null || trial < best.shortfall);
        const affordable = better && (!opts.costOf || opts.maxCost === undefined || opts.costOf(current) <= opts.maxCost);
        current.set(slot.key, from);
        if (affordable) best = { key: slot.key, from, to: candidate.id, shortfall: trial };
      }
    }

    if (best === null || shortfall - best.shortfall <= MIN_GAIN) break;
    current.set(best.key, best.to);
    swaps.push({ key: best.key, from: best.from, to: best.to });
    shortfall = best.shortfall;
  }

  return { recipeIdByKey: current, swaps, shortfall };
}
