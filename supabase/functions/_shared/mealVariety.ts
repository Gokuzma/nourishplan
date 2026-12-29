// Keeps a week from being the same kind of meal over and over. A recipe's kind
// is its main meat or fish (from the ingredients), its cuisine (from the name)
// and its dish (dishKind.ts). Through one week:
//   - the same meat or fish is dinner at most twice, never two nights running;
//   - the same cuisine is a lunch or dinner at most twice, never twice in one
//     day or at two dinners running;
//   - a dish keeps to its own limit (one stir fry, two soups...).
// The same recipe again (its leftovers) is one meal, not a second one.
//
// These are preferences: a planner step takes a meal that breaks one only when
// no other meal would do.

import { dishKind } from "./dishKind.ts";

export const MAX_DINNERS_PER_PROTEIN = 2;
export const MAX_MAINS_PER_CUISINE = 2;
// Less of a meat than this in a serving is a garnish (bacon bits, a spoon of fish sauce)
const MIN_GRAMS_PER_SERVING = 20;

// Named after a meat without being one
const NOT_THE_MEAT = /\b(broth|stock|bouillon|base|seasoning|gravy|flavou?r(?:ed)?|sauce|powder|fat|drippings|soup|gelatin)\b/i;
// The first family that matches names the ingredient: "turkey bacon" is turkey
const PROTEINS: [string, RegExp][] = [
  ["fish", /\b(salmon|tuna|cod|tilapia|halibut|haddock|trout|sardines?|anchov(?:y|ies)|basa|pollock|sole|mackerel|fish|fillets? of)\b/i],
  ["shellfish", /\b(shrimps?|prawns?|crab|lobster|scallops?|mussels?|clams?|seafood|calamari|squid)\b/i],
  ["chicken", /\b(chicken|drumsticks?)\b/i],
  ["turkey", /\bturkey\b/i],
  ["lamb", /\blamb\b/i],
  ["beef", /\b(beef|steaks?|brisket|veal|bison|chuck|sirloin|ribeye|short ribs?|meatballs?)\b/i],
  ["pork", /\b(pork|bacon|ham|sausages?|prosciutto|pancetta|chorizo|pepperoni|salami)\b/i],
];

/** The meat or fish a recipe is built on, or null for a meal without one. */
export function mainProtein(
  ingredients: { ingredient_name?: string | null; quantity_grams?: number | null }[],
  servings: number,
): string | null {
  const grams = new Map<string, number>();
  for (const ingredient of ingredients) {
    const name = ingredient.ingredient_name ?? "";
    if (!name || NOT_THE_MEAT.test(name)) continue;
    const family = PROTEINS.find(([, pattern]) => pattern.test(name))?.[0];
    if (family) grams.set(family, (grams.get(family) ?? 0) + (Number(ingredient.quantity_grams) || 0));
  }
  let best: string | null = null;
  for (const [family, total] of grams) {
    if (best === null || total > (grams.get(best) ?? 0)) best = family;
  }
  if (best === null) return null;
  return (grams.get(best) ?? 0) >= MIN_GRAMS_PER_SERVING * Math.max(1, servings || 1) ? best : null;
}

const CUISINES: [string, RegExp][] = [
  ["Thai", /\b(thai|satay|tom yum|tom kha|massaman|panang)\b/i],
  ["Indian", /\b(indian|tikka|masala|korma|dal|dhal|saag|paneer|biryani|tandoori|vindaloo|butter chicken)\b/i],
  ["Mexican", /\b(mexican|tacos?|burritos?|enchiladas?|quesadillas?|fajitas?|carnitas|salsa verde|chipotle|nachos?|tostadas?|taquitos?|tex[- ]mex)\b/i],
  ["Japanese", /\b(japanese|teriyaki|miso|udon|ramen|sushi|yakisoba|yaki udon|katsu|tempura)\b/i],
  ["Chinese", /\b(chinese|general tso|lo mein|chow mein|kung pao|szechuan|sichuan|sweet and sour|fried rice|oyster sauce|hoisin|wontons?)\b/i],
  ["Korean", /\b(korean|bulgogi|kimchi|gochujang|bibimbap)\b/i],
  ["Greek", /\b(greek|gyros?|tzatziki|souvlaki)\b/i],
  ["Middle Eastern", /\b(shawarma|falafel|tahini|tabouli|tabbouleh|kofta)\b/i],
  ["Italian", /\b(italian|spaghetti|penne|lasagn[ae]|risotto|bolognese|marinara|parmesan|alfredo|carbonara|ravioli|ziti|gnocchi|pesto|scampi|orecchiette|arrabbiata|minestrone)\b/i],
];

