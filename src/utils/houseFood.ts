/** Everything in the house of an inventory item, in servings; null when it cannot be told. */
export function servingsInHouse(source: { unit: string; quantity_remaining: number; serving_grams?: number | null; servings_per_unit?: number | null } | undefined): number | null {
  const remaining = Number(source?.quantity_remaining ?? 0)
  if (!source || !(remaining > 0)) return null
  const all = source.unit === 'units'
    ? remaining * (Number(source.servings_per_unit) > 0 ? Number(source.servings_per_unit) : 1)
    : Number(source.serving_grams) > 0
      ? remaining * (source.unit === 'kg' || source.unit === 'L' ? 1000 : source.unit === 'g' || source.unit === 'ml' ? 1 : 0) / Number(source.serving_grams)
      : 0
  return all > 0 ? Math.round(all * 100) / 100 : null
}

export const linkStyle = { background: 'none', border: 0, padding: 0, color: 'inherit', font: 'inherit', cursor: 'pointer', textDecoration: 'underline' } as const
