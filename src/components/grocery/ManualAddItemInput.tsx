import { useMemo, useState } from 'react'

interface ManualAddItemInputProps {
  onAdd: (name: string, pack?: SavedPack) => void
  /** Foods the household already knows (inventory, saved prices): offered as you type. */
  suggestions?: SavedFood[]
}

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
    ...unique.filter(food => !startsWith(food) && food.name.toLowerCase().includes(query)).sort(byName),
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

export function ManualAddItemInput({ onAdd, suggestions = [] }: ManualAddItemInputProps) {
  const [value, setValue] = useState('')
  const matches = useMemo(() => matchSuggestions(value, suggestions), [value, suggestions])

  function add(name: string, pack?: SavedPack) {
    const trimmed = name.trim()
    if (!trimmed) return
    onAdd(trimmed, pack)
    setValue('')
  }

  return (
    <div className="px-3 py-3">
      <div className="flex gap-2">
        <input
          type="text"
          value={value}
          onChange={e => setValue(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') add(value)
          }}
          placeholder="Add an item..."
          aria-label="Add an item"
          autoComplete="off"
          className="flex-1 border border-secondary rounded-[--radius-btn] px-3 py-2 text-sm bg-surface text-text placeholder:text-text/40 focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        <button
          type="button"
          onClick={() => add(value)}
          className="bg-primary text-white text-sm px-4 py-2 rounded-[--radius-btn] min-h-[44px] hover:opacity-90 transition-opacity"
        >
          Add
        </button>
      </div>
      {matches.length > 0 && (
        <ul className="mt-1 border border-secondary rounded-[--radius-btn] bg-surface overflow-hidden" aria-label="Saved items">
          {matches.map(food => (
            <li key={`${food.name}|${food.detail ?? ''}`}>
              <button
                type="button"
                onClick={() => add(food.name, food.pack)}
                className="w-full text-left px-3 py-2 text-sm text-text hover:bg-primary/5 min-h-[40px]"
              >
                <span className="block">{food.name}</span>
                {food.detail && <span className="block text-xs text-text/50">{food.detail}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
