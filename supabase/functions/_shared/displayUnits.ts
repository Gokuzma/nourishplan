// Recipe ingredients carry a human amount ("2", "1 cup", "3 cloves") next to
// quantity_grams. Grams stay the truth for nutrition/cost/inventory.

export const DISPLAY_UNIT_SCHEMA = `"display_amount": number, "display_unit": string`;

export const DISPLAY_UNIT_RULES =
  `For every ingredient also give "display_amount" and "display_unit": how a normal home recipe writes the amount, matching quantity_grams. ` +
  `Counted whole things (eggs, onions, apples, potatoes, tortillas, chicken thighs) → display_unit "" and the count, e.g. 2 eggs = {"display_amount": 2, "display_unit": ""}; add a size word only if it matters ("large"). ` +
  `Garlic → "clove"; bread/cheese slices → "slice"; canned goods → "can (398 ml)" style, with the size of the can the grams come from: a can's contents weigh about its ml, and about 60% of that drained ` +
  `(240 g of drained beans is 1 "can (398 ml)", 400 g of tomatoes is 1 "can (398 ml)", 800 g is 1 "can (796 ml)", 170 g of tomato paste is 1 "can (156 ml)"); never a can far bigger than quantity_grams; ` +
  `herbs → "bunch" or "tbsp". ` +
  `Liquids (broth, milk, cream, water, oil), grains, flours, sugar, sauces, spices → "cup", "tbsp" or "tsp" with kitchen fractions (0.25, 0.33, 0.5, 0.75) — 180 ml broth is 0.75 "cup", 60 ml oil is 0.25 "cup"; only liquids over 4 cups use "L". ` +
  `Chopped vegetables, florets, leafy greens, berries, shredded cheese → "cup" (200 g broccoli ≈ 2 "cup"); whole vegetables and fruit → a count; ` +
  `only meat, fish, tofu, pasta and baby carrots/potatoes by the bag use "g" or "kg". ` +
  `Always singular unit words ("cup", not "cups").`;

const MAX_UNIT_CHARS = 30;

/**
 * False when a label cannot be the weight it stands for: a can far bigger than its
 * grams ("1 can (796 ml)" for 240 g), or kilograms written for an amount in pounds
 * ("1.75 kg" for 793 g). The cook would follow the label and make double.
 */
export function displayFitsGrams(amount: number, unit: string, grams: number): boolean {
  if (!(amount > 0) || !(grams > 0)) return true;
  const each = grams / amount;
  const lowered = unit.toLowerCase();
  if (lowered === "kg") return each >= 900 && each <= 1100;
  if (lowered === "g") return each >= 0.9 && each <= 1.1;
  const packMl = /^(can|jar|bottle|carton|package|bag|box|tub|container)\b.*?([\d.]+) ?ml/.exec(lowered);
  if (packMl) {
    const ml = Number(packMl[2]);
    // Drained beans weigh about 60% of the can; nothing weighs under 40% or much over its volume
    return !(ml > 0) || (each >= ml * 0.4 && each <= ml * 1.4);
  }
  return true;
}

/** `grams`: the ingredient's quantity_grams; a label that cannot be that weight is dropped, and the grams are shown. */
export function sanitizeDisplayUnit(raw: unknown, grams?: number): { display_amount: number | null; display_unit: string | null } {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const amount = typeof o.display_amount === "number" && isFinite(o.display_amount) && o.display_amount > 0 &&
      o.display_amount <= 10000
    ? Math.round(o.display_amount * 1000) / 1000
    : null;
  if (amount === null || typeof o.display_unit !== "string") return { display_amount: null, display_unit: null };
  let unit = o.display_unit.trim().slice(0, MAX_UNIT_CHARS);
  unit = unit === "l" ? "L" : unit.toLowerCase().replace(/\bl\b/g, "L").replace(/(\d)\s*ml\b/g, "$1 ml");
  // Singular unit words ("cups" → "cup"), leaving abbreviations alone.
  unit = unit.replace(/^(cup|clove|slice|can|jar|bunch|pinch|sprig|stalk|piece|package|bag|head)(e?s)\b/, "$1");
  if (grams !== undefined && !displayFitsGrams(amount, unit, grams)) return { display_amount: null, display_unit: null };
  return { display_amount: amount, display_unit: unit };
}
