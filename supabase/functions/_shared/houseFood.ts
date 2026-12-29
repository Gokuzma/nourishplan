// Food from the house that goes on a plan slot as it is: ready meals (frozen
// meals, burritos) and snacks eaten as they are (granola bars, crackers). The
// planner, the slot picker on the Plan page and the plan chat all describe
// such an item, and the meal that stands for it on the plan, through here.

import { readyMealServings, stillUsable } from "./eatSlotFill.ts";

export interface HouseFoodRow {
  id: string;
  food_name: string;
  quantity_remaining: number;
  unit: string;
  unit_size?: number | null;
  storage_location: string;
  is_leftover?: boolean | null;
  expires_at: string | null;
  use_up?: boolean | null;
  removed_at?: string | null;
  eat_as_is?: boolean | null;
  is_ready_meal?: boolean | null;
  ready_meal_slots: string[] | null;
  serving_grams: number | null;
  servings_per_unit: number | null;
  serving_calories: number | null;
  serving_protein_g: number | null;
  serving_carbs_g: number | null;
  serving_fat_g: number | null;
}

export interface HouseFood {
  id: string;
  name: string;
  kind: "snack" | "ready meal" | "leftover";
  // The meals it suits.
  slots: string[];
  // Servings in the house.
  servings: number;
  // What is left, in words: "12 left", "400 g left".
  left: string;
  storage_location: string;
  calories: number | null;
  protein: number | null;
}

const DRINK = /\b(drinks?|soda|soft drink|pop|cola|ginger ale|kombucha|sparkling water|iced tea|lemonade|gatorade|electrolytes?|juice(?: box(?:es)?)?)\b/i;
// Named after a drink, and eaten or cooked with: juice bars, freezies, baking soda, lemon juice
const NOT_A_DRINK = /\b(baking soda|(?:lemon|lime) juice|in (?:its own )?juice|bars?|pops|gumm(?:y|ies)|popsicles?|freezies?|cake|cand(?:y|ies))\b/i;

// A drink had as it is, by its name: "Sports Drink Mix, Orange (packet)".
export function isDrinkName(foodName: string | null | undefined): boolean {
  return !!foodName && DRINK.test(foodName) && !NOT_A_DRINK.test(foodName);
}

// A snack eaten as it is, offered to the Snacks slot. A drink marked "not for
// cooking" is not a snack.
export function isSnackItem(i: { food_name?: string | null; eat_as_is?: boolean | null; is_ready_meal?: boolean | null; is_leftover?: boolean | null }): boolean {
  return i.eat_as_is === true && !i.is_ready_meal && !i.is_leftover && !isDrinkName(i.food_name);
}

// A breakfast food by its name, for a ready meal saved without its meals
const BREAKFAST_FOOD = /\b(cereals?|oatmeal|oats|granola|muesli|porridge|pancakes?|waffles?|breakfast)\b/i;

// The meals an item suits: Snacks for a snack, the item's own list for a
// ready meal. With no list, breakfast for a breakfast food (cereal is not a
// lunch) and lunch and dinner for anything else.
export function readyMealSlotsFor(i: { food_name?: string | null; eat_as_is?: boolean | null; is_ready_meal?: boolean | null; is_leftover?: boolean | null; ready_meal_slots: string[] | null }): string[] {
  return isSnackItem(i) ? ["Snacks"] : i.ready_meal_slots && i.ready_meal_slots.length > 0 ? i.ready_meal_slots : BREAKFAST_FOOD.test(i.food_name ?? "") ? ["Breakfast"] : ["Lunch", "Dinner"];
}

// The name of the meal that stands for an item (control characters removed).
export function readyMealName(foodName: string): string {
  return foodName.replace(/[\x00-\x1F\x7F]/g, "");
}

// A ready-meal meal is identified by its single food item, never by name.
export function readyMealItemKey(inventoryItemId: string): string {
  return `ready:${inventoryItemId}`;
}

// The one meal_items row of a ready-meal meal (without its meal_id).
// Per-serving values stored at quantity 100 g so kcal shows per serving.
export function readyMealItemRow(
  item: Pick<HouseFoodRow, "id" | "serving_calories" | "serving_protein_g" | "serving_carbs_g" | "serving_fat_g">,
  mealName: string,
) {
  return {
    item_type: "food",
    item_id: readyMealItemKey(item.id),
    item_name: mealName,
    quantity_grams: 100,
    calories_per_100g: item.serving_calories ?? 0,
    protein_per_100g: item.serving_protein_g ?? 0,
    carbs_per_100g: item.serving_carbs_g ?? 0,
    fat_per_100g: item.serving_fat_g ?? 0,
    sort_order: 0,
  };
}

// The ready meals and snacks in the house that can be put on a slot: not
// removed, some left, not leftovers, not past their date (unless marked "use
// this up"). `today` is YYYY-MM-DD.
export function houseFoods(rows: HouseFoodRow[], today: string): HouseFood[] {
  return rows
    .filter((i) =>
      !i.removed_at &&
      Number(i.quantity_remaining) > 0 &&
      // A leftover kept in the inventory (a frozen pack of a cooked meal) is planned as a ready meal is
      (i.is_ready_meal === true || isSnackItem(i) || i.is_leftover === true) &&
      stillUsable(i, today)
    )
    .map((i) => {
      const quantity = Math.round(Number(i.quantity_remaining) * 100) / 100;
      return {
        id: i.id,
        name: readyMealName(i.food_name),
        kind: isSnackItem(i) ? "snack" as const : i.is_leftover && !i.is_ready_meal ? "leftover" as const : "ready meal" as const,
        slots: readyMealSlotsFor(i),
        servings: readyMealServings(Number(i.quantity_remaining), i.unit, i.serving_grams, i.servings_per_unit, i.unit_size ?? null),
        left: i.unit === "units" ? `${quantity} left` : `${quantity} ${i.unit} left`,
        storage_location: i.storage_location,
        calories: i.serving_calories,
        protein: i.serving_protein_g,
      };
    });
}
