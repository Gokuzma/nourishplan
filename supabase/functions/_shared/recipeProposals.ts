// Drafted recipes ("proposals") as the model returns them, checked and
// normalised before they are shown or saved. Used by recipe-supply and
// recipe-chat so both apply the same rules.

import { sanitizeDisplayUnit } from "./displayUnits.ts";

// The four meal slots, and Dessert, Side and Beverage: kinds of recipe the planner does not plan as a meal.
export const VALID_MEAL_TYPES = ["Breakfast", "Lunch", "Dinner", "Snacks", "Dessert", "Side", "Beverage"] as const;
export type MealSlot = (typeof VALID_MEAL_TYPES)[number];

// What the model is told about the Beverage kind, after the Dessert and Side rules.
export const BEVERAGE_RULE =
  "Beverage is for drinks, had with a meal or on their own (lattes and other coffee drinks, teas, hot chocolate, mulled wine or cider, cocktails, mocktails, lemonade, punch); a drink gets ONLY Beverage, never a meal slot. A smoothie or a protein shake had as a breakfast or a snack is not a Beverage: it keeps its meal slot.";

export interface GeneratedIngredient {
  name: string;
  quantity_grams: number;
  display_amount: number | null;
  display_unit: string | null;
  calories_per_100g: number;
  protein_per_100g: number;
  fat_per_100g: number;
  carbs_per_100g: number;
}

export interface ProposedRecipe {
  name: string;
  slot: MealSlot;
  // Every meal the recipe suits (at most two); `slot` is the first of them.
  slots?: MealSlot[];
  servings: number;
  instructions: string;
  ingredients: GeneratedIngredient[];
  description?: string;
}

// Clamp a per-100g value into a plausible range; non-finite -> 0.
export function clamp(n: unknown, max: number): number {
  const v = typeof n === "number" && isFinite(n) ? n : 0;
  return Math.max(0, Math.min(max, v));
}

// Sanity-check + normalize an AI ingredient. Returns null if unusable.
export function sanitizeIngredient(ing: unknown): GeneratedIngredient | null {
  if (!ing || typeof ing !== "object") return null;
  const i = ing as Record<string, unknown>;
  const name = typeof i.name === "string" ? i.name.trim().slice(0, 120) : "";
  if (!name) return null;
  const quantity = clamp(i.quantity_grams, 5000);
  if (quantity <= 0) return null;
  return {
    name,
    quantity_grams: quantity,
    ...sanitizeDisplayUnit(i),
    calories_per_100g: clamp(i.calories_per_100g, 900),
    protein_per_100g: clamp(i.protein_per_100g, 100),
    fat_per_100g: clamp(i.fat_per_100g, 100),
    carbs_per_100g: clamp(i.carbs_per_100g, 100),
  };
}

// The usable suggestions out of what the model returned. A suggestion named
// like a recipe in existingLower (lower-cased names) is dropped, and each name
// kept is added to that set so the same idea is not kept twice.
export function sanitizeSuggestedRecipes(
  raw: unknown[],
  existingLower: Set<string>,
  targetSlot: MealSlot | null,
): ProposedRecipe[] {
  const proposals: ProposedRecipe[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 200) : "";
    if (!name || existingLower.has(name.toLowerCase())) continue;
    const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : [])
      .map(sanitizeIngredient)
      .filter((x): x is GeneratedIngredient => x !== null);
    if (ingredients.length === 0) continue;
    // Deterministic slot validation (L-036/L-038/L-039): valid names only,
    // cap at 2, force the requested slot, drop rather than insert untagged.
    let slots = (Array.isArray(r.meal_types) ? r.meal_types : [])
      .filter((s): s is MealSlot =>
        typeof s === "string" && (VALID_MEAL_TYPES as readonly string[]).includes(s))
      .slice(0, 2);
    if (targetSlot) slots = [targetSlot];
    if (slots.length === 0) continue;
    // The same idea can come back from two of the parallel requests.
    existingLower.add(name.toLowerCase());
    proposals.push({
      name,
      slot: slots[0],
      slots,
      servings: clamp(r.servings, 24) || 4,
      instructions: typeof r.instructions === "string" ? r.instructions : "",
      ingredients,
      description: typeof r.description === "string" ? r.description.trim().slice(0, 300) : "",
    });
  }
  return proposals;
}
