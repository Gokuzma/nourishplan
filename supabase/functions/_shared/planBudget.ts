import { basicCovering, stockName } from "./foodNames.ts";

// What meals cost to buy: the price of the ingredients the household still
// needs after what is already in the house. Follows the grocery list's rules
// (subtractInventory in src/utils/groceryGeneration.ts): stock matches by food
// id, else by name (stockName: "whole milk" is "3.25% Homogenized Milk"); stock
// counted in "units" is weighed by the size of one when known, and a jar with
// no size covers what a recipe needs, except meat; a basic the household always
// has (switched on) is in the house whatever the stock says. An ingredient with
// no known price is not free: it is costed at a typical grocery price
// (typicalCostPer100g), except water and ice.

export interface StockItem {
  food_id: string | null;
  food_name: string;
  quantity_remaining: number;
  unit: string;
  /** For stock kept by count: the size of one, in grams or ml. */
  unit_size?: number | null;
}

export interface PricedIngredient {
  ingredient_id: string | null;
  ingredient_name: string | null;
  quantity_grams: number;
  cost_per_100g: number | null;
  // True when cost_per_100g is the typical price standing in for an unknown one.
  guessed?: boolean;
}

// The price per 100 g used for a food nobody has a price for: the lower
// quartile of the Statistics Canada prices. Most of a recipe's weight is cheap
// bulk food (broth, canned goods, flour, produce), so the middle of the price
// list overstates it: checked against one household's 106 known-price lines,
// the lower quartile came within 7% of the real total and the median was 40%
// over. The planner and the grocery list both call this, so they agree.
export function typicalCostPer100g(referenceCosts: number[]): number {
  const costs = referenceCosts.filter((c) => Number.isFinite(c) && c > 0).sort((a, b) => a - b);
  if (costs.length === 0) return 0;
  const position = (costs.length - 1) * 0.25;
  const below = Math.floor(position);
  const above = Math.min(costs.length - 1, below + 1);
  const quartile = costs[below] + (costs[above] - costs[below]) * (position - below);
  return Math.round(quartile * 100) / 100;
}

// Water and ice come from the tap.
export function isFreeIngredient(name: string | null | undefined): boolean {
  return /^((cold|warm|hot|boiling|lukewarm|ice|iced|filtered|tap)\s+)?water$|^ice( cubes)?$/.test((name ?? "").trim().toLowerCase());
}

// The price to use when none is known.
export function fallbackCostPer100g(name: string | null | undefined, typical: number): number {
  return isFreeIngredient(name) ? 0 : typical;
}

export interface Basic {
  name: string;
  on_hand: boolean;
}

export interface Stock {
  byId: Map<string, number>;
  // By stockName
  byName: Map<string, number>;
  // Foods kept by count with no size known (a jar of cumin), by stockName
  unweighed: Set<string>;
  // The always-on-hand basics that are switched on
  basics: Basic[];
}

// A weight of meat is not taken on trust from a count: 5 sausages may not be
// 900 g. The grocery list's meat words (CATEGORY_KEYWORDS in groceryGeneration.ts).
const MEAT = /\b(chicken|beef|pork|turkey|lamb|bacon|ham|sausage|salmon|tuna|shrimp|cod|tilapia|halibut|crab|lobster|steak|ribs|duck|veal|venison|bison|fish|prawn|mussel|scallop|anchovy|sardine)/;

function gramsOf(quantity: number, unit: string, unitSize?: number | null): number | null {
  if (unit === "g" || unit === "ml") return quantity;
  if (unit === "kg" || unit === "L") return quantity * 1000;
  if (unitSize != null && Number(unitSize) > 0) return quantity * Number(unitSize);
  return null;
}

// The weight of one of a food kept by count, from the household's saved prices
// ("Eggs" and "egg" are the same food), as gramsEachFromPrices in src/utils/inventory.ts.
export function gramsEachByName(prices: { food_name: string; grams_per_unit?: number | null }[]): Map<string, number> {
  const byName = new Map<string, number>();
  for (const price of prices) {
    const grams = Number(price.grams_per_unit);
    const name = price.food_name.trim().toLowerCase().replace(/s$/, "");
    if (grams > 0 && !byName.has(name)) byName.set(name, grams);
  }
  return byName;
}

