// A serving as a package label gives it, typed into a form: what the serving
// is in words, its size (in any unit, kept as g or ml), how many are in one
// package, and what one serving holds. Used by the stock editor and by a list
// item's nutrition, so a label typed on The List is the same label in stock.

export type ServingSizeUnit = 'g' | 'mg' | 'kg' | 'oz' | 'ml' | 'L' | 'fl oz'

export const SERVING_SIZE_UNITS: Record<ServingSizeUnit, { base: 'g' | 'ml'; factor: number }> = {
  g: { base: 'g', factor: 1 },
  mg: { base: 'g', factor: 0.001 },
  kg: { base: 'g', factor: 1000 },
  oz: { base: 'g', factor: 28.35 },
  ml: { base: 'ml', factor: 1 },
  L: { base: 'ml', factor: 1000 },
  'fl oz': { base: 'ml', factor: 29.57 },
}

export interface ServingText {
  label: string
  size: string
  sizeUnit: ServingSizeUnit
  perPack: string
  calories: string
  protein: string
  carbs: string
  fat: string
  fiber: string
  sugar: string
  sodium: string
}

export const NO_SERVING: ServingText = { label: '', size: '', sizeUnit: 'g', perPack: '', calories: '', protein: '', carbs: '', fat: '', fiber: '', sugar: '', sodium: '' }

/** The label columns a stock item and a list item share. */
export interface LabelValues {
  serving_description: string | null
  serving_unit: 'g' | 'ml' | null
  serving_grams: number | null
  servings_per_unit: number | null
  serving_calories: number | null
  serving_protein_g: number | null
  serving_carbs_g: number | null
  serving_fat_g: number | null
  serving_fiber_g: number | null
  serving_sugar_g: number | null
  serving_sodium_mg: number | null
  serving_micronutrients: Record<string, number>
}

type SavedLabel = {
  [K in keyof LabelValues]?: LabelValues[K] | string | number | null | undefined
}

function text(value: unknown): string {
  return value != null && value !== '' ? String(value) : ''
}

/** The form's boxes filled from a saved label (a stock row or a list item). */
export function servingTextFrom(saved: SavedLabel, fallbackUnit: 'g' | 'ml', counted: boolean): ServingText {
  return {
    label: text(saved.serving_description),
    size: text(saved.serving_grams),
    sizeUnit: saved.serving_unit === 'ml' || saved.serving_unit === 'g' ? saved.serving_unit : fallbackUnit,
    perPack: counted ? text(saved.servings_per_unit) : '',
    calories: text(saved.serving_calories),
    protein: text(saved.serving_protein_g),
    carbs: text(saved.serving_carbs_g),
    fat: text(saved.serving_fat_g),
    fiber: text(saved.serving_fiber_g),
    sugar: text(saved.serving_sugar_g),
    sodium: text(saved.serving_sodium_mg),
  }
}

export function microsTextFrom(saved: { serving_micronutrients?: Record<string, number> | unknown }): Record<string, string> {
  const micros = (saved.serving_micronutrients ?? {}) as Record<string, number>
  return Object.fromEntries(Object.entries(micros).map(([key, value]) => [key, String(value)]))
}

/** Whether anything at all has been typed into the label. */
export function labelTyped(serving: ServingText, micros: Record<string, string>): boolean {
  return Object.entries(serving).some(([key, value]) => key !== 'sizeUnit' && value.trim() !== '')
    || Object.values(micros).some(value => value.trim() !== '')
}

function number(value: string): number | null {
  return value.trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null
}

/**
 * The label as typed: an empty box clears that value. `packSize` is the size of
 * one package when the item is kept by count; either the serving's size or the
 * servings in a package then gives the other. With neither, `kept` (what was
 * saved before) holds, as the food search needs a serving's size.
 */
export function typedLabel(
  serving: ServingText,
  micros: Record<string, string>,
  context: { counted: boolean; packSize: number | null; kept?: { serving_grams: number | null; serving_unit: 'g' | 'ml' | null } | null },
): LabelValues {
  const typedSize = number(serving.size)
  const sizeUnit = SERVING_SIZE_UNITS[serving.sizeUnit]
  const grams = typedSize != null ? Math.round(typedSize * sizeUnit.factor * 100) / 100 : null
  const perPack = number(serving.perPack)
  const packSize = context.counted && context.packSize != null && context.packSize > 0 ? context.packSize : null
  return {
    serving_grams: grams != null && grams > 0
      ? grams
      : packSize != null && perPack != null && perPack > 0 ? Math.round((packSize / perPack) * 10) / 10 : context.counted ? context.kept?.serving_grams ?? null : null,
    servings_per_unit: !context.counted
      ? null
      : perPack != null && perPack > 0 && perPack <= 1000 ? perPack : packSize != null && grams != null && grams > 0 && packSize / grams <= 1000 ? Math.round((packSize / grams) * 100) / 100 : null,
    serving_description: serving.label.trim().slice(0, 80) || null,
    serving_unit: grams != null && grams > 0 ? sizeUnit.base : (context.kept?.serving_unit ?? null),
    serving_calories: number(serving.calories),
    serving_protein_g: number(serving.protein),
    serving_carbs_g: number(serving.carbs),
    serving_fat_g: number(serving.fat),
    serving_fiber_g: number(serving.fiber),
    serving_sugar_g: number(serving.sugar),
    serving_sodium_mg: number(serving.sodium),
    serving_micronutrients: Object.fromEntries(
      Object.entries(micros).map(([key, value]) => [key, number(value)]).filter((entry): entry is [string, number] => entry[1] != null),
    ),
  }
}

