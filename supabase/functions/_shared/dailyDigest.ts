// The words of the morning and evening notifications: what is on the plan
// today, and what to prep and take out of the freezer tonight. A shorter,
// simpler reading than the Today page, which stays the place to check: it
// does not know this week's ingredient swaps, and matches a recipe's meat to
// the freezer by name only.

export interface DigestSlot {
  slot_name: string;
  slot_order: number;
  fill_source: string | null;
  leftover_of_day: number | null;
  is_placeholder: boolean;
  meal_name: string | null;
  recipe_id: string | null;
  // The plan marks this meal as made the day before it is eaten.
  make_day_before?: boolean;
  // A day chosen earlier in the week to make it (not the evening before): no reminder tonight.
  make_on_day?: number | null;
  // Which planned meal it is, and where in its week: to tell whether it was made or thawed for already
  id?: string;
  day_index?: number;
  week_start?: string;
  // The house food the meal is (a frozen pack of leftovers): its inventory item.
  ready_item_id?: string | null;
}

export interface DigestIngredient {
  recipe_id: string;
  ingredient_type: string;
  ingredient_id: string | null;
  ingredient_name: string | null;
}

export interface DigestStock {
  id?: string;
  food_id: string | null;
  food_name: string;
  storage_location: string;
}

/** The first day (YYYY-MM-DD) of the plan week a date falls in, for a household whose week starts on `weekStartDay` (0 = Sunday). */
export function weekStartOf(date: string, weekStartDay: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - weekStartDay + 7) % 7));
  return d.toISOString().slice(0, 10);
}

/** The date `days` after a date. */
export function addDays(date: string, days: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const isLeftovers = (slot: DigestSlot) => slot.fill_source === "leftover" || slot.leftover_of_day != null;

/** "Breakfast: Oats · Lunch: leftovers of Curry · Dinner: Tacos"; null when nothing is planned. */
export function morningText(slots: DigestSlot[]): string | null {
  const parts = [...slots]
    .sort((a, b) => a.slot_order - b.slot_order)
    .filter((slot) => slot.meal_name || slot.is_placeholder)
    .map((slot) => `${slot.slot_name}: ${slot.meal_name ? (isLeftovers(slot) ? `leftovers of ${slot.meal_name}` : slot.meal_name) : "to decide"}`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * The morning notification: the day's meals, after a line about yesterday when
 * it was never closed (the evening reminder is easily missed). Null when there
 * is nothing to say.
 */
export function morningMessage(text: string | null, yesterdayOpen: boolean): { title: string; body: string } | null {
  if (!yesterdayOpen) return text ? { title: "Today's plan", body: text } : null;
  if (!text) return { title: "Yesterday isn't closed yet", body: "Take what was eaten yesterday out of the inventory. It takes a minute." };
  return { title: "Today's plan", body: `Yesterday isn't closed yet.\n${text}` };
}

const MEAT = /\b(chicken|beef|pork|turkey|lamb|veal|duck|steak|roast|ribs?|chops?|mince|sausages?|bacon|shrimp|prawns?|salmon|cod|tilapia|haddock|halibut|trout|tuna|fish|scallops?|mussels|crab|lobster)\b/i;
const NOT_THAWED = /broth|stock|bouillon|soup|gravy|sauce|canned|tinned/i;
const NOISE = new Set(["boneless", "skinless", "bone", "in", "skin", "on", "fresh", "frozen", "raw", "large", "medium", "small", "lean", "extra", "whole", "pieces", "piece", "the", "of", "and"]);

/** The words that say what a food is: lower case, plural endings and trimmings dropped, in order. */
function plainWords(name: string): string {
  return name.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/)
    .filter((word) => word && !NOISE.has(word))
    .map((word) => word.replace(/(es|s)$/, (ending) => (word.length - ending.length >= 3 ? "" : ending)))
    .sort()
    .join(" ");
}

function sameFood(ingredient: DigestIngredient, item: DigestStock): boolean {
  if (ingredient.ingredient_id && item.food_id && ingredient.ingredient_id === item.food_id) return true;
  const name = (ingredient.ingredient_name ?? "").trim().toLowerCase();
  if (!name) return false;
  if (item.food_name.trim().toLowerCase() === name) return true;
  const plain = plainWords(name);
  return plain !== "" && plain === plainWords(item.food_name);
}

/**
 * What to do tonight for the meals of the next two days: the recipes prepped
 * the night before (tomorrow's), and the meat and fish held only in the
 * freezer that their recipes use. Null when there is nothing to do.
 */
export function eveningText(input: {
  tomorrow: DigestSlot[];
  dayAfter: DigestSlot[];
  prepAheadRecipeIds: Set<string>;
  ingredients: DigestIngredient[];
  inventory: DigestStock[];
  /** Planned meals already made (the cook was recorded for them): nothing to prep or thaw for. */
  madeSlotIds?: Set<string>;
  /** "thaw:<week>:<item>:<day>" and "prep:<week>:<slot>": ticked off as done on the Today page. */
  doneKeys?: Set<string>;
  /** The house foods the meals are (frozen packs of leftovers), by inventory id: one kept in the freezer comes out. */
  packs?: DigestStock[];
}): string | null {
  const made = (slot: DigestSlot) => !!slot.id && !!input.madeSlotIds?.has(slot.id)
  const prepDone = (slot: DigestSlot) => !!slot.id && !!slot.week_start && !!input.doneKeys?.has(`prep:${slot.week_start}:${slot.id}`)
  const thawDone = (item: DigestStock, slot: DigestSlot) =>
    !!item.id && !!slot.week_start && slot.day_index != null && !!input.doneKeys?.has(`thaw:${slot.week_start}:${item.id}:${slot.day_index}`)
  const cooked = (slot: DigestSlot) => !!slot.recipe_id && !!slot.meal_name && !isLeftovers(slot) && slot.fill_source !== "ready_meal";
  const prep = input.tomorrow
    .filter((slot) => cooked(slot) && !made(slot) && !prepDone(slot) && slot.make_on_day == null && (input.prepAheadRecipeIds.has(slot.recipe_id!) || slot.fill_source === "make_ahead" || !!slot.make_day_before))
    .map((slot) => slot.meal_name!);
  const thaw: string[] = [];
  for (const slot of [...input.tomorrow, ...input.dayAfter].filter((slot) => cooked(slot) && !made(slot))) {
    for (const ingredient of input.ingredients) {
      if (ingredient.recipe_id !== slot.recipe_id || ingredient.ingredient_type !== "food") continue;
      const name = ingredient.ingredient_name ?? "";
      if (!MEAT.test(name) || NOT_THAWED.test(name)) continue;
      const held = input.inventory.filter((item) => sameFood(ingredient, item));
      if (held.length === 0 || held.some((item) => item.storage_location !== "freezer")) continue;
      // Taken out already, and ticked off for this meal
      if (held.some((item) => thawDone(item, slot))) continue;
      if (!thaw.includes(held[0].food_name)) thaw.push(held[0].food_name);
    }
  }
  for (const slot of [...input.tomorrow, ...input.dayAfter].filter((slot) => !!slot.ready_item_id && !slot.recipe_id)) {
    const pack = input.packs?.find((item) => item.id === slot.ready_item_id && item.storage_location === "freezer");
    if (!pack || thawDone(pack, slot)) continue;
    if (!thaw.includes(pack.food_name)) thaw.push(pack.food_name);
  }
  const parts = [
    prep.length > 0 ? `Prep tonight: ${[...new Set(prep)].join(", ")}.` : "",
    thaw.length > 0 ? `Take out of the freezer: ${thaw.join(", ")}.` : "",
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : null;
}
