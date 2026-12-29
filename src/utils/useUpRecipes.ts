import { isBasicFor, usesStockItem } from '../../supabase/functions/_shared/foodNames'
import { isFlavouring } from '../../supabase/functions/_shared/pantryPick'
import { categorizeFoodName } from './groceryGeneration'

interface StockItem {
  id: string
  food_name: string
  quantity_remaining?: number | null
  use_up?: boolean | null
  is_leftover?: boolean | null
  eat_as_is?: boolean | null
  is_ready_meal?: boolean | null
}

/**
 * A seasoning, a sauce or a baking supply: on the spice rack (the
 * always-on-hand list), or known by its name. It is there to go into things
 * and needs no recipe of its own. Honey Ham is meat, whatever flavours it.
 */
const isSupply = (foodName: string, spiceRack: string[]) =>
  spiceRack.some(name => isBasicFor(name, foodName)) || (isFlavouring(foodName) && categorizeFoodName(foodName) !== 'Meat & Seafood')

/**
 * Food in the house that no recipe in the cookbook uses, so the Recipes page
 * can say so and offer to find one. Leftovers, snacks and ready meals are
 * eaten as they are and never need a recipe, and nothing is listed that has run out. Two
 * packs of the same food are one entry. Seasonings, sauces and baking supplies
 * are listed only when marked "use this up".
 */
export function withoutRecipe<T extends StockItem>(items: T[], ingredientsByRecipe: Map<string, string[]>, spiceRack: string[] = []): T[] {
  const ingredientNames = [...new Set([...ingredientsByRecipe.values()].flat().filter(Boolean))]
  const seen = new Set<string>()
  return items.filter(item => {
    if (item.is_leftover || item.eat_as_is || item.is_ready_meal) return false
    if (item.quantity_remaining != null && Number(item.quantity_remaining) <= 0) return false
    if (!item.use_up && isSupply(item.food_name, spiceRack)) return false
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