// Grams of each food in the house, by food id and by name, with the jars that
// cannot be weighed and the basics the household always has.
export function buildStock(items: StockItem[], basics: Basic[] = [], gramsEach: Map<string, number> = new Map()): Stock {
  const byId = new Map<string, number>();
  const byName = new Map<string, number>();
  const unweighed = new Set<string>();
  for (const item of items) {
    const name = stockName(item.food_name);
    const grams = gramsOf(Number(item.quantity_remaining), item.unit, item.unit_size ?? gramsEach.get(item.food_name.trim().toLowerCase().replace(/s$/, "")));
    if (grams === null) {
      if (name && Number(item.quantity_remaining) > 0 && !MEAT.test(name)) unweighed.add(name);
      continue;
    }
    if (!(grams > 0)) continue;
    if (item.food_id) byId.set(item.food_id, (byId.get(item.food_id) ?? 0) + grams);
    if (name) byName.set(name, (byName.get(name) ?? 0) + grams);
  }
  return { byId, byName, unweighed, basics: basics.filter((basic) => basic.on_hand) };
}

export interface CostedMeal {
  ingredients: PricedIngredient[];
  // Share of the recipe as written: 1 is a full table with nothing extra.
  scale: number;
}

// Dollars to buy for the given meals together.
export function buyCost(meals: CostedMeal[], stock: Stock): number {
  return claimStock(meals, stock).dollars;
}

// The part of buyCost that rests on the typical price (ingredients with no
// known price), so the estimate can say how much of it is a guess.
export function guessedBuyCost(meals: CostedMeal[], stock: Stock): number {
  return claimStock(
    meals.map((meal) => ({
      ...meal,
      ingredients: meal.ingredients.map((ing) => (ing.guessed ? ing : { ...ing, cost_per_100g: 0 })),
    })),
    stock,
  ).dollars;
}

// What is left in the house once the given meals have taken what they need.
export function stockAfter(meals: CostedMeal[], stock: Stock): Stock {
  return claimStock(meals, stock).left;
}

// Each food's need is summed across the meals first, and stock is used up as
// it is claimed, so two meals (or two recipes naming the same food) cannot
// both count the same stock.
function claimStock(meals: CostedMeal[], stock: Stock): { dollars: number; left: Stock; short: { name: string; grams: number }[] } {
  const needs = new Map<string, { id: string | null; name: string; label: string; grams: number; costPer100g: number | null }>();
  for (const meal of meals) {
    if (!(meal.scale > 0)) continue;
    for (const ing of meal.ingredients) {
      const label = (ing.ingredient_name ?? "").trim();
      // Water and the basics always in the house are never short
      if (isFreeIngredient(label) || basicCovering(stock.basics, label)) continue;
      const name = stockName(label);
      const key = name || ing.ingredient_id || "";
      if (!key) continue;
      const need = needs.get(key) ?? { id: ing.ingredient_id, name, label, grams: 0, costPer100g: null };
      need.grams += ing.quantity_grams * meal.scale;
      if (need.costPer100g === null) need.costPer100g = ing.cost_per_100g;
      needs.set(key, need);
    }
  }

  const leftById = new Map(stock.byId);
  const leftByName = new Map(stock.byName);
  const short: { name: string; grams: number }[] = [];
  let dollars = 0;
  for (const need of needs.values()) {
    // A jar with no size entered is in the house and covers the need
    if (need.name && stock.unweighed.has(need.name)) continue;
    // The same physical stock sits under both its id and its name.
    const available = Math.max(
      need.id ? leftById.get(need.id) ?? 0 : 0,
      need.name ? leftByName.get(need.name) ?? 0 : 0,
    );
    const used = Math.min(available, need.grams);
    if (need.id && leftById.has(need.id)) leftById.set(need.id, Math.max(0, (leftById.get(need.id) ?? 0) - used));
    if (need.name && leftByName.has(need.name)) leftByName.set(need.name, Math.max(0, (leftByName.get(need.name) ?? 0) - used));
    dollars += ((need.grams - used) / 100) * (need.costPer100g ?? 0);
    // Under a gram short is rounding, not a missing food
    if (need.grams - used >= 1) short.push({ name: need.label || need.name, grams: need.grams - used });
  }
  return { dollars, left: { ...stock, byId: leftById, byName: leftByName }, short };
}

// What the given meals together still need that the house does not have.
export function shortOf(meals: CostedMeal[], stock: Stock): { name: string; grams: number }[] {
  return claimStock(meals, stock).short;
}
