import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useHousehold } from './useHousehold'
import { queryKeys } from '../lib/queryKeys'

/** A recipe a plan run suggested for a meal the cookbook could not fill. */
export interface RecipeIdea {
  id: string
  name: string
  description: string | null
  prep_minutes: number | null
  week_start: string | null
  created_at: string
}

/** The household's meal ideas not yet added to the cookbook or dismissed, newest first. */
export function useRecipeIdeas() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.recipes.ideas(householdId),
    queryFn: async (): Promise<RecipeIdea[]> => {
      const { data, error } = await supabase
        .from('recipe_ideas')
        .select('id, name, description, prep_minutes, week_start, created_at')
        .eq('household_id', householdId!)
        .is('recipe_id', null)
        .is('dismissed_at', null)
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as RecipeIdea[]
    },
    enabled: !!householdId,
  })
}

/**
 * Writes a full recipe for an idea and adds it to the cookbook, then marks the
 * idea as added. Resolves to the new recipe's id.
 */
export async function addIdeaToRecipes(idea: { name: string; description: string | null }, householdId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('create-recipe-from-suggestion', {
    body: { name: idea.name, description: idea.description ?? '' },
  })
  if (error || !data?.success) throw error ?? new Error(data?.error ?? 'Could not add the recipe')
  await supabase
    .from('recipe_ideas')
    .update({ recipe_id: data.recipeId })
    .eq('household_id', householdId)
    .ilike('name', idea.name.trim().replace(/[%_\\]/g, '\\$&'))
  return data.recipeId as string
}

/** Adds an idea to the cookbook (see addIdeaToRecipes). */
export function useAddRecipeIdea() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (idea: RecipeIdea) => addIdeaToRecipes(idea, householdId!),
    // The ideas list keeps the added idea, with its check, while the page is
    // open; it is marked out of date, so it is read afresh when next shown
    onSuccess: () => {
      queryClient.invalidateQueries({ predicate: query => query.queryKey[0] === 'recipes' && query.queryKey[1] === householdId && query.queryKey[2] !== 'ideas' })
      queryClient.invalidateQueries({ queryKey: queryKeys.recipes.ideas(householdId), refetchType: 'none' })
    },
  })
}

/** Takes an idea off the list for good. */
export function useDismissRecipeIdea() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('recipe_ideas').update({ dismissed_at: new Date().toISOString() }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.recipes.ideas(householdId) })
    },
  })
}
