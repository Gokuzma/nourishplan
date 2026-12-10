import { useMemo, useState } from 'react'
import { matchSuggestions, type SavedFood, type SavedPack } from '../../utils/savedFoods'

interface ManualAddItemInputProps {
  onAdd: (name: string, pack?: SavedPack) => void
  /** Foods the household already knows (inventory, saved prices): offered as you type. */
  suggestions?: SavedFood[]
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
