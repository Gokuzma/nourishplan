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

const wordsOf = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length >= 3)
const stem = (word: string) => word.replace(/(es|s)$/, '')

/**
 * The placeholder a product read from a screenshot most likely stands for:
 * one whose every word starts a word of the product's name ("Mayo" for
 * "Hellmann's Real Mayonnaise", "Kitty Litter" for "Tidy Cats Kitty Litter").
 * The one matching the most words wins; null when none matches.
 */
export function matchPlaceholder<T extends { name: string }>(productName: string, placeholders: T[]): T | null {
  const productWords = wordsOf(productName).map(stem)
  let best: T | null = null
  let bestCount = 0
  for (const placeholder of placeholders) {
    const words = wordsOf(placeholder.name).map(stem)
    if (words.length === 0) continue
    const matches = words.every(word => productWords.some(productWord => productWord.startsWith(word)))
    if (matches && words.length > bestCount) {
      best = placeholder
      bestCount = words.length
    }
  }
  return best
}
