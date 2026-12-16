import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { fetchDueMeals } from './useRatings'
import { reactionSettles } from '../utils/childReactions'
import type { ChildMealReaction, ChildReaction } from '../types/database'

/** A meal one child has not been marked for yet. */
export interface DueChildReaction {
  profileId: string
  recipeId: string
  recipeName: string
  eatenOn: string
}

/**
 * The meals eaten today or yesterday that each child has no reaction for yet,
 * found the same way as the star ratings' question (fetchDueMeals).
 */
export function useDueChildReactions(householdId: string | undefined, childIds: string[], today: string | undefined) {
  return useQuery({
    queryKey: [...queryKeys.childReactions.due(householdId, today), childIds.join(',')] as const,
    queryFn: async (): Promise<DueChildReaction[]> => {
      const due = await fetchDueMeals(householdId!, today!)
      if (due.size === 0) return []
      const recipeIds = [...due.keys()]

      const [{ data: saved, error: savedError }, { data: recipes, error: recipesError }] = await Promise.all([
        supabase
          .from('child_meal_reactions')
          .select('member_profile_id, recipe_id, eaten_on')
          .in('member_profile_id', childIds)
          .in('recipe_id', recipeIds),
        supabase.from('recipes').select('id, name').in('id', recipeIds),
      ])
      if (savedError) throw savedError
      if (recipesError) throw recipesError

      const nameOf = new Map((recipes ?? []).map(recipe => [recipe.id, recipe.name]))
      const settled = new Set(
        (saved ?? [])
          .filter(row => row.recipe_id && reactionSettles(row, due.get(row.recipe_id)!))
          .map(row => `${row.member_profile_id}:${row.recipe_id}`),
      )
      const result: DueChildReaction[] = []
      for (const profileId of childIds) {
        for (const recipeId of recipeIds) {
          const recipeName = nameOf.get(recipeId)
          if (!recipeName || settled.has(`${profileId}:${recipeId}`)) continue
          result.push({ profileId, recipeId, recipeName, eatenOn: due.get(recipeId)! })
        }
      }
      // Today's meals first, then yesterday's
      return result.sort((a, b) => b.eatenOn.localeCompare(a.eatenOn) || a.recipeName.localeCompare(b.recipeName))
    },
    enabled: !!householdId && !!today && childIds.length > 0,
  })
}

/** The household's children's reactions, for one recipe or for every recipe. */
export function useChildReactions(householdId: string | undefined, recipeId?: string) {
  return useQuery({
    queryKey: queryKeys.childReactions.list(householdId, recipeId),
    queryFn: async (): Promise<ChildMealReaction[]> => {
      let query = supabase
        .from('child_meal_reactions')
        .select('*')
        .eq('household_id', householdId!)
        .order('eaten_on', { ascending: false })
      if (recipeId) query = query.eq('recipe_id', recipeId)
      const { data, error } = await query
      if (error) throw error
      return (data ?? []) as ChildMealReaction[]
    },
    enabled: !!householdId,
  })
}

/** Saves a child's reaction to a meal on a day; a second answer for the same day replaces the first. */
export function useSaveChildReaction() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (params: {
      householdId: string
      profileId: string
      recipeId: string
      recipeName: string
      eatenOn: string
      reaction: ChildReaction
      note?: string
    }) => {
      const { error } = await supabase
        .from('child_meal_reactions')
        .upsert(
          {
            household_id: params.householdId,
            member_profile_id: params.profileId,
            recipe_id: params.recipeId,
            recipe_name: params.recipeName,
            eaten_on: params.eatenOn,
            reaction: params.reaction,
            note: params.note?.trim() ? params.note.trim() : null,
          },
          { onConflict: 'member_profile_id,recipe_id,eaten_on' },
        )
      if (error) throw error
    },
    onSuccess: (_data, params) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.childReactions.all(params.householdId) })
    },
  })
}
