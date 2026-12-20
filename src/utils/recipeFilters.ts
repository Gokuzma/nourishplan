// Search, filters and sorting for the Recipes page.

import type { Diet } from '../types/database'
import { recipeDiet } from './recipeDiet'
import { matchesSearch } from './search'
import { NOT_A_MEAL_TYPES } from './recipeSupply'

export interface FilterableRecipe {
  id: string
  name: string
  notes?: string | null
  meal_types?: string[] | null
  freezer_friendly?: boolean | null
  tags?: string[] | null
  diet_override?: Diet | null
  created_at: string
}

export type RecipeSort = 'name' | 'newest' | 'protein' | 'calories'

export interface RecipeFilters {
  /** Words to find in the name, the notes or the ingredients; all must match. */
  search: string
  /** A meal (Breakfast, Lunch, Dinner, Snacks) or a kind (Dessert, Side, Beverage, Ingredient); null for any. */
  mealType: string | null
  freezerOnly: boolean
  /** Rated 4 or more on average. */
  favouritesOnly: boolean
  /** At least HIGH_PROTEIN_GRAMS of protein a serving. */
  highProteinOnly: boolean
  /** Vegetarian or vegan, from the ingredients or the household's correction. */
  vegetarianOnly: boolean
  veganOnly: boolean
  /** The household's own tags; a recipe must have all of them. */
  tags: string[]
  sort: RecipeSort
}

export const NO_FILTERS: RecipeFilters = {
  search: '', mealType: null, freezerOnly: false, favouritesOnly: false, highProteinOnly: false,
  vegetarianOnly: false, veganOnly: false, tags: [], sort: 'name',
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

/** The filters kept behind the Filters button: the cooking ones and the tags. */
export function moreFilterCount(filters: RecipeFilters): number {
  return [filters.vegetarianOnly, filters.veganOnly, filters.highProteinOnly, filters.freezerOnly].filter(Boolean).length + (filters.tags ?? []).length
}

export function activeFilterCount(filters: RecipeFilters): number {
  return [filters.search.trim() !== '', filters.mealType !== null, filters.favouritesOnly].filter(Boolean).length + moreFilterCount(filters)
}

/** The same tag whatever its capitals or spaces. */
export const tagKey = (tag: string) => tag.trim().toLowerCase()

/**
 * The recipes that match, in the chosen order. A recipe with no meal types set
 * fits any meal, as it does in the planner; the kinds that are not a meal
 * (Dessert, Side, Beverage, Ingredient) show only the recipes marked as one.
 */
export function filterRecipes<T extends FilterableRecipe>(recipes: T[], filters: RecipeFilters, facts: RecipeFacts = {}): T[] {
  const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean)
  const matches = recipes.filter(recipe => {
    if (words.length > 0) {
      const text = [recipe.name, recipe.notes ?? '', ...(recipe.tags ?? []), ...(facts.ingredients?.get(recipe.id) ?? [])].join(' ').toLowerCase()
      if (!matchesSearch(text, filters.search)) return false
    }
    if (filters.mealType) {
      const types = recipe.meal_types ?? []
      // A recipe with nothing picked fits any meal, but is not a dessert, a side or a drink
      const fitsAnyMeal = types.length === 0 && !NOT_A_MEAL_TYPES.includes(filters.mealType)
      if (!fitsAnyMeal && !types.includes(filters.mealType)) return false
    }
    if (filters.freezerOnly && recipe.freezer_friendly !== true) return false
    if (filters.favouritesOnly && !((facts.ratings?.get(recipe.id) ?? 0) >= FAVOURITE_RATING)) return false
    if (filters.highProteinOnly && !((facts.macros?.get(recipe.id)?.protein ?? 0) >= HIGH_PROTEIN_GRAMS)) return false
    if (filters.vegetarianOnly || filters.veganOnly) {
      const diet = recipeDiet(recipe, facts.ingredients?.get(recipe.id))
      if (filters.veganOnly && diet !== 'vegan') return false
      if (filters.vegetarianOnly && diet !== 'vegan' && diet !== 'vegetarian') return false
    }
    const wanted = (filters.tags ?? []).map(tagKey)
    if (wanted.length > 0) {
      const has = new Set((recipe.tags ?? []).map(tagKey))
      if (!wanted.every(tag => has.has(tag))) return false
    }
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
    default: {
      // With words searched for, the recipes named for them come first ("garlic" finds the garlic
      // pasta before every recipe that merely has garlic in it), then those with some of the words
      // in the name, then the rest; by name within each
      if (words.length === 0) return matches.sort(byName)
      const rank = (recipe: T) => {
        const inName = words.filter(word => matchesSearch(recipe.name, word)).length
        return inName === words.length ? 0 : inName > 0 ? 1 : 2
      }
      return matches.sort((a, b) => rank(a) - rank(b) || byName(a, b))
    }
  }
}
