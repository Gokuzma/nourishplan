import { useEffect, useRef, useState } from 'react'
import { RECIPE_TYPES } from '../../utils/recipeSupply'
import { HIGH_PROTEIN_GRAMS, NO_FILTERS, activeFilterCount, moreFilterCount, tagKey, type RecipeFilters, type RecipeSort } from '../../utils/recipeFilters'

interface RecipeFilterBarProps {
  filters: RecipeFilters
  onChange: (filters: RecipeFilters) => void
  shown: number
  total: number
  /** The household's tags and how many recipes have each, most used first. */
  tagCounts?: { tag: string; count: number }[]
}

type CookingFilter = 'vegetarianOnly' | 'veganOnly' | 'highProteinOnly' | 'freezerOnly'
const COOKING: { key: CookingFilter; label: string }[] = [
  { key: 'vegetarianOnly', label: 'Vegetarian' },
  { key: 'veganOnly', label: 'Vegan' },
  { key: 'highProteinOnly', label: `${HIGH_PROTEIN_GRAMS} g+ protein` },
  { key: 'freezerOnly', label: 'Freezer-friendly' },
]

const SORTS: { value: RecipeSort; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'newest', label: 'Newest first' },
  { value: 'protein', label: 'Most protein' },
  { value: 'calories', label: 'Fewest calories' },
]

function FilterHeading({ children }: { children: React.ReactNode }) {
  return <div className="mono mt-1 mb-1" style={{ fontSize: 9.5, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>{children}</div>
}

function FilterCheck({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-sm py-1" style={{ color: 'var(--ink)', cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span>{children}</span>
    </label>
  )
}

function Chip({ active, onClick, children, expanded }: { active: boolean; onClick: () => void; children: React.ReactNode; expanded?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={expanded === undefined ? active : undefined}
      aria-expanded={expanded}
      className="mono"
      style={{
        fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', padding: '6px 10px', cursor: 'pointer',
        border: '1px solid var(--rule-c)',
        background: active ? 'var(--ink)' : 'transparent',
        color: active ? 'var(--paper)' : 'var(--ink-dim)',
      }}
    >
      {children}
    </button>
  )
}

/** Search box, filter chips and sort order for the Recipes page. */
export function RecipeFilterBar({ filters, onChange, shown, total, tagCounts = [] }: RecipeFilterBarProps) {
  const set = (patch: Partial<RecipeFilters>) => onChange({ ...filters, ...patch })
  const active = activeFilterCount(filters)
  const more = moreFilterCount(filters)
  const chosenTags = filters.tags ?? []
  const hasTag = (tag: string) => chosenTags.some(chosen => tagKey(chosen) === tagKey(tag))
  const toggleTag = (tag: string) => set({ tags: hasTag(tag) ? chosenTags.filter(chosen => tagKey(chosen) !== tagKey(tag)) : [...chosenTags, tag] })
  // The one filter on, by name; more than one, how many
  const onNames = [...COOKING.filter(item => filters[item.key]).map(item => item.label), ...chosenTags]
  const buttonLabel = more === 0 ? 'Filters' : more === 1 ? `Filters: ${onNames[0]}` : `Filters (${more})`

  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const closeOutside = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <div className="py-3" data-testid="recipe-filters">
      <input
        type="search"
        value={filters.search}
        onChange={e => set({ search: e.target.value })}
        placeholder="Search recipes or ingredients, e.g. chicken"
        aria-label="Search recipes"
        className="w-full"
        style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '8px 10px', fontSize: 15, color: 'var(--ink)' }}
      />
      <div className="flex items-center gap-2 flex-wrap mt-2">
        {RECIPE_TYPES.map(slot => (
          <Chip key={slot} active={filters.mealType === slot} onClick={() => set({ mealType: filters.mealType === slot ? null : slot })}>
            {slot === 'Beverage' ? 'Beverages' : slot}
          </Chip>
        ))}
        <Chip active={filters.favouritesOnly} onClick={() => set({ favouritesOnly: !filters.favouritesOnly })}>Favourites</Chip>
        {/* Vegetarian, vegan, protein, freezer and the household's tags, kept in one list */}
        <div ref={boxRef} style={{ position: 'relative' }}>
          <Chip active={more > 0} onClick={() => setOpen(isOpen => !isOpen)} expanded={open}>{buttonLabel} ▾</Chip>
          {open && (
            <div
              role="dialog"
              aria-label="Filters"
              data-testid="recipe-more-filters"
              style={{
                position: 'absolute', top: 'calc(100% + 4px)', left: 0, zIndex: 30, minWidth: 240, maxWidth: 'min(320px, 85vw)',
                background: 'var(--paper)', border: '1px solid var(--rule-c)', padding: '10px 12px', boxShadow: '0 6px 18px rgba(0,0,0,0.18)',
              }}
            >
              <FilterHeading>Cooking</FilterHeading>
              {COOKING.map(item => (
                <FilterCheck key={item.key} checked={filters[item.key]} onChange={() => set({ [item.key]: !filters[item.key] })}>{item.label}</FilterCheck>
              ))}
              <FilterHeading>Tags</FilterHeading>
              {tagCounts.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--ink-dim)' }}>No tags yet. Add them on a recipe's page.</p>
              ) : (
                <div style={{ maxHeight: 220, overflowY: 'auto' }}>
                  {tagCounts.map(({ tag, count }) => (
                    <FilterCheck key={tagKey(tag)} checked={hasTag(tag)} onChange={() => toggleTag(tag)}>{tag} <span style={{ color: 'var(--ink-soft)' }}>({count})</span></FilterCheck>
                  ))}
                </div>
              )}
              <div className="flex justify-between mt-2">
                <button
                  type="button"
                  className="text-xs underline"
                  disabled={more === 0}
                  onClick={() => set({ vegetarianOnly: false, veganOnly: false, highProteinOnly: false, freezerOnly: false, tags: [] })}
                  style={{ background: 'none', border: 0, cursor: more === 0 ? 'default' : 'pointer', color: 'var(--ink-dim)', opacity: more === 0 ? 0.5 : 1 }}
                >
                  Clear
                </button>
                <button type="button" className="text-xs underline" onClick={() => setOpen(false)} style={{ background: 'none', border: 0, cursor: 'pointer', color: 'var(--ink)' }}>
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 mt-2">
        <span className="mono" style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-soft)' }} role="status">
          {active > 0 ? `${shown} of ${total} recipes` : `${total} recipes`}
          {active > 0 && (
            <button
              type="button"
              onClick={() => onChange({ ...NO_FILTERS, sort: filters.sort })}
              className="ml-3 underline"
              style={{ background: 'none', border: 0, cursor: 'pointer', color: 'inherit', font: 'inherit', textTransform: 'inherit', letterSpacing: 'inherit' }}
            >
              Clear
            </button>
          )}
        </span>
        <label className="mono flex items-center gap-2" style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>
          Sort
          <select
            value={filters.sort}
            onChange={e => set({ sort: e.target.value as RecipeSort })}
            aria-label="Sort recipes"
            style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '4px 6px', font: 'inherit', color: 'var(--ink)' }}
          >
            {SORTS.map(sort => <option key={sort.value} value={sort.value}>{sort.label}</option>)}
          </select>
        </label>
      </div>
    </div>
  )
}
