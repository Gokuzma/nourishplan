// Sides the planner adds to a meal that needs one (migration 135): a main
// marked "needs a carb", "a veggie" or both gets a side recipe of that kind.
// Prefers what costs least to buy with the house's stock, varies the sides
// through the week, and pairs them with the dish (rice with a curry, bread
// with a soup). Leftovers of a meal get the side the meal was cooked with.

export type SideNeed = "none" | "carb" | "veggie" | "both";
export type SideKind = "carb" | "veggie";

export interface SideOption {
  id: string;
  name: string;
  kind: SideKind;
  // Dollars to buy for one serving after what is in the house
  buyCostPerServing: number;
}

export interface SideSlot {
  key: string;
  dayIndex: number;
  // Order of the slot in its day (Breakfast 0 … Snacks 3)
  slotOrder: number;
  mainName: string;
  need: SideNeed | null | undefined;
  // Leftovers of this slot: take the side it was cooked with
  leftoverOf?: string;
}

export interface SideMacros {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

// Which sides go with which dishes. The first pattern is matched against the
// side's name, the second against the main's.
const PAIRINGS: [RegExp, RegExp][] = [
  [/\brice\b/, /\b(curry|curried|stir[- ]?fry|teriyaki|thai|indian|korean|chinese|tikka|masala|butter chicken|adobo|kung pao|szechuan|sichuan|sweet and sour|orange chicken|bulgogi|katsu|dal|dahl|korma|vindaloo|jambalaya|gumbo|fajita|burrito bowl)\b/],
  [/\b(potato|potatoes|fries|mash)\b/, /\b(steak|roast|chops?|meatloaf|schnitzel|sausages?|ribs|brisket|pot roast|cod|haddock|fish|salmon|burgers?)\b/],
  [/\b(bread|buns?|rolls?|baguette|naan|focaccia|biscuits?|cornbread|garlic bread)\b/, /\b(soup|stew|chili|chilli|chowder|bisque|minestrone|goulash)\b/],
  [/\bnaan\b/, /\b(curry|tikka|masala|butter chicken|korma|dal|dahl)\b/],
  [/\bcouscous\b/, /\b(moroccan|tagine|mediterranean|greek|shawarma|souvlaki|kofta|harissa|lamb)\b/],
  [/\b(pasta|noodles?|spaghetti|orzo)\b/, /\b(meatballs?|parm|parmesan|marsala|piccata|italian|scampi)\b/],
  [/\bsalad\b/, /\b(pasta|lasagna|lasagne|pizza|spaghetti|ziti|ravioli|parm|parmesan|casserole|quiche|burgers?)\b/],
  [/\b(broccoli|bok choy|snap peas|edamame)\b/, /\b(teriyaki|stir[- ]?fry|chinese|korean|thai|sesame|ginger|orange chicken|bulgogi)\b/],
  [/\b(green beans|carrots?|asparagus|brussels)\b/, /\b(roast|steak|chops?|meatloaf|salmon|chicken breast|turkey|ham)\b/],
];

export function pairsWith(sideName: string, mainName: string): boolean {
  const side = sideName.toLowerCase();
  const main = mainName.toLowerCase();
  return PAIRINGS.some(([sidePattern, mainPattern]) => sidePattern.test(side) && mainPattern.test(main));
}

function kindsNeeded(need: SideNeed | null | undefined): SideKind[] {
  if (need === "carb") return ["carb"];
  if (need === "veggie") return ["veggie"];
  if (need === "both") return ["carb", "veggie"];
  return [];
}

// Lower is better. A dollar of buying weighs about as much as one earlier use
// this week; a side on the day before (or the same day) counts extra, and a
// good pairing outweighs a couple of dollars.
function score(option: SideOption, slot: SideSlot, usedOnDays: Map<string, number[]>): number {
  const days = usedOnDays.get(option.id) ?? [];
  const nearby = days.filter((day) => Math.abs(day - slot.dayIndex) <= 1).length;
  return option.buyCostPerServing + 1.5 * days.length + 2.5 * nearby - (pairsWith(option.name, slot.mainName) ? 2.5 : 0);
}

// The sides for each slot that needs some, keyed by slot key. A slot gets no
// side of a kind the household has no recipe for.
export function pickSides(slots: SideSlot[], options: SideOption[]): Map<string, SideOption[]> {
  const picked = new Map<string, SideOption[]>();
  const usedOnDays = new Map<string, number[]>();
  const ordered = [...slots].sort((a, b) => a.dayIndex - b.dayIndex || a.slotOrder - b.slotOrder || a.key.localeCompare(b.key));
  const slotKeys = new Set(slots.map((slot) => slot.key));

  for (const slot of ordered) {
    // Leftovers of a meal this run plans follow that meal's sides (below)
    if (slot.leftoverOf && slotKeys.has(slot.leftoverOf)) continue;
    const sides: SideOption[] = [];
    for (const kind of kindsNeeded(slot.need)) {
      const choices = options.filter((option) => option.kind === kind);
      if (choices.length === 0) continue;
      const best = choices
        .map((option) => ({ option, value: score(option, slot, usedOnDays) }))
        .sort((a, b) => a.value - b.value || a.option.name.localeCompare(b.option.name))[0].option;
      sides.push(best);
      usedOnDays.set(best.id, [...(usedOnDays.get(best.id) ?? []), slot.dayIndex]);
    }
    if (sides.length > 0) picked.set(slot.key, sides);
  }

  for (const slot of ordered) {
    if (!slot.leftoverOf || !slotKeys.has(slot.leftoverOf)) continue;
    const sides = picked.get(slot.leftoverOf);
    if (sides && sides.length > 0) picked.set(slot.key, sides);
  }
  return picked;
}

// Nutrition of one serving of a recipe from its ingredients (per 100 g values).
export function sideMacrosPerServing(
  ingredients: { quantity_grams: number; calories_per_100g: number; protein_per_100g: number; fat_per_100g: number; carbs_per_100g: number }[],
  servings: number,
): SideMacros {
  const per = (field: "calories_per_100g" | "protein_per_100g" | "fat_per_100g" | "carbs_per_100g") =>
    ingredients.reduce((sum, ing) => sum + (Number(ing.quantity_grams) || 0) * (Number(ing[field]) || 0) / 100, 0) / Math.max(1, servings || 1);
  const round1 = (value: number) => Math.round(value * 10) / 10;
  return {
    calories: Math.round(per("calories_per_100g")),
    protein_g: round1(per("protein_per_100g")),
    carbs_g: round1(per("carbs_per_100g")),
    fat_g: round1(per("fat_per_100g")),
  };
}
