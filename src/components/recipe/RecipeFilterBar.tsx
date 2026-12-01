import { RECIPE_TYPES } from '../../utils/recipeSupply'
import { HIGH_PROTEIN_GRAMS, NO_FILTERS, activeFilterCount, type RecipeFilters, type RecipeSort } from '../../utils/recipeFilters'

interface RecipeFilterBarProps {
  filters: RecipeFilters
  onChange: (filters: RecipeFilters) => void
  shown: number
  total: number
}

const SORTS: { value: RecipeSort; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'newest', label: 'Newest first' },
  { value: 'protein', label: 'Most protein' },
  { value: 'calories', label: 'Fewest calories' },
]

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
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
export function RecipeFilterBar({ filters, onChange, shown, total }: RecipeFilterBarProps) {
  const set = (patch: Partial<RecipeFilters>) => onChange({ ...filters, ...patch })
  const active = activeFilterCount(filters)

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
            {slot}
          </Chip>
        ))}
        <Chip active={filters.favouritesOnly} onClick={() => set({ favouritesOnly: !filters.favouritesOnly })}>Favourites</Chip>
        <Chip active={filters.highProteinOnly} onClick={() => set({ highProteinOnly: !filters.highProteinOnly })}>{HIGH_PROTEIN_GRAMS} g+ protein</Chip>
        <Chip active={filters.freezerOnly} onClick={() => set({ freezerOnly: !filters.freezerOnly })}>Freezer-friendly</Chip>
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
