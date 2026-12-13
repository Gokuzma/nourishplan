// Looking up the nutrition label of a food added to the inventory without one.
// The scheduled-tasks function ("labels" task) picks up rows marked
// label_lookup = 'pending' (migration 137), tries a label the household saved
// for the same food before, then searches the web for the package's Canadian
// Nutrition Facts, and writes what it found scaled to the item's own serving.

import { LARGE_MODEL, modelParams } from "./claudeModels.ts";

export interface LabelItem {
  id: string;
  household_id: string;
  food_name: string;
  brand: string | null;
  quantity_remaining: number;
  unit: string;
  unit_size: number | null;
  unit_size_unit: string | null;
  serving_grams: number | null;
  serving_unit: string | null;
  serving_description: string | null;
  serving_calories: number | null;
  nutrition_source: string | null;
}

// One serving of a label, as the package gives it. Micronutrients in mg.
export interface Label {
  serving_amount: number;
  serving_unit: "g" | "ml";
  serving_description: string;
  calories: number;
  fat_g: number | null;
  carbs_g: number | null;
  fiber_g: number | null;
  sugar_g: number | null;
  protein_g: number | null;
  sodium_mg: number | null;
  potassium_mg: number | null;
  calcium_mg: number | null;
  iron_mg: number | null;
}

