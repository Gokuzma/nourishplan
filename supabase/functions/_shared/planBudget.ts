// What meals cost to buy: the price of the ingredients the household still
// needs after what is already in the house. Follows the grocery list's rules
// (subtractInventory in src/utils/groceryGeneration.ts): stock matches by food
// id, else by exact name; stock counted in "units" has no known weight and is
// ignored; an ingredient with no known price costs nothing.

export interface StockItem {
  food_id: string | null;
  food_name: string;
  quantity_remaining: number;
  unit: string;
}

export interface PricedIngredient {
  ingredient_id: string | null;
  ingredient_name: string | null;
  quantity_grams: number;
  cost_per_100g: number | null;
}

export interface Stock {
  byId: Map<string, number>;
  byName: Map<string, number>;
}

function gramsOf(quantity: number, unit: string): number | null {
  if (unit === "g" || unit === "ml") return quantity;
  if (unit === "kg" || unit === "L") return quantity * 1000;
  return null;
}

// Grams of each food in the house, by food id and by lower-cased name.
export function buildStock(items: StockItem[]): Stock {
  const byId = new Map<string, number>();
  const byName = new Map<string, number>();
  for (const item of items) {
    const grams = gramsOf(Number(item.quantity_remaining), item.unit);
    if (grams === null || !(grams > 0)) continue;
    if (item.food_id) byId.set(item.food_id, (byId.get(item.food_id) ?? 0) + grams);
    const name = item.food_name.trim().toLowerCase();
    if (name) byName.set(name, (byName.get(name) ?? 0) + grams);
  }
  return { byId, byName };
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

// What is left in the house once the given meals have taken what they need.
export function stockAfter(meals: CostedMeal[], stock: Stock): Stock {
  return claimStock(meals, stock).left;
}

// Each food's need is summed across the meals first, and stock is used up as
// it is claimed, so two meals (or two recipes naming the same food) cannot
// both count the same stock.
function claimStock(meals: CostedMeal[], stock: Stock): { dollars: number; left: Stock } {
  const needs = new Map<string, { id: string | null; name: string; grams: number; costPer100g: number | null }>();
  for (const meal of meals) {
    if (!(meal.scale > 0)) continue;
    for (const ing of meal.ingredients) {
      const name = (ing.ingredient_name ?? "").trim().toLowerCase();
      const key = name || ing.ingredient_id || "";
      if (!key) continue;
      const need = needs.get(key) ?? { id: ing.ingredient_id, name, grams: 0, costPer100g: null };
      need.grams += ing.quantity_grams * meal.scale;
      if (need.costPer100g === null) need.costPer100g = ing.cost_per_100g;
      needs.set(key, need);
    }
  }

  const leftById = new Map(stock.byId);
  const leftByName = new Map(stock.byName);
  let dollars = 0;
  for (const need of needs.values()) {
    // The same physical stock sits under both its id and its name.
    const available = Math.max(
      need.id ? leftById.get(need.id) ?? 0 : 0,
      need.name ? leftByName.get(need.name) ?? 0 : 0,
    );
    const used = Math.min(available, need.grams);
    if (need.id && leftById.has(need.id)) leftById.set(need.id, Math.max(0, (leftById.get(need.id) ?? 0) - used));
    if (need.name && leftByName.has(need.name)) leftByName.set(need.name, Math.max(0, (leftByName.get(need.name) ?? 0) - used));
    dollars += ((need.grams - used) / 100) * (need.costPer100g ?? 0);
  }
  return { dollars, left: { byId: leftById, byName: leftByName } };
}
