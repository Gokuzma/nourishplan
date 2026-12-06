// A placeholder on The List: something jotted down by name during the week
// ("Mayo"), with no store, amount or price yet, to be swapped for the product
// bought.

interface PlaceholderFields {
  is_manual: boolean
  quantity: number | null
  estimated_cost: number | null
  notes: string | null
}

export function isPlaceholder(item: PlaceholderFields): boolean {
  return item.is_manual && item.quantity == null && item.estimated_cost == null && (item.notes ?? 'Added by you') === 'Added by you'
}
