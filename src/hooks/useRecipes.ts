import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import { queryKeys } from '../lib/queryKeys'
import { calcPerServingMacros, type IngredientMacroRow } from '../utils/recipeMacros'
import type { MacroSummary, Recipe, RecipeIngredient } from '../types/database'

/**
 * Returns all non-deleted recipes for the current user's household, ordered by name.
 */
export function useRecipes() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.recipes.list(householdId),
    queryFn: async (): Promise<Recipe[]> => {
      const { data, error } = await supabase
        .from('recipes')
        .select('*')
        .eq('household_id', householdId!)
        .is('deleted_at', null)
        .order('name')

      if (error) throw error
      return (data ?? []) as unknown as Recipe[]
    },
    enabled: !!householdId,
  })
}

/**
 * Returns per-serving macros for every recipe in the household, keyed by
 * recipe id, computed from the denormalized recipe_ingredients snapshots.
 */
export function useRecipeMacros() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.recipes.macros(householdId),
    queryFn: async (): Promise<Map<string, MacroSummary>> => {
      const { data, error } = await supabase
        .from('recipes')
        .select('id, servings, recipe_ingredients(quantity_grams, calories_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g)')
        .eq('household_id', householdId!)
        .is('deleted_at', null)

      if (error) throw error
      const rows = (data ?? []) as { id: string; servings: number; recipe_ingredients: IngredientMacroRow[] }[]
      return new Map(rows.map((r) => [r.id, calcPerServingMacros(r.recipe_ingredients ?? [], r.servings)]))
    },
    enabled: !!householdId,
  })
}

/**
 * Each recipe's ingredient names and weights, by recipe id. A plain object so
 * the copy kept on the device can hold it.
 */
export function useRecipeIngredientLists() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.recipes.ingredientLists(householdId),
    queryFn: async (): Promise<Record<string, { ingredient_name: string | null; quantity_grams: number | null }[]>> => {
      const { data, error } = await supabase
        .from('recipes')
        .select('id, recipe_ingredients(ingredient_name, quantity_grams)')
        .eq('household_id', householdId!)
        .is('deleted_at', null)

      if (error) throw error
      const rows = (data ?? []) as { id: string; recipe_ingredients: { ingredient_name: string | null; quantity_grams: number | null }[] }[]
      return Object.fromEntries(rows.map((r) => [r.id, r.recipe_ingredients ?? []]))
    },
    enabled: !!householdId,
  })
}

/**
 * Returns a single recipe by id.
 */
export function useRecipe(id: string) {
  return useQuery({
    queryKey: queryKeys.recipes.detail(id),
    queryFn: async (): Promise<Recipe | null> => {
      const { data, error } = await supabase
        .from('recipes')
        .select('*')
        .eq('id', id)
        .single()

      if (error) throw error
      return data as unknown as Recipe
    },
    enabled: !!id,
  })
}

/**
 * Returns all ingredients for a recipe, ordered by sort_order.
 */
export function useRecipeIngredients(recipeId: string) {
  return useQuery({
    queryKey: queryKeys.recipes.ingredients(recipeId),
    queryFn: async (): Promise<RecipeIngredient[]> => {
      const { data, error } = await supabase
        .from('recipe_ingredients')
        .select('*')
        .eq('recipe_id', recipeId)
        .order('sort_order')

      if (error) throw error
      return (data ?? []) as unknown as RecipeIngredient[]
    },
    enabled: !!recipeId,
  })
}

/**
 * Creates a new recipe in the current user's household.
 */
export function useCreateRecipe() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async ({ name, servings }: { name: string; servings: number }): Promise<Recipe> => {
      const userId = session?.user.id
      if (!userId) throw new Error('Not authenticated')
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')

      const { data, error } = await supabase
        .from('recipes')
        .insert({ name, servings, household_id: householdId, created_by: userId })
        .select()
        .single()

      if (error) throw error
      return data as unknown as Recipe
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recipes'] })
    },
  })
}

/**
 * Updates an existing recipe's name or servings.
 */
export function useUpdateRecipe() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      id,
      updates,
    }: {
      id: string
      updates: { name?: string; servings?: number; notes?: string | null; description?: string | null; meal_types?: string[] }
    }): Promise<Recipe> => {
      const { data, error } = await supabase
        .from('recipes')
        .update(updates)
        .eq('id', id)
        .select()
        .single()

      if (error) throw error
      return data as unknown as Recipe
    },
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['recipes'] })
      queryClient.invalidateQueries({ queryKey: queryKeys.recipes.detail(id) })
    },
  })
}

/**
 * Deletes a recipe by id.
 */
export function useDeleteRecipe() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      const { error } = await supabase
        .from('recipes')
        .delete()
        .eq('id', id)

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recipes'] })
      queryClient.invalidateQueries({ queryKey: ['meals'] })
      queryClient.invalidateQueries({ queryKey: ['meal-plan-slots'] })
    },
  })
}

/**
 * Adds an ingredient to a recipe.
 */
export function useAddIngredient() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      recipe_id,
      ingredient_type,
      ingredient_id,
      quantity_grams,
      weight_state = 'raw',
      sort_order = 0,
      ingredient_name,
      calories_per_100g,
      protein_per_100g,
      fat_per_100g,
      carbs_per_100g,
      micronutrients,
      display_amount,
      display_unit,
    }: {
      recipe_id: string
      ingredient_type: 'food' | 'recipe'
      ingredient_id: string
      quantity_grams: number
      weight_state?: 'raw' | 'cooked'
      sort_order?: number
      ingredient_name?: string
      calories_per_100g?: number
      protein_per_100g?: number
      fat_per_100g?: number
      carbs_per_100g?: number
      micronutrients?: Record<string, number> | null
      display_amount?: number | null
      display_unit?: string | null
    }): Promise<RecipeIngredient> => {
      const { data, error } = await supabase
        .from('recipe_ingredients')
        .insert({
          recipe_id,
          ingredient_type,
          ingredient_id,
          quantity_grams,
          weight_state,
          sort_order,
          ingredient_name: ingredient_name ?? null,
          calories_per_100g: calories_per_100g ?? null,
          protein_per_100g: protein_per_100g ?? null,
          fat_per_100g: fat_per_100g ?? null,
          carbs_per_100g: carbs_per_100g ?? null,
          micronutrients: micronutrients ?? null,
          display_amount: display_amount ?? null,
          display_unit: display_unit ?? null,
        })
        .select()
        .single()

      if (error) throw error
      return data as unknown as RecipeIngredient
    },
    onSuccess: (_, { recipe_id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.recipes.ingredients(recipe_id) })
    },
  })
}

/**
 * Updates an ingredient row (quantity, weight_state, or sort_order).
 */
export function useUpdateIngredient() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      id,
      updates,
    }: {
      id: string
      recipe_id: string
      updates: { quantity_grams?: number; weight_state?: 'raw' | 'cooked'; sort_order?: number; display_amount?: number | null; display_unit?: string | null }
    }): Promise<RecipeIngredient> => {
      const { data, error } = await supabase
        .from('recipe_ingredients')
        .update(updates)
        .eq('id', id)
        .select()
        .single()

      if (error) throw error
      return data as unknown as RecipeIngredient
    },
    onSuccess: (_, { recipe_id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.recipes.ingredients(recipe_id) })
    },
  })
}

/**
 * Removes an ingredient from a recipe.
 */
export function useRemoveIngredient() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id }: { id: string; recipe_id: string }): Promise<void> => {
      const { error } = await supabase.from('recipe_ingredients').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: (_, { recipe_id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.recipes.ingredients(recipe_id) })
    },
  })
}
