// A recipe's steps are written for the recipe made once ("Combine 1 cup
// oats…"). When a cook makes it ×3, the amounts in the steps are scaled too.
// Only a number followed by a measure is touched (cups, tbsp, g, cloves…):
// minutes, temperatures and bare counts ("2 eggs") are left as written.

const UNITS = [
  'cups?', 'tbsp', 'tablespoons?', 'tsp', 'teaspoons?',
  'g', 'grams?', 'kg', 'ml', 'l', 'litres?', 'liters?', 'oz', 'ounces?', 'lbs?', 'pounds?',
  'cloves?', 'slices?', 'cans?', 'pinch(?:es)?', 'sprigs?', 'pieces?', 'sticks?', 'handfuls?',
].join('|')

const VULGAR: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 }

const AMOUNT = new RegExp(`(\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d*[¼½¾⅓⅔⅛⅜⅝⅞]|\\d+(?:\\.\\d+)?)(\\s?)(${UNITS})\\b`, 'gi')

function parseAmount(text: string): number | null {
  const mixed = text.match(/^(\d+)\s+(\d+)\/(\d+)$/)
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3])
  const fraction = text.match(/^(\d+)\/(\d+)$/)
  if (fraction) return Number(fraction[2]) > 0 ? Number(fraction[1]) / Number(fraction[2]) : null
  const vulgar = text.match(/^(\d*)([¼½¾⅓⅔⅛⅜⅝⅞])$/)
  if (vulgar) return Number(vulgar[1] || 0) + VULGAR[vulgar[2]]
  const value = Number(text)
  return Number.isFinite(value) ? value : null
}

const WEIGHED = /^(g|grams?|kg|ml|l|litres?|liters?|oz|ounces?|lbs?|pounds?)$/i
const QUARTERS = ['', '¼', '½', '¾']

function formatAmount(value: number, unit: string): string {
  if (WEIGHED.test(unit)) return String(value >= 10 ? Math.round(value) : Math.round(value * 10) / 10)
  // Spoons and cups to the nearest quarter, never down to nothing
  const quarters = Math.max(1, Math.round(value * 4))
  const whole = Math.floor(quarters / 4)
  return `${whole > 0 ? whole : ''}${QUARTERS[quarters % 4]}`
}

const PLURALISED = /^(cup|tablespoon|teaspoon|gram|ounce|pound|clove|slice|can|sprig|piece|stick|handful|litre|liter)$/i

/** A step's text with its measured amounts multiplied by `scale`. */
export function scaleStepText(text: string, scale: number): string {
  if (!(scale > 0) || Math.abs(scale - 1) < 0.05) return text
  return text.replace(AMOUNT, (whole, amount: string, gap: string, unit: string) => {
    const value = parseAmount(amount.trim())
    if (value === null || value <= 0) return whole
    const scaled = value * scale
    const unitText = scaled > 1 && PLURALISED.test(unit) ? `${unit}s` : unit
    return `${formatAmount(scaled, unit)}${gap}${unitText}`
  })
}
