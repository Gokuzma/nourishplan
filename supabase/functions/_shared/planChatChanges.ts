// The changes the plan chat may suggest. The model's reply is checked here:
// only a change that names a recipe or a food from the house the household was
// offered, and a slot that is free to change, is kept.

export const SLOT_NAMES = ["Breakfast", "Lunch", "Dinner", "Snacks"];

// Text typed by the household goes to the model as data: one line, no control
// characters, capped in length.
export function clean(value: unknown, max: number): string {
  return String(value ?? "").replace(/[\x00-\x1F\x7F]/g, " ").trim().slice(0, max);
}

export interface OfferedRecipe {
  id: string;
  name: string;
  calories: number;
  protein: number;
}

export interface OfferedHouseFood {
  id: string;
  name: string;
  // Per serving; null when the item has no nutrition recorded.
  calories: number | null;
  protein: number | null;
}

export interface ChangeSlot {
  is_locked: boolean;
  is_placeholder: boolean;
  leftover_of_day: number | null;
  meals: { name: string } | null;
}

// A change puts a recipe (recipe_id, recipe_name) or a food from the house
// (inventory_item_id, item_name) in a slot, never both.
export interface CheckedChange {
  day_index: number;
  slot_name: string;
  recipe_id?: string;
  recipe_name?: string;
  inventory_item_id?: string;
  item_name?: string;
  current_meal: string | null;
  calories: number | null;
  protein: number | null;
  reason: string;
}

// slotByKey is keyed `${day_index}:${slot_name}`.
export function checkChanges(
  proposed: unknown,
  catalogue: Map<string, OfferedRecipe>,
  house: Map<string, OfferedHouseFood>,
  slotByKey: Map<string, ChangeSlot>,
  maxChanges: number,
): CheckedChange[] {
  const changes: CheckedChange[] = [];
  const seen = new Set<string>();
  for (const change of (Array.isArray(proposed) ? proposed : []) as Record<string, unknown>[]) {
    if (changes.length >= maxChanges) break;
    if (!change) continue;
    // The model sometimes writes a house food's id under "recipe_id" (or the
    // other way round): what counts is which list the id is found in. A change
    // that resolves to both a recipe and a house food, or to neither, is dropped.
    const ids = [change.recipe_id, change.inventory_item_id].filter((id): id is string => typeof id === "string" && id !== "");
    const recipe = ids.map((id) => catalogue.get(id)).find((found) => found !== undefined);
    const houseFood = ids.map((id) => house.get(id)).find((found) => found !== undefined);
    if ((recipe === undefined) === (houseFood === undefined)) continue;
    const slotName = change.slot_name as string;
    const dayIndex = change.day_index as number;
    if (!SLOT_NAMES.includes(slotName)) continue;
    if (!Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex > 6) continue;
    const key = `${dayIndex}:${slotName}`;
    if (seen.has(key)) continue;
    const slot = slotByKey.get(key);
    if (slot && (slot.is_locked || slot.is_placeholder || slot.leftover_of_day != null)) continue;
    seen.add(key);
    const chosen = recipe
      ? { recipe_id: recipe.id, recipe_name: recipe.name, calories: recipe.calories, protein: recipe.protein }
      : { inventory_item_id: houseFood!.id, item_name: houseFood!.name, calories: houseFood!.calories, protein: houseFood!.protein };
    changes.push({
      day_index: dayIndex,
      slot_name: slotName,
      ...chosen,
      current_meal: slot?.meals?.name ?? null,
      reason: clean(change.reason, 240),
    });
  }
  return changes;
}
