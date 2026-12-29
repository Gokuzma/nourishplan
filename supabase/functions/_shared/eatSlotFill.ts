// Deterministic fill for "Eat" (consume) slots: an Eat slot may only hold food
// that will actually exist — leftovers of a meal cooked earlier in the week, or a
// ready meal from inventory. Otherwise the AI's recipe stays, labelled make-ahead.
// Quick slots the AI left empty may take a ready meal.
// Members marked Packed (eating away, taking a meal along) get a portion from
// the same places.

export const SLOT_ORDER = ["Breakfast", "Lunch", "Dinner", "Snacks"];

// A Cook slot can stretch to two later meals, as long as the extra portions are
// no more than the people it is cooked for (a double batch at most); a Batch
// slot is cooked to cover more.
const SOURCE_CAPACITY: Record<string, number> = { prep: 2, batch: 3 };
const MAX_LEFTOVER_DAYS = 3;
// One dinner is on the table twice at most: cooked, and its leftovers once.
// Portions packed for one person do not count, nor does a Batch meal, which is
// cooked to cover more.
const MAX_TABLE_LEFTOVERS = 1;

export interface PlanSlotInput {
  day_index: number;
  slot_name: string;
  status: string;
  recipe_id: string | null;
  // Members eating this meal at home.
  eaters: number;
  // Members eating this meal away from home who take a portion with them.
  packed?: number;
  // People from outside the household among the eaters: a meal with company is
  // not made of leftovers.
  guests?: number;
}

export interface ReadyMealInput {
  id: string;
  name: string;
  storage_location: string;
  slots: string[];
  servings: number;
  expires_at: string | null;
  use_up?: boolean | null;
}

// Still fine to plan with on `day` (YYYY-MM-DD): no date, not yet past it, or
// marked "use this up". A best-before date is not a spoil date, and marking an
// item past its date says the household checked it and it is still good.
export function stillUsable(item: { expires_at: string | null; use_up?: boolean | null }, day: string): boolean {
  return item.use_up === true || !item.expires_at || item.expires_at >= day;
}

export interface SlotFill {
  fill_source: "leftover" | "ready_meal" | "make_ahead";
  fill_note: string;
  recipe_id: string | null;
  ready_meal_id: string | null;
}

// What a packed member takes when the people at home cook a fresh meal.
export interface PackedFill {
  packed_source: "leftover" | "ready_meal" | "none";
  packed_note: string;
  recipe_id: string | null;
  ready_meal_id: string | null;
}

export interface EatFillResult {
  fills: Map<string, SlotFill>;
  extraPortions: Map<string, number>;
  readyMealServingsUsed: Map<string, number>;
  // The servings each slot filled with a ready meal takes of it, by slot key.
  readyMealServingsBySlot: Map<string, number>;
  packedFills: Map<string, PackedFill>;
  // Cooked meals whose extra portions feed someone eating away from home.
  packedSources: Set<string>;
}

export function slotKey(dayIndex: number, slotName: string): string {
  return `${dayIndex}|${slotName}`;
}

function mealKind(slotName: string): string {
  return slotName === "Lunch" || slotName === "Dinner" ? "main" : slotName;
}

function timeIndex(dayIndex: number, slotName: string): number {
  return dayIndex * SLOT_ORDER.length + SLOT_ORDER.indexOf(slotName);
}

function locationLabel(location: string): string {
  return location.charAt(0).toUpperCase() + location.slice(1);
}

// The note on a slot filled with a ready meal: where it is kept and how many
// of its servings the meal uses ("Freezer · uses 2 of 4").
export function readyMealNote(storageLocation: string, needed: number, servings: number): string {
  return `${locationLabel(storageLocation)} · uses ${needed} of ${servings}`;
}

