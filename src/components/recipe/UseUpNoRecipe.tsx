import { useMemo } from 'react'
import { useInventoryItems } from '../../hooks/useInventory'
import { searchName, withoutRecipe } from '../../utils/useUpRecipes'

interface UseUpNoRecipeProps {
  /** Each recipe's ingredient names; nothing shows until they have loaded. */
  ingredientsByRecipe: Map<string, string[]> | undefined
  /** Opens Discover to find recipes that use these foods. */
  onFind: (foodNames: string[]) => void
}

/**
 * Food marked "use this up" that no recipe in the cookbook uses: the planner
 * cannot place it in a meal, so the Recipes page says so and offers to find
 * recipes for it.
 */
export function UseUpNoRecipe({ ingredientsByRecipe, onFind }: UseUpNoRecipeProps) {
  const { data: inventory } = useInventoryItems()
  const unused = useMemo(
    () => (inventory && ingredientsByRecipe ? withoutRecipe(inventory, ingredientsByRecipe) : []),
    [inventory, ingredientsByRecipe],
  )
  if (unused.length === 0) return null
  const names = unused.map(item => searchName(item.food_name))

  return (
    <div className="mt-3 mb-2 px-3 py-3 no-print" data-testid="use-up-no-recipe" style={{ border: '1px solid var(--tomato)', background: 'var(--paper-2)' }}>
      <div className="mono" style={{ fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--tomato)' }}>
        Use these up · no recipe uses them yet
      </div>
      <p className="text-sm mt-1" style={{ color: 'var(--ink-dim)' }}>
        {unused.length === 1 ? 'This is' : 'These are'} marked "Use this up", but nothing in the cookbook calls for {unused.length === 1 ? 'it' : 'them'}, so the plan can't use {unused.length === 1 ? 'it' : 'them'}. Tap one to find a recipe.
      </p>
      <div className="flex gap-1.5 flex-wrap mt-2">
        {unused.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className="btn btn-sm"
            onClick={() => onFind([names[index]])}
            title={`Find recipes that use ${names[index]}`}
          >
            {names[index]}
          </button>
        ))}
        {unused.length > 1 && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onFind(names)}>
            Find recipes for all of them
          </button>
        )}
      </div>
    </div>
  )
}