/** The cuisine a recipe's name says it is, or null when the name does not say. */
export function cuisineOf(name: string): string | null {
  return CUISINES.find(([, pattern]) => pattern.test(name))?.[0] ?? null;
}

export interface MealKind {
  protein: string | null;
  cuisine: string | null;
  dish: { kind: string; limit: number } | null;
}

export function mealKindOf(recipe: {
  name: string;
  servings?: number | null;
  recipe_ingredients?: { ingredient_name?: string | null; quantity_grams?: number | null }[] | null;
}): MealKind {
  return {
    protein: mainProtein(recipe.recipe_ingredients ?? [], Number(recipe.servings) || 1),
    cuisine: cuisineOf(recipe.name),
    dish: dishKind(recipe.name),
  };
}

// A dip, a dressing or a sauce, by the last word of the name before any "with"
const ACCOMPANIMENT = /\b(dips?|dressings?|sauces?|salsas?|spreads?|vinaigrettes?|gravy|marinades?)$/;
const NOT_A_MAIN_TAG = new Set(["Snacks", "Side"]);

/**
 * The meals a recipe is planned for. A dip or a dressing that is also filed
 * under snacks or sides is not planned as a lunch or dinner ("Ranch Dressing &
 * Dip with Veggie Platter" is a snack), whatever else it is tagged.
 */
export function plannedMealTypes(name: string, mealTypes: string[] | null | undefined): string[] {
  const types = mealTypes ?? [];
  if (!types.some((type) => NOT_A_MAIN_TAG.has(type))) return types;
  const core = name
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .split(/,|\s(?:with|on|in|over|served)\s/)[0]
    .replace(/[^a-z\s]/g, " ")
    .trim();
  if (!ACCOMPANIMENT.test(core)) return types;
  return types.filter((type) => type !== "Lunch" && type !== "Dinner");
}

export interface VarietyMeal {
  key: string;
  day_index: number;
  slot_name: string;
}

/** Why a recipe at a slot would make the week samey (in words), or null when it would not. */
export type VarietyClash = (key: string, recipeId: string, week: Map<string, string | null>) => string | null;

/**
 * The check for one week. `meals` are the slots cooked at their own time (not
 * those eating leftovers), whatever they hold now; `decided` are the meals
 * nothing will change (locked, or already gone by).
 */
