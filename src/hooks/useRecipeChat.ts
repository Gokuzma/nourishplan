import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import { useCommitGapRecipes, type ProposedIngredient, type ProposedRecipe } from './useRecipeSupply'
import type { RecipeType } from '../utils/recipeSupply'

export interface RecipeDraftIngredient extends ProposedIngredient {
  display_amount: number | null
  display_unit: string | null
}

/** A recipe the helper drafted. It is not a saved recipe until it is saved. */
export interface RecipeDraft {
  name: string
  slot: RecipeType
  servings: number
  instructions: string
  ingredients: RecipeDraftIngredient[]
  description?: string
}

export interface RecipeChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  recipes: RecipeDraft[]
  created_at: string
}

const UNAVAILABLE = 'The recipe helper could not answer just now. Try again in a moment.'

/** The signed-in member's conversation with the recipe helper, oldest first. */
export function useRecipeChatMessages() {
  const { session } = useAuth()
  const userId = session?.user.id
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.recipeChat.list(householdId, userId),
    queryFn: async (): Promise<RecipeChatMessage[]> => {
      const { data, error } = await supabase
        .from('recipe_chat_messages')
        .select('id, role, content, recipes, created_at')
        .eq('household_id', householdId!)
        .eq('user_id', userId!)
        .is('cleared_at', null)
        .order('created_at', { ascending: true })
      if (error) throw error
      return (data ?? []) as unknown as RecipeChatMessage[]
    },
    enabled: !!householdId && !!userId,
  })
}

export function useSendRecipeChat() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (message: string) => {
      const { data, error } = await supabase.functions.invoke('recipe-chat', {
        body: { householdId, message },
      })
      if (error) throw error
      if (!data?.success) throw new Error(data?.error ?? UNAVAILABLE)
      return data as { success: true; reply: string; recipes: RecipeDraft[]; remaining: number }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recipe-chat', householdId] })
    },
  })
}

/** "Start over": clears the signed-in member's conversation. */
export function useResetRecipeChat() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('recipe-chat', {
        body: { householdId, reset: true },
      })
      if (error) throw error
      if (!data?.success) throw new Error(data?.error ?? 'The conversation could not be cleared. Try again.')
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recipe-chat', householdId] })
    },
  })
}

/** Saves one draft as an ordinary recipe and gives back the new recipe. */
export function useSaveRecipeDraft() {
  const commit = useCommitGapRecipes()

  return useMutation({
    mutationFn: async (draft: RecipeDraft): Promise<{ id: string; name: string }> => {
      const created = await commit.mutateAsync([draft as ProposedRecipe])
      if (!created[0]) throw new Error('That recipe could not be saved. Try again.')
      return created[0]
    },
  })
}
