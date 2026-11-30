// Search, filters and sorting for the Recipes page.

export interface FilterableRecipe {
  id: string
  name: string
  notes?: string | null
  meal_types?: string[] | null
  freezer_friendly?: boolean | null
  created_at: string
}

export type RecipeSort = 'name' | 'newest' | 'protein' | 'calories'

export interface RecipeFilters {
  /** Words to find in the name, the notes or the ingredients; all must match. */
  search: string
  /** Breakfast, Lunch, Dinner or Snacks; null for any. */
  mealType: string | null
  freezerOnly: boolean
  /** Rated 4 or more on average. */
  favouritesOnly: boolean
  /** At least HIGH_PROTEIN_GRAMS of protein a serving. */
  highProteinOnly: boolean
  sort: RecipeSort
}

export const NO_FILTERS: RecipeFilters = {
  search: '', mealType: null, freezerOnly: false, favouritesOnly: false, highProteinOnly: false, sort: 'name',
}

export const HIGH_PROTEIN_GRAMS = 25
export const FAVOURITE_RATING = 4

export interface RecipeFacts {
  /** Ingredient names by recipe id. */
  ingredients?: Map<string, string[]>
  /** Per-serving calories and protein by recipe id. */
  macros?: Map<string, { calories: number; protein: number }>
  /** Average rating by recipe id. */
  ratings?: Map<string, number>
}

export function activeFilterCount(filters: RecipeFilters): number {
  return [filters.search.trim() !== '', filters.mealType !== null, filters.freezerOnly, filters.favouritesOnly, filters.highProteinOnly]
    .filter(Boolean).length
}

/**
 * The recipes that match, in the chosen order. A recipe with no meal types set
 * fits any meal, as it does in the planner.
 */
export function filterRecipes<T extends FilterableRecipe>(recipes: T[], filters: RecipeFilters, facts: RecipeFacts = {}): T[] {
  const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean)
  const matches = recipes.filter(recipe => {
    if (words.length > 0) {
      const text = [recipe.name, recipe.notes ?? '', ...(facts.ingredients?.get(recipe.id) ?? [])].join(' ').toLowerCase()
      if (!words.every(word => text.includes(word))) return false
    }
    if (filters.mealType) {
      const types = recipe.meal_types ?? []
      if (types.length > 0 && !types.includes(filters.mealType)) return false
    }
    if (filters.freezerOnly && recipe.freezer_friendly !== true) return false
    if (filters.favouritesOnly && !((facts.ratings?.get(recipe.id) ?? 0) >= FAVOURITE_RATING)) return false
    if (filters.highProteinOnly && !((facts.macros?.get(recipe.id)?.protein ?? 0) >= HIGH_PROTEIN_GRAMS)) return false
    return true
  })

  const byName = (a: T, b: T) => a.name.localeCompare(b.name)
  const macro = (recipe: T, key: 'calories' | 'protein') => facts.macros?.get(recipe.id)?.[key] ?? 0
  switch (filters.sort) {
    case 'newest':
      return matches.sort((a, b) => b.created_at.localeCompare(a.created_at) || byName(a, b))
    case 'protein':
      return matches.sort((a, b) => macro(b, 'protein') - macro(a, 'protein') || byName(a, b))
    case 'calories':
      // Lowest first; recipes with no nutrition data go last
      return matches.sort((a, b) => (macro(a, 'calories') || Infinity) - (macro(b, 'calories') || Infinity) || byName(a, b))
    default:
      return matches.sort(byName)
  }
}
