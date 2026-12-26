// Portions: how much of each planned meal each person eats, and so how much of
// each recipe to cook and buy. One person's portion is the same number of
// recipe servings at every meal, sized so the meals planned for them add up to
// their calorie target. The Plan page, the grocery list and the planner's cost
// estimate all use these functions, so they agree.

import { guestServing } from "./guests.ts";

export interface Macros {
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
}

export interface PortionMember {
  id: string;
  // Daily targets; a member with no calorie target eats one serving.
  calories: number | null;
  protein_g?: number | null;
  carbs_g?: number | null;
  fat_g?: number | null;
  // Served the same portions as this other member, when set.
  sameAs?: string | null;
  // Served this fixed fraction of the household's full portion at every meal
  // (a child: 2/3), whatever their own targets say. Wins over sameAs.
  fraction?: number | null;
}

export interface PlannedMeal {
  slot_name: string;
  // One serving of the meal planned for this slot.
  perServing: Macros;
  // The people eating it.
  eaterIds: string[];
  // A meal eaten away from home: one serving as described, whatever the
  // person's portion of the home-cooked meals is.
  fixed?: boolean;
  // A side eaten with another meal in the same slot: it adds food but not a
  // second share of the day (the slot is already counted by its main meal).
  side?: boolean;
}

export interface MemberWeek {
  // Servings of each meal. Kept between MIN_PORTION and MAX_PORTION.
  servings: number;
  // Share of the target that the planned meals give at that portion (1 = on
  // target), for the part of the week that is planned; null with no target.
  percent: { calories: number | null; protein: number | null; carbs: number | null; fat: number | null };
  // What the plan cannot give this person. Calories are short only when the
  // portion would have to be larger than MAX_PORTION.
  short: ("calories" | "protein")[];
  // The portion in family servings: 1 is the household's full portion (a
  // parent's), a child served a fraction of it has that fraction. Null when
  // nobody's portion is worked out from targets.
  share: number | null;
}

export const MIN_PORTION = 0.5;
export const MAX_PORTION = 2;
export const SHORT_BELOW = 0.9;

// Share of a day's food each meal carries. A week with only dinners planned
// is measured against the dinner share of the target, not the whole day.
const SLOT_SHARE: Record<string, number> = { Breakfast: 0.25, Lunch: 0.3, Dinner: 0.35, Snacks: 0.1, Snack: 0.1 };
const DEFAULT_SLOT_SHARE = 0.25;

/** The share of a day's food the meal in this slot carries: 0.35 for dinner. */
export function slotShare(slotName: string): number {
  return SLOT_SHARE[slotName] ?? DEFAULT_SLOT_SHARE;
}

// What one meal in this slot should give a person with these daily targets:
// the slot's share of each. Shown on a meal left open to decide on the day.
export function mealTargets(member: PortionMember, slotName: string): { calories: number | null; protein: number | null; carbs: number | null; fat: number | null } {
  const share = SLOT_SHARE[slotName] ?? DEFAULT_SLOT_SHARE;
  const part = (daily: number | null | undefined) => (daily && daily > 0 ? daily * share : null);
  return { calories: part(member.calories), protein: part(member.protein_g), carbs: part(member.carbs_g), fat: part(member.fat_g) };
}

const hasFraction = (member: PortionMember) => !!member.fraction && member.fraction > 0;

