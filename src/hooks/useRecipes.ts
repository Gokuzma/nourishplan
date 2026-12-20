import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import { queryKeys } from '../lib/queryKeys'
import type { Database } from '../types/database.gen'
import type { MacroSummary, Recipe, RecipeIngredient, RecipeSummary } from '../types/database'

type RecipeColumn = keyof Database['public']['Tables']['recipes']['Row']

/**
 * Every recipes column but `instructions`. The steps are about two thirds of the
 * cookbook's size (roughly 650 kB of 950 kB), and the list is loaded on most
 * pages, so they are left out here. A new recipes column must be added to this
 * list (the line below it fails to compile when database.gen.ts has a column
 * the list lacks).
 */
const RECIPE_LIST_COLUMNS = [
  'id', 'household_id', 'created_by', 'name', 'servings', 'notes', 'description', 'source_url',
  'meal_types', 'freezer_friendly', 'freezer_shelf_life_weeks', 'prep_ahead', 'prep_ahead_kind',
  'cooked_grams_per_serving', 'needs_side', 'side_kind', 'tags', 'diet_override', 'written_servings',
  'deleted_at', 'created_at', 'updated_at',
] as const satisfies readonly Exclude<RecipeColumn, 'instructions'>[]
const everyColumnListed: Exclude<RecipeColumn, 'instructions'> extends (typeof RECIPE_LIST_COLUMNS)[number] ? true : never = true
void everyColumnListed


/**
 * Returns all non-deleted recipes for the current user's household, ordered by
 * name, without their steps (see RECIPE_LIST_COLUMNS).
 */
export function useRecipes() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.recipes.list(householdId),
    queryFn: async (): Promise<RecipeSummary[]> => {
      const { data, error } = await supabase
        .from('recipes')
        .select(RECIPE_LIST_COLUMNS.join(', '))
        .eq('household_id', householdId!)
        .is('deleted_at', null)
        .order('name')

      if (error) throw error
      return (data ?? []) as unknown as RecipeSummary[]
    },
    enabled: !!householdId,
  })
}

/**
 * The steps of a few recipes, by recipe id, as stored (parse with
 * parseStepsSafely). For pages that need the steps of the recipes on screen,
 * such as today's meals, without loading the whole cookbook's.
 */
export function useRecipeInstructions(recipeIds: string[]) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const ids = [...new Set(recipeIds)].sort()

  return useQuery({
    queryKey: queryKeys.recipes.instructions(householdId, ids),
    queryFn: async (): Promise<Record<string, unknown>> => {
      const { data, error } = await supabase.from('recipes').select('id, instructions').in('id', ids)
      if (error) throw error
      return Object.fromEntries((data ?? []).map(row => [row.id, row.instructions]))
    },
    enabled: !!householdId && ids.length > 0,
  })
}

/**
 * Returns per-serving macros for every recipe in the household, keyed by
 * recipe id. The database adds up the denormalized recipe_ingredients snapshots
 * (migration 152, the same sum as calcPerServingMacros) and sends the totals
 * only, not every ingredient of every recipe.
 */
export function useRecipeMacros() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.recipes.macros(householdId),
    queryFn: async (): Promise<Map<string, MacroSummary>> => {
      const { data, error } = await supabase.rpc('recipe_macros' as never, { p_household_id: householdId } as never)

      if (error) throw error
      const totals = (data ?? {}) as Record<string, [number, number, number, number]>
      return new Map(
        Object.entries(totals).map(([id, [calories, protein, fat, carbs]]) => [id, { calories, protein, fat, carbs }]),
      )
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
      updates: { name?: string; servings?: number; written_servings?: number | null; notes?: string | null; description?: string | null; meal_types?: string[] }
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
    onSuccess: (_, { id, updates }) => {
      queryClient.invalidateQueries({ queryKey: ['recipes'] })
      queryClient.invalidateQueries({ queryKey: queryKeys.recipes.detail(id) })
      // The planned meals' saved per-serving values follow the servings (migration 157),
      // and their names follow the recipe's name (migration 162)
      if (updates.servings !== undefined || updates.name !== undefined) {
        queryClient.invalidateQueries({ queryKey: ['meals'] })
        queryClient.invalidateQueries({ queryKey: ['meal-plan-slots'] })
      }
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
