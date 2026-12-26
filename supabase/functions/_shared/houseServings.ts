// How much of a food from the house (a box of Kraft Dinner, a bag of chicken
// strips, a leftover pack) a meal takes, in round amounts and never more than
// the house holds. Shared by the app's plan and the planner, so both count a
// ready meal the same way.
import { guestServing } from "./guests.ts";
import { slotShare } from "./planPortions.ts";

/** A food from the house, as far as portions need it: how it is counted. */
export interface HouseItem {
  unit: string;
  servings_per_unit?: number | null;
  /** Leftovers packed away (a frozen pack of a dish): always shared out of, never one each. */
  is_leftover?: boolean | null;
  /** Servings of it in the house now; null or missing when that cannot be told. */
  servings_left?: number | null;
}

// An item that holds this many servings or more is shared out of (a box of Kraft Dinner, a can
// of peaches); one that holds less is eaten whole, one each (a waffle, a snack bag, a frozen pack)
const SHARED_CONTAINER = 2;

/** True for a food from the house that is shared out of (a box, a can, a leftover pack), not eaten one each. */
export function isSharedHouseItem(item: HouseItem): boolean {
  if (item.unit !== "units" || item.is_leftover) return true;
  return (Number(item.servings_per_unit) > 0 ? Number(item.servings_per_unit) : 1) >= SHARED_CONTAINER;
}

/**
 * The servings of a food from the house each eater should get at a meal, before rounding. With
 * meal-sized servings (`fullCalories` set), a thing shared out of is as much as the meal should give
 * its eaters (2 boxes of Kraft Dinner for a dinner); a thing eaten one each, or any food when
 * portions are fitted to targets, goes by each person's portion.
 */
export function houseWanted(
  item: HouseItem,
  caloriesPerServing: number,
  eaterIds: string[],
  slotName: string,
  portions: Map<string, number>,
  shares: Map<string, number>,
  fullCalories: number | null,
): Map<string, number> {
  if (fullCalories === null || !isSharedHouseItem(item) || !(caloriesPerServing > 0)) return portions;
  return new Map(eaterIds.map((id) => [id, ((shares.get(id) ?? guestServing(id) ?? 1) * slotShare(slotName) * fullCalories) / caloriesPerServing]));
}

/**
 * Each eater's servings of a food from the house, in round amounts. A container shared out of
 * (Kraft Dinner) is made a whole number of times, and people get their share of it: 2 boxes for two
 * parents and a child at half are 2/5, 2/5 and 1/5. Things eaten one at a time are whole ones each,
 * and nobody eating gets none. A bag that holds far more than the meal wants is not made whole:
 * each takes round servings out of it. `total`, set by hand, is shared the same way. `portions` are
 * the servings wanted (houseWanted), `shares` the family servings (1, 1, 1/2). `left` is what the
 * house still holds for this meal: no more than that is planned, and what there is gets shared.
 */
export function houseServings(
  item: HouseItem,
  eaterIds: string[],
  portions: Map<string, number>,
  shares: Map<string, number>,
  total: number | null,
  left: number | null = null,
): Map<string, number> {
  const perUnit = item.unit === "units" ? (Number(item.servings_per_unit) > 0 ? Number(item.servings_per_unit) : 1) : null;
  const portionOf = (id: string) => portions.get(id) ?? guestServing(id) ?? 1;
  const shareOf = (id: string) => shares.get(id) ?? portionOf(id);
  const shareSum = eaterIds.reduce((sum, id) => sum + shareOf(id), 0);
  if (eaterIds.length === 0 || shareSum <= 0) return new Map();
  const byShare = (amount: number) => new Map(eaterIds.map((id) => [id, (amount * shareOf(id)) / shareSum] as [string, number]));
  // A total set by hand is the household's word; otherwise the house's stock is the most there is
  const most = total === null && left !== null && left > 0 ? left : null;
  const fits = (planned: Map<string, number>) => most === null || [...planned.values()].reduce((sum, value) => sum + value, 0) <= most + 1e-6;

  if (!isSharedHouseItem(item) && perUnit !== null) {
    // One at a time: whole ones each, at least one
    const pieces = total !== null ? Math.round(total / perUnit) : null;
    const each = new Map(eaterIds.map((id) => {
      const exact = pieces !== null ? (pieces * shareOf(id)) / shareSum : portionOf(id) / perUnit;
      return [id, Math.max(1, Math.round(exact)) * perUnit] as [string, number];
    }));
    return fits(each) ? each : byShare(most!);
  }
  // Shared out of: a whole number of containers (or whole servings, for food by weight)
  const wanted = eaterIds.reduce((sum, id) => sum + portionOf(id), 0);
  const step = perUnit ?? 1;
  const whole = Math.max(1, Math.round(wanted / step)) * step;
  // A big bag (15 servings of chicken strips for a lunch that wants 7) is not finished at one
  // meal: when whole containers miss the meal by more than a third, each takes round servings
  if (total === null && perUnit !== null && !item.is_leftover && Math.abs(whole - wanted) > wanted / 3) {
    const each = new Map(eaterIds.map((id) => [id, Math.max(0.5, Math.round(portionOf(id) * 2) / 2)] as [string, number]));
    if (fits(each)) return each;
    // Less than that in the bag: each person's share of it, down to the half serving
    const halves = new Map(eaterIds.map((id) => [id, Math.floor(((most! * shareOf(id)) / shareSum) * 2 + 1e-6) / 2] as [string, number]));
    return [...halves.values()].every((servings) => servings > 0) ? halves : byShare(most!);
  }
  if (total !== null) return byShare(total);
  if (most !== null && whole > most + 1e-6) {
    // Fewer in the house than the meal would take: the whole containers that are there
    const there = Math.floor(most / step + 1e-6) * step;
    return byShare(there >= step ? there : most);
  }
  return byShare(whole);
}
