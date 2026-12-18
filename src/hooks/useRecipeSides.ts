import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { localToday } from '../utils/localDate'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'

/**
 * Something a recipe is usually eaten with (the bun with the pulled pork, the
 * rice with the curry): another recipe, or a food from the house. It goes on
 * the plan with the recipe, and one serving of the recipe leaves room for it.
 */
export interface RecipeSide {
  id: string
  recipe_id: string
  /** The recipe it is, when it is one. */
  side_recipe_id: string | null
  /** The food in the house it was picked as. */
  inventory_item_id: string | null
  name: string
  /** One serving of it: kept for a food from the house; a recipe's are read from the recipe. */
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  /** Servings of it with one full portion of the recipe. */
  servings_each: number
  /** Eaten whole, one each (a bun): everyone has it all, not their share. */
  whole: boolean
  sort_order: number
}

const COLUMNS = 'id, recipe_id, side_recipe_id, inventory_item_id, name, calories, protein_g, carbs_g, fat_g, servings_each, whole, sort_order'

/**
 * The calories a recipe's usual sides add to a full portion's plate. A side
 * that is a recipe counts one serving of it as the recipe stands now.
 */
export function usualSideCalories(sides: RecipeSide[], recipeCalories?: Map<string, { calories: number }>): number {
  return sides.reduce((sum, side) => sum + (
    side.side_recipe_id
      ? recipeCalories?.get(side.side_recipe_id)?.calories ?? Number(side.calories)
      : Number(side.calories) * Number(side.servings_each)
  ), 0)
}

export function useRecipeSides(recipeId: string | undefined) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.recipeSides.list(householdId, recipeId),
    queryFn: async (): Promise<RecipeSide[]> => {
      const { data, error } = await supabase
        .from('recipe_sides')
        .select(COLUMNS)
        .eq('recipe_id', recipeId!)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true })
      if (error) throw error
      return (data ?? []).map(row => ({
        ...row,
        calories: Number(row.calories), protein_g: Number(row.protein_g), carbs_g: Number(row.carbs_g), fat_g: Number(row.fat_g),
        servings_each: Number(row.servings_each),
      }))
    },
    enabled: !!householdId && !!recipeId,
  })
}

export interface NewRecipeSide {
  name: string
  sideRecipeId?: string
  inventoryItemId?: string
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  servingsEach: number
  whole: boolean
}

/**
 * Adds, changes and removes a recipe's usual sides. After each change the
 * meals of the recipe planned from today on get the new sides.
 */
export function useChangeRecipeSides(recipeId: string) {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  async function followOnThePlan() {
    const { error } = await supabase.rpc('refresh_usual_sides', { p_recipe_id: recipeId, p_from: localToday() })
    if (error) throw error
  }
  const onSettled = () => {
    queryClient.invalidateQueries({ queryKey: ['recipe-sides', householdId] })
    queryClient.invalidateQueries({ queryKey: ['slot-sides', householdId] })
  }

  const add = useMutation({
    mutationFn: async (side: NewRecipeSide & { sortOrder: number }) => {
      const { error } = await supabase.from('recipe_sides').insert({
        household_id: householdId!,
        recipe_id: recipeId,
        side_recipe_id: side.sideRecipeId ?? null,
        inventory_item_id: side.inventoryItemId ?? null,
        name: side.name.slice(0, 200),
        calories: side.calories,
        protein_g: side.protein_g,
        carbs_g: side.carbs_g,
        fat_g: side.fat_g,
        servings_each: side.servingsEach,
        whole: side.whole,
        sort_order: side.sortOrder,
        created_by: session!.user.id,
      })
      if (error) throw error
      await followOnThePlan()
    },
    onSettled,
  })

  const change = useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: { servings_each?: number; whole?: boolean } }) => {
      const { error } = await supabase.from('recipe_sides').update(updates).eq('id', id)
      if (error) throw error
      await followOnThePlan()
    },
    onSettled,
  })

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('recipe_sides').delete().eq('id', id)
      if (error) throw error
      await followOnThePlan()
    },
    onSettled,
  })

  return { add, change, remove }
}
