// Meal-sized servings: a recipe's servings counted so that one serving is one
// meal for someone eating a full portion (a parent), not the yield the recipe
// was written with. Everyone then eats 1 serving, or their share of one (a
// child's 1/2), and the plan needs no multiplier to reach people's targets.
// The recipe pages, the planner and the importers all size recipes with this.

import { slotShare, type PortionMember } from "./planPortions.ts";

// Recipes whose servings are pieces: 16 servings of protein balls are 16 balls
const MADE_AS_PIECES = /\b(balls?|bites?|muffins?|cupcakes?|cookies?|bars?|scones?|biscuits?|doughnuts?|donuts?|buns?|rolls?|turnovers?|pastry|pastries|burritos?|naans?|truffles?|brownies?|claws?|crackers?|sandwich|sandwiches|wraps?)\b/gi;

// A sandwich is two slices of bread whatever the appetite: one each, never one and a half
export const SANDWICH = /sandwich|panini|grilled cheese/i;

// The meals a recipe can be sized for; a side, a dessert or a sauce is left as written
const MEAL_SLOTS = new Set(["Breakfast", "Lunch", "Dinner", "Snacks", "Snack"]);

/** What one serving of a recipe is, when it is made as pieces ("ball", "muffin"); null when a serving is a portion of a dish. */
export function servingPiece(recipeName: string): { one: string; many: string } | null {
  const head = recipeName.split(/\s+with\s+/i)[0];
  const found = head.match(MADE_AS_PIECES);
  if (!found) return null;
  const word = found[found.length - 1].toLowerCase();
  const one = /pastries$/.test(word) ? "pastry" : /ches$/.test(word) ? word.slice(0, -2) : /s$/.test(word) ? word.slice(0, -1) : word;
  const many = one === "pastry" ? "pastries" : one === "naan" ? "naan" : /ch$/.test(one) ? `${one}es` : `${one}s`;
  return { one, many };
}

/**
 * The calories a day that one full portion feeds: the target of whoever is
 * served a whole portion (a parent at 1). Null unless everyone with a calorie
 * target is served a set share: then portions are fitted to targets instead,
 * and recipes stay as written.
 */
export function fullPortionCalories(members: Pick<PortionMember, "calories" | "fraction">[]): number | null {
  const withTargets = members.filter((member) => member.calories && member.calories > 0);
  if (withTargets.length === 0 || withTargets.some((member) => !(member.fraction && member.fraction > 0))) return null;
  const most = Math.max(...withTargets.map((member) => member.fraction!));
  return Math.max(...withTargets.filter((member) => member.fraction === most).map((member) => member.calories! / most));
}

/** The calories a meal should have for someone eating a full portion: the average share of their day of the meals the recipe is for. Null for a recipe that is not a meal. */
export function mealCalories(mealTypes: string[] | null | undefined, fullCalories: number): number | null {
  const slots = (mealTypes ?? []).filter((type) => MEAL_SLOTS.has(type));
  if (slots.length === 0) return null;
  return fullCalories * slots.reduce((sum, slot) => sum + slotShare(slot), 0) / slots.length;
}

/**
 * The calories one serving should have: the meal, less the recipe's usual
 * sides (the bun with the pulled pork, the rice with the curry), which are
 * on the plate with it. The main is never sized under half the meal.
 */
export function servingCalories(mealTypes: string[] | null | undefined, sideCalories: number | null | undefined, fullCalories: number): number | null {
  const meal = mealCalories(mealTypes, fullCalories);
  if (meal === null) return null;
  return Math.max(meal - Math.max(0, sideCalories ?? 0), meal * 0.5);
}

export interface SizedRecipe {
  name: string;
  /** The servings the recipe was written with: for a recipe made as pieces, how many pieces. */
  writtenServings: number;
  /** All the recipe's calories, every serving together. */
  totalCalories: number;
  mealTypes?: string[] | null;
  /** The calories of the recipe's usual sides with one full portion of it; nothing with none. */
  sideCalories?: number | null;
}

/**
 * How many meal-sized servings a recipe makes, to the half serving and never
 * under one. A recipe made as pieces keeps whole pieces in a serving (2 balls,
 * 3 cookies), and a sandwich stays one each. Null for a recipe that is not a
 * meal (a side, a dessert, a sauce) or has no calories: it stays as written.
 */
export function mealSizedServings(recipe: SizedRecipe, fullCalories: number): number | null {
  const wanted = servingCalories(recipe.mealTypes, recipe.sideCalories, fullCalories);
  if (wanted === null || !(recipe.totalCalories > 0) || !(recipe.writtenServings > 0)) return null;
  if (SANDWICH.test(recipe.name)) return recipe.writtenServings;
  if (servingPiece(recipe.name)) {
    // Whole pieces in a serving: the count nearest the meal (2 balls at 115% beat 1 at 57%)
    const onePiece = recipe.totalCalories / recipe.writtenServings;
    const fewer = Math.max(1, Math.floor(wanted / onePiece));
    const pieces = Math.abs(wanted - fewer * onePiece) <= Math.abs((fewer + 1) * onePiece - wanted) ? fewer : fewer + 1;
    return recipe.writtenServings / Math.min(pieces, recipe.writtenServings);
  }
  return Math.max(1, Math.round((recipe.totalCalories / wanted) * 2) / 2);
}

/** Pieces in one serving of a recipe made as pieces and sized by the meal: 2 balls. 1 for any other. */
export function piecesPerServing(recipe: { name?: string | null; servings?: number | null; written_servings?: number | null }): number {
  if (!recipe.written_servings || !recipe.servings || !servingPiece(recipe.name ?? "")) return 1;
  return recipe.written_servings / recipe.servings;
}
