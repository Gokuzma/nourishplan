import { useMemo } from 'react'
import { useInventoryItems } from '../../hooks/useInventory'
import { useAlwaysOnHand } from '../../hooks/useAlwaysOnHand'
import { searchName, withoutRecipe } from '../../utils/useUpRecipes'

interface UseUpNoRecipeProps {
  /** Each recipe's ingredient names; nothing shows until they have loaded. */
  ingredientsByRecipe: Map<string, string[]> | undefined
  /** Opens Discover to find recipes that use these foods. */
  onFind: (foodNames: string[]) => void
}

const PLACES = [
  { location: 'fridge', label: 'Fridge' },
  { location: 'freezer', label: 'Freezer' },
  { location: 'pantry', label: 'Pantry' },
] as const

const LABEL_STYLE = { fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase' } as const

/**
 * Food in the house that no recipe in the cookbook uses: the planner cannot
 * place it in a meal. Food marked "use this up" comes first, open; the rest
 * is folded, by where it is kept. Snacks, drinks, seasonings and baking
 * supplies are left out. Tapping a food opens Discover for it.
 */
export function UseUpNoRecipe({ ingredientsByRecipe, onFind }: UseUpNoRecipeProps) {
  const { data: inventory } = useInventoryItems()
  const { data: spiceRack, isPending: rackLoading } = useAlwaysOnHand()
  const unused = useMemo(
    () => (inventory && ingredientsByRecipe && !rackLoading
      ? withoutRecipe(inventory, ingredientsByRecipe, (spiceRack ?? []).map(basic => basic.name))
      : []),
    [inventory, ingredientsByRecipe, spiceRack, rackLoading],
  )
  if (unused.length === 0) return null
  const useUp = unused.filter(item => item.use_up === true)
  const others = unused.filter(item => item.use_up !== true)
  const useUpNames = useUp.map(item => searchName(item.food_name))

  const chip = (item: { id: string; food_name: string }) => {
    const name = searchName(item.food_name)
    return (
      <button key={item.id} type="button" className="btn btn-sm" onClick={() => onFind([name])} title={`Find recipes that use ${name}`}>
        {name}
      </button>
    )
  }

  return (
    <div
      className="mt-3 mb-2 px-3 py-3 no-print"
      data-testid="use-up-no-recipe"
      style={{ border: `1px solid ${useUp.length > 0 ? 'var(--tomato)' : 'var(--rule-c)'}`, background: 'var(--paper-2)' }}
    >
      {useUp.length > 0 && (
        <>
          <div className="mono" style={{ ...LABEL_STYLE, color: 'var(--tomato)' }}>
            Use these up · no recipe uses them yet
          </div>
          <p className="text-sm mt-1" style={{ color: 'var(--ink-dim)' }}>
            {useUp.length === 1 ? 'This is' : 'These are'} marked "Use this up", but nothing in the cookbook calls for {useUp.length === 1 ? 'it' : 'them'}, so the plan can't use {useUp.length === 1 ? 'it' : 'them'}. Tap one to find a recipe.
          </p>
          <div className="flex gap-1.5 flex-wrap mt-2">
            {useUp.map(chip)}
            {useUp.length > 1 && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onFind(useUpNames)}>
                Find recipes for all of them
              </button>
            )}
          </div>
        </>
      )}
      {others.length > 0 && (
        <details className={useUp.length > 0 ? 'mt-3' : ''} data-testid="stock-no-recipe">
          <summary className="mono cursor-pointer" style={{ ...LABEL_STYLE, color: 'var(--ink-dim)' }}>
            {others.length} other {others.length === 1 ? 'food' : 'foods'} in the house no recipe uses
          </summary>
          <p className="text-sm mt-1" style={{ color: 'var(--ink-dim)' }}>
            Tap one to find a recipe for it.
          </p>
          {PLACES.map(({ location, label }) => {
            const here = others.filter(item => item.storage_location === location)
            if (here.length === 0) return null
            return (
              <div key={location} className="mt-2">
                <div className="mono" style={{ ...LABEL_STYLE, color: 'var(--ink-dim)' }}>{label}</div>
                <div className="flex gap-1.5 flex-wrap mt-1">{here.map(chip)}</div>
              </div>
            )
          })}
        </details>
      )}
    </div>
  )
}