export function planWeek(meals: PlannedMeal[], members: PortionMember[]): Map<string, MemberWeek> {
  const week = new Map<string, MemberWeek>();
  // Members followed by someone else are worked out first, whatever the order given,
  // and members served a fraction last, once the full portion is known
  const followedIds = new Set(members.map((member) => member.sameAs).filter((id): id is string => !!id));
  const own = members.filter((member) => !hasFraction(member));
  const ordered = [
    ...own.filter((member) => followedIds.has(member.id) && !member.sameAs),
    ...own.filter((member) => !(followedIds.has(member.id) && !member.sameAs)),
    ...members.filter(hasFraction),
  ];
  // The household's full portion: the largest portion worked out from someone's own targets
  let full: number | null = null;
  for (const member of ordered) {
    if (hasFraction(member) && full === null) {
      for (const other of own) {
        const worked = week.get(other.id);
        if (worked && worked.percent.calories !== null) full = Math.max(full ?? 0, worked.servings);
      }
      // Nobody's portion comes from targets: one serving is the full portion
      if (full === null) full = 1;
    }
    const eaten = meals.filter((meal) => meal.perServing.calories > 0 && meal.eaterIds.includes(member.id));
    // Home-cooked meals scale with the person's portion; meals out do not.
    const oneServing: Macros = { calories: 0, protein: 0, fat: 0, carbs: 0 };
    const out: Macros = { calories: 0, protein: 0, fat: 0, carbs: 0 };
    let days = 0;
    for (const meal of eaten) {
      const sum = meal.fixed ? out : oneServing;
      sum.calories += meal.perServing.calories;
      sum.protein += meal.perServing.protein;
      sum.fat += meal.perServing.fat;
      sum.carbs += meal.perServing.carbs;
      if (!meal.side) days += SLOT_SHARE[meal.slot_name] ?? DEFAULT_SLOT_SHARE;
    }

    const kcalTarget = member.calories && member.calories > 0 ? member.calories : null;
    const fixedShare = hasFraction(member) && full !== null ? member.fraction! : null;
    if ((kcalTarget === null || eaten.length === 0) && fixedShare === null) {
      week.set(member.id, { servings: 1, percent: { calories: null, protein: null, carbs: null, fat: null }, short: [], share: null });
      continue;
    }

    // The home-cooked meals make up what the meals out leave of the target.
    // Someone served the same as another member takes that member's portion
    // (a member who follows someone who follows someone else keeps their own).
    const followed = member.sameAs ? week.get(member.sameAs) : undefined;
    const servings = fixedShare !== null
      ? full! * fixedShare
      : followed
      ? followed.servings
      : oneServing.calories > 0
        ? Math.min(MAX_PORTION, Math.max(MIN_PORTION, ((kcalTarget ?? 0) * days - out.calories) / oneServing.calories))
        : 1;
    const percentOf = (perServingTotal: number, outTotal: number, dailyTarget: number | null | undefined) =>
      dailyTarget && dailyTarget > 0 && days > 0 ? (servings * perServingTotal + outTotal) / (dailyTarget * days) : null;
    const percent = {
      calories: percentOf(oneServing.calories, out.calories, kcalTarget),
      protein: percentOf(oneServing.protein, out.protein, member.protein_g),
      carbs: percentOf(oneServing.carbs, out.carbs, member.carbs_g),
      fat: percentOf(oneServing.fat, out.fat, member.fat_g),
    };
    const short: ("calories" | "protein")[] = [];
    if (percent.calories !== null && percent.calories < SHORT_BELOW) short.push("calories");
    if (percent.protein !== null && percent.protein < SHORT_BELOW) short.push("protein");
    week.set(member.id, { servings, percent, short, share: fixedShare });
  }
  // Family servings for everyone else, now that the full portion is known
  const fullPortion = full ?? Math.max(0, ...[...week.values()].filter((worked) => worked.percent.calories !== null).map((worked) => worked.servings));
  for (const worked of week.values()) {
    if (worked.share === null && fullPortion > 0 && worked.percent.calories !== null) worked.share = worked.servings / fullPortion;
  }
  return week;
}

// One recipe serving of a meal in family servings: a parent's portion of
// 1.7 recipe servings is 1 family serving, so 1 recipe serving is 1/1.7.
export function familyServing(week: Map<string, MemberWeek>): number | null {
  for (const worked of week.values()) {
    if (worked.share && worked.share > 0) return worked.servings / worked.share;
  }
  return null;
}

// Recipe servings to cook for a meal: the portions of the people eating it,
// plus extra portions (leftovers, packed meals) at the household's average
// portion. A guest eats a guest's serving; anyone else not in `week` eats one.
export function servingsToCook(eaterIds: string[], extraPortions: number, week: Map<string, MemberWeek>): number {
  let servings = 0;
  for (const id of eaterIds) servings += week.get(id)?.servings ?? guestServing(id) ?? 1;
  if (extraPortions > 0) {
    let total = 0;
    for (const member of week.values()) total += member.servings;
    servings += extraPortions * (week.size > 0 ? total / week.size : 1);
  }
  return servings;
}

// The largest protein shortfall of any member, as a share of target (0 = none short).
export function worstProteinShortfall(week: Map<string, MemberWeek>): number {
  let worst = 0;
  for (const member of week.values()) {
    if (member.percent.protein !== null) worst = Math.max(worst, SHORT_BELOW - member.percent.protein);
  }
  return Math.max(0, worst);
}
