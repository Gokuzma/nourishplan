import { basicCovering, bouillonKind, brothPerBouillonGram, isListedProductOf, isSameProduct, standInsAmong, stockName } from "./foodNames.ts";
import { closeSwapLabel, closeSwapsFor, suggestedSwapsFor } from "./foodSwaps.ts";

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

// Ingredients a meal can go without (green onions on top), never short
export function isOptionalIngredient(name: string | null | undefined): boolean {
  return /^(chopped |sliced |thinly sliced |fresh )?(green onions?|scallions?|spring onions?)( \(scallions\))?(,.*)?$/.test((name ?? "").trim().toLowerCase());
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
  // Each stockName's product name as the house has it ("ReaLemon Lemon Juice")
  names: Map<string, string>;
}

// A food the planner used from the house in place of the one a recipe names:
// the same food under its brand name is not a swap, a close stand-in is.
export interface StockSwap {
  // The ingredient as the recipe names it
  from: string;
  // The product in the house used instead
  to: string;
  recipeIds: string[];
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
// The broth a bouillon makes ("Vegetable Bouillon (cubes)" makes vegetable broth), as a stockName
function brothFrom(foodName: string): string | null {
  const kind = bouillonKind(foodName);
  return kind ? stockName(`${kind} broth`) : null;
}

export function buildStock(items: StockItem[], basics: Basic[] = [], gramsEach: Map<string, number> = new Map()): Stock {
  const byId = new Map<string, number>();
  const byName = new Map<string, number>();
  const unweighed = new Set<string>();
  const names = new Map<string, string>();
  for (const item of items) {
    // Brackets only describe the pack: Frozen Bananas (peeled) are bananas
    const name = stockName(item.food_name.replace(/\(.*?\)/g, " "));
    if (name && !names.has(name) && Number(item.quantity_remaining) > 0) names.set(name, item.food_name.trim());
    const each = item.unit_size ?? gramsEach.get(item.food_name.trim().toLowerCase().replace(/s$/, ""));
    const grams = gramsOf(Number(item.quantity_remaining), item.unit, each);
    if (grams === null) {
      if (name && Number(item.quantity_remaining) > 0 && !MEAT.test(name)) unweighed.add(name);
      continue;
    }
    if (!(grams > 0)) continue;
    if (item.food_id) byId.set(item.food_id, (byId.get(item.food_id) ?? 0) + grams);
    if (name) byName.set(name, (byName.get(name) ?? 0) + grams);
    // Bouillon makes broth: the amount it makes with water, by the cube or sachet when it is kept by count
    const broth = brothFrom(item.food_name);
    if (broth) {
      const byCount = !["g", "ml", "kg", "L"].includes(item.unit);
      byName.set(broth, (byName.get(broth) ?? 0) + grams * brothPerBouillonGram(byCount ? Number(each) : null, item.food_name));
      if (!names.has(broth)) names.set(broth, item.food_name.trim());
    }
  }
  return { byId, byName, unweighed, basics: basics.filter((basic) => basic.on_hand), names };
}

export interface CostedMeal {
  ingredients: PricedIngredient[];
  // Share of the recipe as written: 1 is a full table with nothing extra.
  scale: number;
  // The recipe, so a swap can be put on it
  recipe_id?: string;
}

// The products in the house that can stand for a food the recipe names, best
// first: the same food under a brand name, then close stand-ins. Worked out
// once per stock (stockAfter keeps the same names map).
const matchCache = new WeakMap<Map<string, string>, Map<string, { key: string; swap: boolean }[]>>();
function houseMatches(stock: Stock, label: string): { key: string; swap: boolean }[] {
  let cache = matchCache.get(stock.names);
  if (!cache) {
    cache = new Map();
    matchCache.set(stock.names, cache);
  }
  const own = stockName(label);
  const cached = cache.get(own);
  if (cached) return cached;
  const found: { key: string; swap: boolean }[] = [];
  const seen = new Set<string>([own]);
  for (const [key, product] of stock.names) {
    if (!seen.has(key) && isSameProduct(label, product)) {
      found.push({ key, swap: false });
      seen.add(key);
    }
  }
  for (const close of closeSwapsFor(label)) {
    for (const [key, product] of stock.names) {
      if (!seen.has(key) && (key === close || isSameProduct(closeSwapLabel(close), product))) {
        // Any kind of the food a recipe names is not a swap: Baby Carrots for carrots, a yellow onion for onion
        found.push({ key, swap: !isListedProductOf(label, product) });
        seen.add(key);
      }
    }
  }
  // What this household uses in its place (sugar free syrup for maple syrup), last
  for (const { key } of standInsAmong([...stock.names].map(([key, food_name]) => ({ key, food_name })), label)) {
    if (!seen.has(key)) {
      found.push({ key, swap: true });
      seen.add(key);
    }
  }
  cache.set(own, found);
  return found;
}

function suggestedFrom(stock: Stock, label: string, available: (key: string) => boolean): string[] {
  const out: string[] = [];
  for (const other of suggestedSwapsFor(label)) {
    for (const [key, product] of stock.names) {
      if ((key === other || isSameProduct(other, product)) && available(key) && !out.includes(product)) out.push(product);
    }
  }
  return out;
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
interface Claim {
  dollars: number;
  left: Stock;
  short: { name: string; grams: number }[];
  swaps: StockSwap[];
  // Bigger swaps the house could make for what is still short: offered, not
  // made. Slow to work out, so only when asked for
  suggested: { from: string; to: string[]; recipeIds: string[] }[];
}

// The planner costs a week hundreds of times over while it looks for swaps, and
// is cut off by the server when that takes too long: whether an ingredient is
// ever short (water, a basic always in the house) is worked out once per name.
const neverShortCache = new WeakMap<Basic[], Map<string, boolean>>();
function neverShort(basics: Basic[], label: string): boolean {
  let cache = neverShortCache.get(basics);
  if (!cache) {
    cache = new Map();
    neverShortCache.set(basics, cache);
  }
  const known = cache.get(label);
  if (known !== undefined) return known;
  const never = isFreeIngredient(label) || isOptionalIngredient(label) || !!basicCovering(basics, label);
  cache.set(label, never);
  return never;
}

function claimStock(meals: CostedMeal[], stock: Stock, withSuggested = false): Claim {
  const needs = new Map<string, { id: string | null; name: string; label: string; grams: number; costPer100g: number | null; recipeIds: Set<string> }>();
  for (const meal of meals) {
    if (!(meal.scale > 0)) continue;
    for (const ing of meal.ingredients) {
      const label = (ing.ingredient_name ?? "").trim();
      // Water and the basics always in the house are never short
      if (neverShort(stock.basics, label)) continue;
      const name = stockName(label);
      const key = name || ing.ingredient_id || "";
      if (!key) continue;
      const need = needs.get(key) ?? { id: ing.ingredient_id, name, label, grams: 0, costPer100g: null, recipeIds: new Set<string>() };
      need.grams += ing.quantity_grams * meal.scale;
      if (meal.recipe_id) need.recipeIds.add(meal.recipe_id);
      if (need.costPer100g === null) need.costPer100g = ing.cost_per_100g;
      needs.set(key, need);
    }
  }

  const leftById = new Map(stock.byId);
  const leftByName = new Map(stock.byName);
  const short: { name: string; grams: number }[] = [];
  const swaps: StockSwap[] = [];
  const stillShort: { label: string; grams: number; recipeIds: Set<string> }[] = [];
  let dollars = 0;
  for (const need of needs.values()) {
    // A jar with no size entered is in the house and covers the need
    if (need.name && stock.unweighed.has(need.name)) continue;
    // The same physical stock sits under both its id and its name.
    const available = Math.max(
      need.id ? leftById.get(need.id) ?? 0 : 0,
      need.name ? leftByName.get(need.name) ?? 0 : 0,
    );
    let used = Math.min(available, need.grams);
    if (need.id && leftById.has(need.id)) leftById.set(need.id, Math.max(0, (leftById.get(need.id) ?? 0) - used));
    if (need.name && leftByName.has(need.name)) leftByName.set(need.name, Math.max(0, (leftByName.get(need.name) ?? 0) - used));
    // Still short: the same food under a brand name, then a close stand-in
    if (need.grams - used >= 1 && need.label) {
      for (const match of houseMatches(stock, need.label)) {
        if (need.grams - used < 1) break;
        let took = 0;
        if (stock.unweighed.has(match.key)) {
          took = need.grams - used;
        } else {
          const there = leftByName.get(match.key) ?? 0;
          took = Math.min(there, need.grams - used);
          if (took > 0) leftByName.set(match.key, there - took);
        }
        if (took <= 0) continue;
        used += took;
        if (match.swap) swaps.push({ from: need.label, to: stock.names.get(match.key) ?? match.key, recipeIds: [...need.recipeIds] });
      }
    }
    dollars += ((need.grams - used) / 100) * (need.costPer100g ?? 0);
    // Under a gram short is rounding, not a missing food
    if (need.grams - used >= 1) {
      short.push({ name: need.label || need.name, grams: need.grams - used });
      stillShort.push(need);
    }
  }
  const suggested: Claim["suggested"] = [];
  for (const need of withSuggested ? stillShort : []) {
    if (!need.label) continue;
    const to = suggestedFrom(stock, need.label, (key) => stock.unweighed.has(key) || (leftByName.get(key) ?? 0) >= need.grams);
    if (to.length > 0) suggested.push({ from: need.label, to, recipeIds: [...need.recipeIds] });
  }
  return { dollars, left: { ...stock, byId: leftById, byName: leftByName }, short, swaps, suggested };
}

// The close swaps the house makes for the given meals, and the bigger swaps it
// could make for what is still short.
export function swapsOf(meals: CostedMeal[], stock: Stock): { swaps: StockSwap[]; suggested: Claim["suggested"] } {
  const claim = claimStock(meals, stock, true);
  return { swaps: claim.swaps, suggested: claim.suggested };
}

// What the given meals together still need that the house does not have.
export function shortOf(meals: CostedMeal[], stock: Stock): { name: string; grams: number }[] {
  return claimStock(meals, stock).short;
}

// The always-on-hand basics the given meals use, each with the recipes that use it.
export function basicsUsedBy(meals: CostedMeal[], stock: Stock): { name: string; recipeIds: string[] }[] {
  const used = new Map<string, Set<string>>();
  for (const meal of meals) {
    if (!(meal.scale > 0)) continue;
    for (const ing of meal.ingredients) {
      const basic = basicCovering(stock.basics, ing.ingredient_name);
      if (!basic) continue;
      const recipes = used.get(basic.name) ?? new Set<string>();
      if (meal.recipe_id) recipes.add(meal.recipe_id);
      used.set(basic.name, recipes);
    }
  }
  return [...used].map(([name, recipes]) => ({ name, recipeIds: [...recipes] })).sort((a, b) => a.name.localeCompare(b.name));
}
