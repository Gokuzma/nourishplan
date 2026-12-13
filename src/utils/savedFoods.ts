import { searchRank } from './search'

export interface SavedFood {
  name: string
  /** What tells this entry apart: the store, product and price, or how much is in the house. */
  detail?: string
  /** Entries sharing a group are one product saved under several names: shown once. */
  group?: string
  /** The store's title for the product: shown and added in place of the plain name that matched. */
  title?: string
  /** The pack to put on the list when this entry is picked, with its price. */
  pack?: SavedPack
  /** The store the price is from. */
  store?: string
}

export interface SavedPack {
  quantity: number | null
  unit: string | null
  cost: number
  store: string | null
}

const MAX_SUGGESTIONS = 8

/**
 * The saved foods that match what has been typed: those starting with it
 * first, then those containing it. Names differing only by case count once.
 */
export function matchSuggestions(typed: string, suggestions: SavedFood[], limit = MAX_SUGGESTIONS): SavedFood[] {
  const query = typed.trim().toLowerCase()
  if (!query) return []
  const seen = new Set<string>()
  const unique = suggestions.filter(food => {
    const name = food.name.trim().toLowerCase()
    // Without a detail to show, an entry that is exactly what was typed adds nothing
    if (!name || (name === query && !food.detail)) return false
    const key = `${name}|${(food.detail ?? '').toLowerCase()}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const startsWith = (food: SavedFood) => food.name.trim().toLowerCase().startsWith(query)
  const byName = (a: SavedFood, b: SavedFood) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || (a.detail ?? '').localeCompare(b.detail ?? '')
  const ordered = [
    ...unique.filter(startsWith).sort(byName),
    ...unique.filter(food => !startsWith(food) && searchRank(food.name, query) === 1).sort(byName),
    // Then near misses: "brocoli", "corn starch"
    ...unique.filter(food => !startsWith(food) && searchRank(food.name, query) === 2).sort(byName),
  ]
  // One product saved under several names ("egg", "eggs", "large eggs") is offered once
  const groups = new Set<string>()
  return ordered.filter(food => {
    if (!food.group) return true
    if (groups.has(food.group)) return false
    groups.add(food.group)
    return true
  }).map(food => (food.title ? { ...food, name: food.title } : food)).slice(0, limit)
}