/** The label as it stands: per serving, per 100, and per package. */
export function labelPreviewRows(fields: LabelValues, fallbackMeasure: 'g' | 'ml'): [string, string][] | null {
  const grams = fields.serving_grams
  const calories = fields.serving_calories
  if (calories == null) return null
  const measure = fields.serving_unit ?? fallbackMeasure
  const macros = (share: number) => [
    `${Math.round(calories * share)} kcal`,
    fields.serving_protein_g != null ? `P ${Math.round(fields.serving_protein_g * share * 10) / 10} g` : null,
    fields.serving_carbs_g != null ? `C ${Math.round(fields.serving_carbs_g * share * 10) / 10} g` : null,
    fields.serving_fat_g != null ? `F ${Math.round(fields.serving_fat_g * share * 10) / 10} g` : null,
  ].filter(Boolean).join(' · ')
  const rows: [string, string][] = [[`Per serving${fields.serving_description ? `: ${fields.serving_description}` : ''}${grams ? ` (${grams} ${measure})` : ''}`, macros(1)]]
  if (grams) rows.push([`Per 100 ${measure}`, macros(100 / grams)])
  if (fields.servings_per_unit) rows.push([`Per package (${fields.servings_per_unit} servings)`, macros(fields.servings_per_unit)])
  return rows
}

/** What the picture reader returned, put into the form's boxes. Only what was read is changed. */
export interface ReadLabel {
  name?: string | null
  brand?: string | null
  serving_description?: string | null
  serving_size?: number | null
  serving_unit?: 'g' | 'ml' | null
  calories?: number | null
  protein_g?: number | null
  fat_g?: number | null
  carbs_g?: number | null
  fiber_g?: number | null
  sugar_g?: number | null
  sodium_mg?: number | null
  potassium_mg?: number | null
  calcium_mg?: number | null
  iron_mg?: number | null
}

export function applyReadLabel(serving: ServingText, micros: Record<string, string>, read: ReadLabel): { serving: ServingText; micros: Record<string, string> } {
  const put = (value: number | string | null | undefined, current: string) => (value != null ? String(value) : current)
  return {
    serving: {
      ...serving,
      label: put(read.serving_description, serving.label),
      size: put(read.serving_size, serving.size),
      sizeUnit: read.serving_size != null && (read.serving_unit === 'g' || read.serving_unit === 'ml') ? read.serving_unit : serving.sizeUnit,
      calories: put(read.calories, serving.calories),
      protein: put(read.protein_g, serving.protein),
      carbs: put(read.carbs_g, serving.carbs),
      fat: put(read.fat_g, serving.fat),
      fiber: put(read.fiber_g, serving.fiber),
      sugar: put(read.sugar_g, serving.sugar),
      sodium: put(read.sodium_mg, serving.sodium),
    },
    micros: {
      ...micros,
      ...(read.potassium_mg != null ? { potassium: String(read.potassium_mg) } : {}),
      ...(read.calcium_mg != null ? { calcium: String(read.calcium_mg) } : {}),
      ...(read.iron_mg != null ? { iron: String(read.iron_mg) } : {}),
    },
  }
}

/** A label carried over onto another row: only the label's own columns, and only when it has calories. */
export function labelOf(saved: SavedLabel & { serving_calories?: number | string | null }): LabelValues | null {
  if (saved.serving_calories == null) return null
  const n = (value: unknown) => (value == null || value === '' ? null : Number(value))
  return {
    serving_description: (saved.serving_description as string | null) ?? null,
    serving_unit: saved.serving_unit === 'g' || saved.serving_unit === 'ml' ? saved.serving_unit : null,
    serving_grams: n(saved.serving_grams),
    servings_per_unit: n(saved.servings_per_unit),
    serving_calories: n(saved.serving_calories),
    serving_protein_g: n(saved.serving_protein_g),
    serving_carbs_g: n(saved.serving_carbs_g),
    serving_fat_g: n(saved.serving_fat_g),
    serving_fiber_g: n(saved.serving_fiber_g),
    serving_sugar_g: n(saved.serving_sugar_g),
    serving_sodium_mg: n(saved.serving_sodium_mg),
    serving_micronutrients: (saved.serving_micronutrients ?? {}) as Record<string, number>,
  }
}
