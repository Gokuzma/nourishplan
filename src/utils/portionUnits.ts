// The units a food can be logged in. A food has its own servings, each of a
// known weight (or volume, for a liquid); from one of those every other unit
// of the same kind is plain arithmetic. Weight and volume do not mix: that
// would need the food's density.

export interface PortionUnit {
  /** Stored on the log entry: "serving", "tbsp", "g". */
  description: string
  /** Grams in one of it; millilitres for a liquid. */
  grams: number
  /** What the picker shows, when it says more than the description. */
  label?: string
}

const WEIGHT_UNITS: PortionUnit[] = [
  { description: 'g', grams: 1 },
  { description: 'oz', grams: 28.35 },
  { description: 'lb', grams: 453.6 },
  { description: 'kg', grams: 1000 },
]

const VOLUME_UNITS: PortionUnit[] = [
  { description: 'tsp', grams: 5 },
  { description: 'tbsp', grams: 15 },
  { description: 'cup', grams: 250 },
  { description: 'fl oz', grams: 29.57 },
  { description: 'ml', grams: 1 },
  { description: 'L', grams: 1000 },
]

// Names entries were logged under before the lists above
const OLDER_WEIGHT_NAMES: Record<string, number> = { grams: 1, '100g serving': 100 }

const sizeText = (amount: number, liquid: boolean) => `${Math.round(amount * 10) / 10} ${liquid ? 'ml' : 'g'}`

/** The food's own servings first, then every weight unit, or every volume unit for a liquid. */
export function unitsForFood(portions: { description: string; grams: number }[] | undefined, liquid: boolean): PortionUnit[] {
  const standard = liquid ? VOLUME_UNITS : WEIGHT_UNITS
  const own: PortionUnit[] = (portions ?? [])
    .filter(portion => portion.description && portion.description !== 'Quantity not specified' && portion.grams > 0)
    .filter(portion => !standard.some(unit => unit.description === portion.description))
    .map(portion => ({ description: portion.description, grams: portion.grams, label: `${portion.description} (${sizeText(portion.grams, liquid)})` }))
  if (own.length === 0) own.push({ description: liquid ? '100 ml' : '100g serving', grams: 100, label: liquid ? '100 ml' : '100 g' })
  return [...own, ...standard]
}

/**
 * The units a logged entry can be changed to: the one it was logged in, then
 * the rest of its kind. Null when what a serving of it weighs is not known
 * (a planned meal, or an older entry logged by the serving).
 */
export function unitsForLog(log: { serving_unit: string | null; serving_grams?: number | null; serving_is_liquid?: boolean | null }): PortionUnit[] | null {
  const name = log.serving_unit ?? ''
  const volume = VOLUME_UNITS.find(unit => unit.description === name)
  const weight = WEIGHT_UNITS.find(unit => unit.description === name)
  const grams = log.serving_grams ?? volume?.grams ?? weight?.grams ?? OLDER_WEIGHT_NAMES[name]
  if (!grams || !(grams > 0)) return null
  const liquid = log.serving_is_liquid ?? !!volume
  return unitsForFood([{ description: name || 'serving', grams }], liquid).filter(unit => unit.description !== '100g serving' && unit.description !== '100 ml' || unit.description === name)
}

/** The same amount of food, counted in another unit. */
export function convertQuantity(quantity: number, from: PortionUnit, to: PortionUnit): number {
  const converted = (quantity * from.grams) / to.grams
  return Math.round(converted * 100) / 100 || 0.01
}

/**
 * The units a portion of a cooked recipe can be counted in. Here `grams` is
 * the servings in one of the unit: a percent of the batch is a hundredth of
 * everything the cook makes, and a gram of the finished dish is known once a
 * batch has been weighed.
 */
export function mealUnits(recipeServings: number, cookScale: number | undefined, cookedGramsPerServing: number | null | undefined): PortionUnit[] {
  const units: PortionUnit[] = [{ description: 'servings', grams: 1 }]
  const made = recipeServings * (cookScale != null && cookScale > 0 ? cookScale : 1)
  if (made > 0) units.push({ description: '% of the batch', grams: made / 100 })
  if (cookedGramsPerServing != null && cookedGramsPerServing > 0) units.push({ description: 'g cooked', grams: 1 / cookedGramsPerServing })
  return units
}
