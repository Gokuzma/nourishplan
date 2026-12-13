import { usesStockItem } from '../../supabase/functions/_shared/foodNames'

interface UseUpItem {
  id: string
  food_name: string
  use_up?: boolean | null
  is_leftover?: boolean | null
  eat_as_is?: boolean | null
}

/**
 * Items marked "use this up" that no recipe in the cookbook uses, so the
 * Recipes page can say so and offer to find one. Leftovers and snacks are
 * eaten as they are and never need a recipe. Two packs of the same food are
 * one entry.
 */
export function withoutRecipe<T extends UseUpItem>(items: T[], ingredientsByRecipe: Map<string, string[]>): T[] {
  const ingredientNames = [...new Set([...ingredientsByRecipe.values()].flat().filter(Boolean))]
  const seen = new Set<string>()
  return items.filter(item => {
    if (item.use_up !== true || item.is_leftover || item.eat_as_is) return false
    const key = item.food_name.trim().toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return !ingredientNames.some(name => usesStockItem(name, item.food_name))
  })
}

/** The food's plain name for a recipe search: the part before a comma or "in". */
export function searchName(foodName: string): string {
  return foodName.split(',')[0].split(/\s+in\s+/i)[0].replace(/\s*\(.*?\)\s*/g, ' ').trim()
}
