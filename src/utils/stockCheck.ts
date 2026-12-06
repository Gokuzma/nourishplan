// A stock check: walking one place (fridge, freezer, pantry) and saying how
// much of each thing is there. Counted stock is the full ones plus how much of
// an opened one is left; weighed stock is a share of what was recorded.

export const PARTS = [
  { label: '¾', value: 0.75 },
  { label: '½', value: 0.5 },
  { label: '¼', value: 0.25 },
] as const

/** A counted amount split into full ones and the nearest quarter left of an opened one. */
export function splitCount(quantity: number): { whole: number; part: number } {
  const safe = Math.max(0, Number(quantity) || 0)
  let whole = Math.floor(safe)
  let part = Math.round((safe - whole) * 4) / 4
  if (part >= 1) {
    whole += 1
    part = 0
  }
  return { whole, part }
}

export function countedAmount(whole: number, part: number): number {
  return Math.max(0, Math.floor(whole)) + part
}

/** A share of a weighed amount, kept to a sensible precision for its unit. */
export function shareOf(quantity: number, share: number, unit: string): number {
  const amount = Number(quantity) * share
  return unit === 'kg' || unit === 'L' ? Math.round(amount * 1000) / 1000 : Math.round(amount)
}
