import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useHousehold } from './useHousehold'
import { useRecipeMacros } from './useRecipes'
import type { RecipeFacts } from '../utils/recipeFilters'

/**
 * What the Recipes page searches and filters on beyond the recipe itself: each
 * recipe's ingredient names, its per-serving macros and its average rating.
 */
export function useRecipeFacts(recipeIds: string[]): RecipeFacts {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const { data: macros } = useRecipeMacros()
  const idsKey = useMemo(() => [...recipeIds].sort().join(','), [recipeIds])

  const { data: ingredients } = useQuery({
    queryKey: ['recipe-facts', householdId, 'ingredients', idsKey],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('recipe_ingredients')
        .select('recipe_id, ingredient_name')
        .in('recipe_id', recipeIds)
      if (error) throw error
      const byRecipe = new Map<string, string[]>()
      for (const row of data ?? []) byRecipe.set(row.recipe_id, [...(byRecipe.get(row.recipe_id) ?? []), row.ingredient_name ?? ''])
      return byRecipe
    },
    enabled: !!householdId && recipeIds.length > 0,
  })

  const { data: ratings } = useQuery({
    queryKey: ['recipe-facts', householdId, 'ratings'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('recipe_ratings')
        .select('recipe_id, rating')
        .eq('household_id', householdId!)
        // A low rating stops counting once the recipe was changed for it
        .or('addressed_at.is.null,rating.gt.3')
      if (error) throw error
      const sums = new Map<string, { total: number; count: number }>()
      for (const row of data ?? []) {
        if (!row.recipe_id) continue
        const sum = sums.get(row.recipe_id) ?? { total: 0, count: 0 }
        sums.set(row.recipe_id, { total: sum.total + row.rating, count: sum.count + 1 })
      }
      return new Map([...sums].map(([id, sum]) => [id, sum.total / sum.count]))
    },
    enabled: !!householdId,
  })

  return useMemo(() => ({ ingredients, macros, ratings }), [ingredients, macros, ratings])
}