export interface LookupResult {
  // "label": the package's own numbers; "estimate": no label found, the
  // model's estimate for a typical product
  kind: "label" | "estimate";
  source: string;
  label: Label;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

// Calories should roughly match what the fat, carbs and protein add up to:
// fibre and rounding pull them apart a little, a wide gap means a misread label.
export function labelAddsUp(label: Label): boolean {
  const fromMacros = 9 * (label.fat_g ?? 0) + 4 * (label.carbs_g ?? 0) + 4 * (label.protein_g ?? 0);
  if (label.calories <= 10) return fromMacros <= 25;
  return fromMacros <= label.calories * 1.3 + 20 && fromMacros >= label.calories * 0.6 - 20;
}

// The model's reply: the last JSON object in its text.
export function parseLookupReply(text: string): LookupResult | null {
  const start = text.lastIndexOf("{\"kind\"");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (raw.kind !== "label" && raw.kind !== "estimate") return null;
  const servingAmount = num(raw.serving_amount);
  const calories = num(raw.calories);
  if (!servingAmount || calories == null) return null;
  const label: Label = {
    serving_amount: servingAmount,
    serving_unit: raw.serving_unit === "ml" ? "ml" : "g",
    serving_description: typeof raw.serving_description === "string" && raw.serving_description.trim()
      ? raw.serving_description.trim().slice(0, 60)
      : `${servingAmount} ${raw.serving_unit === "ml" ? "ml" : "g"}`,
    calories,
    fat_g: num(raw.fat_g),
    carbs_g: num(raw.carbs_g),
    fiber_g: num(raw.fiber_g),
    sugar_g: num(raw.sugar_g),
    protein_g: num(raw.protein_g),
    sodium_mg: num(raw.sodium_mg),
    potassium_mg: num(raw.potassium_mg),
    calcium_mg: num(raw.calcium_mg),
    iron_mg: num(raw.iron_mg),
  };
  if (!labelAddsUp(label)) return null;
  return {
    kind: raw.kind,
    source: typeof raw.source === "string" && raw.source.trim() ? raw.source.trim().slice(0, 300) : "web search",
    label,
  };
}

const round1 = (v: number) => Math.round(v * 10) / 10;

// The columns to write for a label. An item that already has a serving (how
// the household counts it: one bar, 2/3 cup) keeps it and the label is scaled
// to it; otherwise the label's own serving is used.
export function labelColumns(item: Pick<LabelItem, "serving_grams" | "serving_unit" | "serving_description">, label: Label) {
  const keepServing = item.serving_grams != null && Number(item.serving_grams) > 0;
  const grams = keepServing ? Number(item.serving_grams) : label.serving_amount;
  const k = grams / label.serving_amount;
  const scaled = (v: number | null) => (v == null ? null : round1(v * k));
  const micros: Record<string, number> = {};
  if (label.potassium_mg != null) micros.potassium = round1(label.potassium_mg * k);
  if (label.calcium_mg != null) micros.calcium = round1(label.calcium_mg * k);
  if (label.iron_mg != null) micros.iron = Math.round(label.iron_mg * k * 100) / 100;
  return {
    serving_grams: grams,
    serving_unit: keepServing ? (item.serving_unit ?? label.serving_unit) : label.serving_unit,
    serving_description: keepServing ? (item.serving_description ?? label.serving_description) : label.serving_description,
    serving_calories: round1(label.calories * k),
    serving_fat_g: scaled(label.fat_g),
    serving_carbs_g: scaled(label.carbs_g),
    serving_fiber_g: scaled(label.fiber_g),
    serving_sugar_g: scaled(label.sugar_g),
    serving_protein_g: scaled(label.protein_g),
    serving_sodium_mg: scaled(label.sodium_mg),
    micros,
  };
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// The same food bought before, with a label the household saved (not an
// estimate): same name and the same brand (or neither has one).
export function isSameFood(a: Pick<LabelItem, "food_name" | "brand">, b: Pick<LabelItem, "food_name" | "brand">): boolean {
  return norm(a.food_name) === norm(b.food_name) && norm(a.brand) === norm(b.brand);
}

const SYSTEM_PROMPT = `You find the Nutrition Facts label of a grocery product bought in Ontario, Canada.
Search the web for the product's own label. Prefer Canadian sources: pcexpress.ca, presidentschoice.ca, realcanadiansuperstore.ca and loblaws.ca (President's Choice and No Name), voila.ca, walmart.ca, costco.ca, the brand's own Canadian site, then Open Food Facts. Use a US label only when no Canadian one exists.
For a plain single-ingredient food with no brand label (salt, vinegar, dried beans, fresh produce), use standard reference values (Canadian Nutrient File or USDA) for a typical serving; that counts as a label.
Give the numbers exactly as the label shows them for its own serving, with the serving's weight in grams (or millilitres for drinks and liquids).
If you cannot find a label, give your best estimate for a typical product of this kind and say so with "kind": "estimate".
End your reply with one JSON object and nothing after it:
{"kind": "label" or "estimate", "source": "the page URL, or what the values are based on", "serving_amount": number, "serving_unit": "g" or "ml", "serving_description": "e.g. 2/3 cup (55 g)", "calories": number, "fat_g": number, "carbs_g": number, "fiber_g": number, "sugar_g": number, "protein_g": number, "sodium_mg": number, "potassium_mg": number or null, "calcium_mg": number or null, "iron_mg": number or null}`;

function describe(item: LabelItem): string {
  const size = item.unit_size != null ? `${Number(item.unit_size)} ${item.unit_size_unit ?? "g"}` : null;
  return [
    `Product: ${item.food_name}`,
    item.brand ? `Brand: ${item.brand}` : "Brand: not known",
    size ? `Package size: ${size}` : null,
    item.serving_description ? `The household counts a serving as: ${item.serving_description}` : null,
  ].filter(Boolean).join("\n");
}

// Asks the model, with web search, for the item's label. Null when the call
// fails or the reply holds no usable numbers.
export async function lookUpLabel(item: LabelItem, apiKey: string, timeoutMs = 90_000): Promise<LookupResult | null> {
  const messages: { role: string; content: unknown }[] = [{ role: "user", content: describe(item) }];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // A long search can pause the turn; it is sent back to carry on
    for (let round = 0; round < 3; round++) {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        signal: controller.signal,
        headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model: LARGE_MODEL,
          ...modelParams(LARGE_MODEL),
          max_tokens: 4000,
          system: SYSTEM_PROMPT,
          tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 4, user_location: { type: "approximate", country: "CA", region: "Ontario" } }],
          messages,
        }),
      });
      if (!response.ok) {
        console.error("[labelLookup] model call failed:", response.status, (await response.text()).slice(0, 300));
        return null;
      }
      const data = await response.json() as { stop_reason?: string; content?: { type: string; text?: string }[] };
      if (data.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: data.content });
        continue;
      }
      if (data.stop_reason === "refusal") return null;
      const text = (data.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
      return parseLookupReply(text);
    }
    return null;
  } catch (e) {
    console.error("[labelLookup] lookup failed:", e instanceof Error ? e.message : e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
