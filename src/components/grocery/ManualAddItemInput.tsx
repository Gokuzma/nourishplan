import { useMemo, useState } from 'react'

interface ManualAddItemInputProps {
  onAdd: (name: string) => void
  /** Foods the household already knows (inventory, saved prices): offered as you type. */
  suggestions?: string[]
}

const MAX_SUGGESTIONS = 6

/**
 * The saved foods that match what has been typed: those starting with it
 * first, then those containing it. Names differing only by case count once.
 */
export function matchSuggestions(typed: string, suggestions: string[], limit = MAX_SUGGESTIONS): string[] {
  const query = typed.trim().toLowerCase()
  if (!query) return []
  const seen = new Set<string>()
  const unique = suggestions.filter(name => {
    const key = name.trim().toLowerCase()
    if (!key || key === query || seen.has(key)) return false
    seen.add(key)
    return true
  })
  const starts = unique.filter(name => name.trim().toLowerCase().startsWith(query))
  const contains = unique.filter(name => !name.trim().toLowerCase().startsWith(query) && name.toLowerCase().includes(query))
  const byName = (a: string, b: string) => a.localeCompare(b)
  return [...starts.sort(byName), ...contains.sort(byName)].slice(0, limit)
}

export function ManualAddItemInput({ onAdd, suggestions = [] }: ManualAddItemInputProps) {
  const [value, setValue] = useState('')
  const matches = useMemo(() => matchSuggestions(value, suggestions), [value, suggestions])

  function add(name: string) {
    const trimmed = name.trim()
    if (!trimmed) return
    onAdd(trimmed)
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
          {matches.map(name => (
            <li key={name}>
              <button
                type="button"
                onClick={() => add(name)}
                className="w-full text-left px-3 py-2 text-sm text-text hover:bg-primary/5 min-h-[40px]"
              >
                {name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
