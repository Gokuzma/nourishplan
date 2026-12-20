// A stock check: walking one place (fridge, freezer, pantry) and saying how
// much of each thing is there. Counted stock is the full ones plus how much of
// an opened one is left (a fraction, or its weight); weighed stock is a share of
// what was recorded, or its weight.

export const PARTS = [
  { label: '3/4', value: 0.75 },
  { label: '2/3', value: 2 / 3 },
  { label: '1/2', value: 0.5 },
  { label: '1/3', value: 1 / 3 },
  { label: '1/4', value: 0.25 },
  { label: '1/8', value: 0.125 },
] as const

/** A counted amount split into full ones and the nearest of PARTS left of an opened one. */
export function splitCount(quantity: number): { whole: number; part: number } {
  const safe = Math.max(0, Number(quantity) || 0)
  let whole = Math.floor(safe)
  const rest = safe - whole
  const candidates = [0, ...PARTS.map(p => p.value), 1]
  let part = candidates.reduce((best, value) => (Math.abs(value - rest) < Math.abs(best - rest) ? value : best), 0)
  if (part >= 1) {
    whole += 1
    part = 0
  }
  return { whole, part }
}

/**
 * Where a stock check row starts: what is recorded. A recorded amount the buttons show
 * as it is (2½) starts on them; another (0.9 of a bottle) starts with the full ones and
 * the rest typed as a decimal, so leaving it as it is keeps it as recorded.
 */
export function startingCount(quantity: number): { whole: number; part: number; typed: string } {
  const safe = Math.max(0, Number(quantity) || 0)
  const split = splitCount(safe)
  if (Math.abs(countedAmount(split.whole, split.part) - safe) < 0.005) return { ...split, typed: '' }
  const whole = Math.floor(safe)
  return { whole, part: 0, typed: String(Math.round((safe - whole) * 1000) / 1000) }
}

/** How much of one package an opened one is, from its weight: never a whole one. */
export function partFromWeight(weight: number, packageSize: number): number {
  if (!(weight > 0) || !(packageSize > 0)) return 0
  return Math.min(0.99, Math.round((weight / packageSize) * 100) / 100)
}

export function countedAmount(whole: number, part: number): number {
  return Math.round((Math.max(0, Math.floor(whole)) + part) * 1000) / 1000
}

/** A share of a weighed amount, kept to a sensible precision for its unit. */
export function shareOf(quantity: number, share: number, unit: string): number {
  const amount = Number(quantity) * share
  return unit === 'kg' || unit === 'L' ? Math.round(amount * 1000) / 1000 : Math.round(amount)
}

/** A typed fraction or share: "2/3", "1/16", "0.4", ".4". Null when it is not one between 0 and 1. */
export function parseFraction(text: string): number | null {
  const trimmed = text.trim()
  const fraction = trimmed.match(/^(\d+)\s*\/\s*(\d+)$/)
  const value = fraction ? Number(fraction[1]) / Number(fraction[2]) : /^\d*\.?\d+$/.test(trimmed) ? Number(trimmed) : NaN
  return Number.isFinite(value) && value > 0 && value < 1 ? value : null
}

/** The mark a week's stock check leaves, done or skipped. */
export const stockCheckKey = (weekStart: string) => `stock-check:${weekStart}`