// slotDates[i] is the ISO date of day i; ready meals are not placed on days
// before `today` (already eaten) or after they expire.
export function fillEatSlots(
  slots: PlanSlotInput[],
  readyMeals: ReadyMealInput[],
  dayNames: string[],
  isUnsafe: (name: string) => boolean,
  slotDates?: string[],
  today?: string,
  // The servings of a ready meal the people at a slot would eat (`want`: a
  // box of Kraft Dinner is more than one serving each), and the fewest that
  // still make a meal of it there (`least`). Without it, one each.
  servingsFor?: (meal: ReadyMealInput, slot: PlanSlotInput) => { want: number; least: number },
): EatFillResult {
  const fills = new Map<string, SlotFill>();
  const extraPortions = new Map<string, number>();
  const readyMealServingsUsed = new Map<string, number>();
  const readyMealServingsBySlot = new Map<string, number>();
  const packedFills = new Map<string, PackedFill>();
  const packedSources = new Set<string>();
  const sourceUses = new Map<string, number>();
  const tableUses = new Map<string, number>();

  const ordered = [...slots]
    .filter((s) => SLOT_ORDER.includes(s.slot_name))
    .sort((a, b) => timeIndex(a.day_index, a.slot_name) - timeIndex(b.day_index, b.slot_name));

  // What the meal takes of a ready meal: for the people at the table, the
  // amount they would eat; for packed portions, one each.
  const wanted = (meal: ReadyMealInput, slot: PlanSlotInput, needed: number, atTable: boolean): number =>
    atTable && servingsFor ? Math.max(0.5, servingsFor(meal, slot).want) : needed;
  const leftOf = (meal: ReadyMealInput): number => meal.servings - (readyMealServingsUsed.get(meal.id) ?? 0);
  // The house must hold enough for the meal. Sized by what people eat, they
  // share what there is, as long as that still makes a meal.
  const enoughFor = (meal: ReadyMealInput, slot: PlanSlotInput, needed: number, atTable: boolean): boolean => {
    if (!(atTable && servingsFor)) return leftOf(meal) >= needed;
    const { want, least } = servingsFor(meal, slot);
    return Math.min(Math.max(0.5, want), leftOf(meal)) + 1e-6 >= least;
  };

  function pickReadyMeal(slot: PlanSlotInput, needed: number, atTable = true): ReadyMealInput | null {
    const slotDate = slotDates?.[slot.day_index];
    if (slotDate && today && slotDate < today) return null;
    const candidates = readyMeals.filter((m) =>
      (!slotDate || stillUsable(m, slotDate)) &&
      m.slots.includes(slot.slot_name) &&
      enoughFor(m, slot, needed, atTable) &&
      !isUnsafe(m.name)
    );
    candidates.sort((a, b) => {
      // Snacks rotate: one not yet used this week comes before one that has been
      if (slot.slot_name === "Snacks") {
        const usedA = readyMealServingsUsed.get(a.id) ?? 0;
        const usedB = readyMealServingsUsed.get(b.id) ?? 0;
        if (usedA !== usedB) return usedA - usedB;
      }
      if (a.expires_at && b.expires_at && a.expires_at !== b.expires_at) return a.expires_at < b.expires_at ? -1 : 1;
      if (a.expires_at && !b.expires_at) return -1;
      if (!a.expires_at && b.expires_at) return 1;
      const leftA = a.servings - (readyMealServingsUsed.get(a.id) ?? 0);
      const leftB = b.servings - (readyMealServingsUsed.get(b.id) ?? 0);
      return leftB - leftA;
    });
    return candidates[0] ?? null;
  }

  // Records the servings taken and returns the note describing them.
  function takeReadyMeal(meal: ReadyMealInput, slot: PlanSlotInput, needed: number, atTable = true): string {
    const taken = Math.round(Math.min(wanted(meal, slot, needed, atTable), leftOf(meal)) * 10) / 10;
    readyMealServingsUsed.set(meal.id, (readyMealServingsUsed.get(meal.id) ?? 0) + taken);
    if (atTable) readyMealServingsBySlot.set(slotKey(slot.day_index, slot.slot_name), taken);
    return readyMealNote(meal.storage_location, taken, meal.servings);
  }

  // The latest meal cooked before this one that can still spare leftovers.
  function findSource(slot: PlanSlotInput, portions: number, atTable: boolean): PlanSlotInput | undefined {
    const here = timeIndex(slot.day_index, slot.slot_name);
    return ordered
      .filter((s) =>
        (s.status === "prep" || s.status === "batch") &&
        s.recipe_id &&
        !fills.has(slotKey(s.day_index, s.slot_name)) &&
        mealKind(s.slot_name) === mealKind(slot.slot_name) &&
        timeIndex(s.day_index, s.slot_name) < here &&
        slot.day_index - s.day_index <= MAX_LEFTOVER_DAYS &&
        (sourceUses.get(slotKey(s.day_index, s.slot_name)) ?? 0) < SOURCE_CAPACITY[s.status] &&
        (!atTable || s.status === "batch" || (tableUses.get(slotKey(s.day_index, s.slot_name)) ?? 0) < MAX_TABLE_LEFTOVERS) &&
        (s.status === "batch" ||
          (extraPortions.get(slotKey(s.day_index, s.slot_name)) ?? 0) + portions <= Math.max(1, s.eaters + (s.packed ?? 0)))
      )
      .sort((a, b) => timeIndex(b.day_index, b.slot_name) - timeIndex(a.day_index, a.slot_name))[0];
  }

  function takeFromSource(source: PlanSlotInput, portions: number, forPacked: boolean) {
    const sourceKey = slotKey(source.day_index, source.slot_name);
    sourceUses.set(sourceKey, (sourceUses.get(sourceKey) ?? 0) + 1);
    extraPortions.set(sourceKey, (extraPortions.get(sourceKey) ?? 0) + portions);
    if (forPacked) packedSources.add(sourceKey);
  }

  function leftoverNote(source: PlanSlotInput): string {
    return `from ${dayNames[source.day_index]} ${source.slot_name.toLowerCase()}`;
  }

  function fillPacked(slot: PlanSlotInput, portions: number): PackedFill {
    const source = findSource(slot, portions, false);
    if (source) {
      takeFromSource(source, portions, true);
      return { packed_source: "leftover", packed_note: leftoverNote(source), recipe_id: source.recipe_id, ready_meal_id: null };
    }
    const meal = pickReadyMeal(slot, portions, false);
    if (meal) {
      return { packed_source: "ready_meal", packed_note: takeReadyMeal(meal, slot, portions, false), recipe_id: null, ready_meal_id: meal.id };
    }
    return { packed_source: "none", packed_note: "", recipe_id: null, ready_meal_id: null };
  }

  for (const slot of ordered) {
    const key = slotKey(slot.day_index, slot.slot_name);
    const packed = slot.packed ?? 0;
    // At an Eat meal, or one where the only eaters are packed, everyone shares
    // the same ready-made food.
    const readyMade = slot.status === "consume" || slot.status === "packed";

    if (packed > 0 && !readyMade) {
      packedFills.set(key, fillPacked(slot, packed));
    }

    if (slot.status === "quick") {
      if (!slot.recipe_id) {
        const needed = Math.max(1, slot.eaters);
        const meal = pickReadyMeal(slot, needed);
        if (meal) {
          fills.set(key, { fill_source: "ready_meal", fill_note: takeReadyMeal(meal, slot, needed), recipe_id: null, ready_meal_id: meal.id });
        }
      }
      continue;
    }
    if (!readyMade) continue;

    const people = Math.max(1, slot.eaters + packed);
    const atTable = slot.eaters > 0;
    const source = slot.guests ? undefined : findSource(slot, people, atTable);
    if (source) {
      const sourceKey = slotKey(source.day_index, source.slot_name);
      if (atTable) tableUses.set(sourceKey, (tableUses.get(sourceKey) ?? 0) + 1);
      takeFromSource(source, people, packed > 0);
      fills.set(key, { fill_source: "leftover", fill_note: leftoverNote(source), recipe_id: source.recipe_id, ready_meal_id: null });
      continue;
    }

    const meal = pickReadyMeal(slot, people);
    if (meal) {
      fills.set(key, { fill_source: "ready_meal", fill_note: takeReadyMeal(meal, slot, people), recipe_id: null, ready_meal_id: meal.id });
      continue;
    }

    if (slot.recipe_id) {
      fills.set(key, {
        fill_source: "make_ahead",
        fill_note: "prep ahead",
        recipe_id: slot.recipe_id,
        ready_meal_id: null,
      });
    }
  }

  return { fills, extraPortions, readyMealServingsUsed, readyMealServingsBySlot, packedFills, packedSources };
}

// Servings a ready-meal inventory row provides: units × servings per unit
// (default 1), or weight / serving size.
export const DEFAULT_SERVING_GRAMS = 350;

export function readyMealServings(
  quantity: number,
  unit: string,
  servingGrams: number | null,
  servingsPerUnit: number | null = null,
  unitSize: number | null = null,
): number {
  if (unit === "units") {
    if (servingsPerUnit && servingsPerUnit > 0) return Math.floor(quantity * servingsPerUnit + 1e-9);
    // A part-used container (a quarter of a 570 g box of cereal) counts its
    // servings by weight; without a size, each unit is one serving
    if (unitSize && unitSize > 0 && servingGrams && servingGrams > 0) return Math.floor((quantity * unitSize) / servingGrams + 1e-9);
    return Math.floor(quantity + 1e-9);
  }
  const grams = unit === "kg" ? quantity * 1000 : unit === "g" ? quantity : unit === "L" ? quantity * 1000 : quantity;
  return Math.floor(grams / (servingGrams && servingGrams > 0 ? servingGrams : DEFAULT_SERVING_GRAMS));
}