export function varietyClash(opts: {
  kindOf: (recipeId: string) => MealKind | undefined;
  meals: VarietyMeal[];
  decided: { day_index: number; slot_name: string; recipe_id: string }[];
}): VarietyClash {
  const mealByKey = new Map(opts.meals.map((meal) => [meal.key, meal]));
  const isMain = (slotName: string) => slotName === "Lunch" || slotName === "Dinner";

  return (key, recipeId, week) => {
    const me = mealByKey.get(key);
    const kind = opts.kindOf(recipeId);
    if (!me || !kind) return null;
    const dinner = me.slot_name === "Dinner";
    const main = isMain(me.slot_name);

    let sameProteinDinners = 0;
    let proteinNextDoor = false;
    let sameCuisineMains = 0;
    let cuisineNextDoor = false;
    const sameDish = new Set<string>();
    const look = (day: number, slotName: string, otherId: string) => {
      if (otherId === recipeId) return;
      const other = opts.kindOf(otherId);
      if (!other) return;
      if (kind.dish && other.dish?.kind === kind.dish.kind) sameDish.add(otherId);
      if (!main || !isMain(slotName)) return;
      const bothDinners = dinner && slotName === "Dinner";
      const nextDoor = bothDinners && Math.abs(day - me.day_index) === 1;
      if (bothDinners && kind.protein && other.protein === kind.protein) {
        sameProteinDinners++;
        if (nextDoor) proteinNextDoor = true;
      }
      if (kind.cuisine && other.cuisine === kind.cuisine) {
        sameCuisineMains++;
        if (nextDoor || day === me.day_index) cuisineNextDoor = true;
      }
    };
    for (const meal of opts.meals) {
      if (meal.key === key) continue;
      const otherId = week.get(meal.key);
      if (otherId) look(meal.day_index, meal.slot_name, otherId);
    }
    for (const meal of opts.decided) look(meal.day_index, meal.slot_name, meal.recipe_id);

    if (kind.dish && sameDish.size >= kind.dish.limit) return kind.dish.limit === 1 ? `${kind.dish.kind} is already on this week` : `${kind.dish.kind} is already on this week ${kind.dish.limit} times`;
    if (proteinNextDoor) return `${kind.protein} is dinner the night before or after`;
    if (sameProteinDinners >= MAX_DINNERS_PER_PROTEIN) return `${kind.protein} is already dinner twice this week`;
    if (cuisineNextDoor) return `${kind.cuisine} food is on right before or after`;
    if (sameCuisineMains >= MAX_MAINS_PER_CUISINE) return `${kind.cuisine} food is already on twice this week`;
    return null;
  };
}

/** The candidates that keep the week varied, or all of them when none does. */
export function variedFirst(
  candidates: string[],
  key: string,
  week: Map<string, string | null>,
  clash: VarietyClash | undefined,
): string[] {
  if (!clash) return candidates;
  const varied = candidates.filter((id) => clash(key, id, week) === null);
  return varied.length > 0 ? varied : candidates;
}

export interface VarietySwap {
  key: string;
  from: string;
  to: string;
  reason: string;
}

/**
 * The swaps that take the sameness out of a week's lunches and dinners. A meal
 * that clashes makes way for a recipe not on the week yet that does not clash,
 * no dearer to buy where there is one, the household's likeliest pick first.
 * Kept meals never move, and with no such recipe the meal stays.
 */
export function varySameness(opts: {
  meals: (VarietyMeal & { recipe_id: string | null; keep: boolean })[];
  clash: VarietyClash;
  poolFor: (slotName: string) => string[];
  // Meals of each recipe on the week now, the decided ones included
  uses: Map<string, number>;
  preference: (recipeId: string) => number;
  buyCost?: (recipeId: string) => number;
}): VarietySwap[] {
  const week = new Map<string, string | null>(opts.meals.map((meal) => [meal.key, meal.recipe_id]));
  const uses = new Map(opts.uses);
  const swaps: VarietySwap[] = [];
  const order = [...opts.meals]
    .filter((meal) => meal.slot_name === "Lunch" || meal.slot_name === "Dinner")
    // Dinners first: they are the meal the week is remembered by
    .sort((a, b) => Number(b.slot_name === "Dinner") - Number(a.slot_name === "Dinner") || a.day_index - b.day_index);
  for (const meal of order) {
    const from = week.get(meal.key);
    if (!from || meal.keep) continue;
    const reason = opts.clash(meal.key, from, week);
    if (!reason) continue;
    let free = opts.poolFor(meal.slot_name)
      .filter((id) => id !== from && (uses.get(id) ?? 0) === 0 && opts.clash(meal.key, id, week) === null);
    if (opts.buyCost) {
      const cost = opts.buyCost;
      const noDearer = free.filter((id) => cost(id) <= cost(from) + 1);
      if (noDearer.length > 0) free = noDearer;
    }
    const to = free.sort((a, b) => opts.preference(b) - opts.preference(a))[0];
    if (!to) continue;
    week.set(meal.key, to);
    uses.set(from, Math.max(0, (uses.get(from) ?? 1) - 1));
    uses.set(to, 1);
    swaps.push({ key: meal.key, from, to, reason });
  }
  return swaps;
}
