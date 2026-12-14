import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import { queryKeys } from '../lib/queryKeys'
import type { FoodLog } from '../types/database'

export interface InsertFoodLogParams {
  member_user_id?: string | null
  member_profile_id?: string | null
  log_date: string
  slot_name?: string | null
  meal_id?: string | null
  item_type?: string | null
  item_id?: string | null
  item_name: string
  item_brand?: string | null
  servings_logged: number
  calories_per_serving: number
  protein_per_serving: number
  fat_per_serving: number
  carbs_per_serving: number
  micronutrients?: Record<string, number>
  serving_unit?: string | null
  serving_grams?: number | null
  serving_is_liquid?: boolean | null
  ingredient_grams?: Record<string, number> | null
  is_private?: boolean
  /** Eaten away from the house: nothing comes out of the inventory for it. */
  ate_out?: boolean
}

/**
 * Returns all food log entries for the given household, date, and member.
 * memberType distinguishes auth users ('user') from managed profiles ('profile').
 */
export function useFoodLogs(
  householdId: string | undefined,
  logDate: string | undefined,
  memberId: string | undefined,
  memberType: 'user' | 'profile',
) {
  return useQuery({
    queryKey: queryKeys.foodLogs.byDate(householdId, logDate, memberId),
    queryFn: async (): Promise<FoodLog[]> => {
      let query = supabase
        .from('food_logs')
        .select('*')
        .eq('household_id', householdId!)
        .eq('log_date', logDate!)
        .order('created_at', { ascending: true })

      if (memberType === 'user') {
        query = query.eq('member_user_id', memberId!)
      } else {
        query = query.eq('member_profile_id', memberId!)
      }

      const { data, error } = await query
      if (error) throw error
      return (data ?? []) as unknown as FoodLog[]
    },
    enabled: !!householdId && !!logDate && !!memberId,
  })
}

/**
 * Creates a new food log entry for the current user's household.
 * logged_by is set to the authenticated user; member targeting is via the params.
 */
export function useInsertFoodLog() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async (params: InsertFoodLogParams): Promise<FoodLog> => {
      const userId = session?.user.id
      if (!userId) throw new Error('Not authenticated')
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')

      const { data, error } = await supabase
        .from('food_logs')
        .insert({
          household_id: householdId,
          logged_by: userId,
          member_user_id: params.member_user_id ?? null,
          member_profile_id: params.member_profile_id ?? null,
          log_date: params.log_date,
          slot_name: params.slot_name ?? null,
          meal_id: params.meal_id ?? null,
          item_type: params.item_type ?? null,
          item_id: params.item_id ?? null,
          item_name: params.item_name,
          item_brand: params.item_brand ?? null,
          servings_logged: params.servings_logged,
          calories_per_serving: params.calories_per_serving,
          protein_per_serving: params.protein_per_serving,
          fat_per_serving: params.fat_per_serving,
          carbs_per_serving: params.carbs_per_serving,
          micronutrients: params.micronutrients ?? {},
          serving_unit: params.serving_unit ?? null,
          serving_grams: params.serving_grams ?? null,
          serving_is_liquid: params.serving_is_liquid ?? null,
          ingredient_grams: params.ingredient_grams ?? null,
          is_private: params.is_private ?? false,
        })
        .select()
        .single()

      if (error) throw error
      return data as unknown as FoodLog
    },
    onSuccess: (data) => {
      const householdId = membership?.household_id
      const memberId = data.member_user_id ?? data.member_profile_id ?? undefined
      queryClient.invalidateQueries({ queryKey: queryKeys.foodLogs.byDate(householdId, data.log_date, memberId) })
    },
  })
}

/**
 * Updates the servings_logged (and optionally is_private) of an existing food log entry.
 */
export function useUpdateFoodLog() {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async ({
      id,
      servings_logged,
      calories_per_serving,
      protein_per_serving,
      fat_per_serving,
      carbs_per_serving,
      is_private,
      micronutrients,
      serving_unit,
      serving_grams,
      serving_is_liquid,
      ingredient_grams,
      ate_out,
    }: {
      id: string
      servings_logged: number
      calories_per_serving?: number
      protein_per_serving?: number
      fat_per_serving?: number
      carbs_per_serving?: number
      is_private?: boolean
      micronutrients?: Record<string, number>
      serving_unit?: string
      serving_grams?: number
      serving_is_liquid?: boolean
      ingredient_grams?: Record<string, number> | null
      ate_out?: boolean
    }): Promise<FoodLog> => {
      const updates: Record<string, unknown> = { servings_logged }
      if (calories_per_serving !== undefined) updates.calories_per_serving = calories_per_serving
      if (protein_per_serving !== undefined) updates.protein_per_serving = protein_per_serving
      if (fat_per_serving !== undefined) updates.fat_per_serving = fat_per_serving
      if (carbs_per_serving !== undefined) updates.carbs_per_serving = carbs_per_serving
      if (is_private !== undefined) updates.is_private = is_private
      if (micronutrients !== undefined) updates.micronutrients = micronutrients
      if (serving_unit !== undefined) updates.serving_unit = serving_unit
      if (serving_grams !== undefined) updates.serving_grams = serving_grams
      if (serving_is_liquid !== undefined) updates.serving_is_liquid = serving_is_liquid
      if (ingredient_grams !== undefined) updates.ingredient_grams = ingredient_grams
      if (ate_out !== undefined) updates.ate_out = ate_out

      const { data, error } = await supabase
        .from('food_logs')
        .update(updates)
        .eq('id', id)
        .select()
        .single()

      if (error) throw error
      return data as unknown as FoodLog
    },
    onSuccess: (data) => {
      const householdId = membership?.household_id
      const memberId = data.member_user_id ?? data.member_profile_id ?? undefined
      queryClient.invalidateQueries({ queryKey: queryKeys.foodLogs.byDate(householdId, data.log_date, memberId) })
    },
  })
}

/**
 * Deletes a food log entry by id.
 */
export function useDeleteFoodLog() {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      const { error } = await supabase.from('food_logs').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      const householdId = membership?.household_id
      queryClient.invalidateQueries({ queryKey: ['food-logs', householdId] })
    },
  })
}

/**
 * Returns all food log entries for the given household and date, across all members.
 * Gathers per-member logs without N hook calls.
 */
export function useHouseholdDayLogs(
  householdId: string | undefined,
  logDate: string | undefined,
) {
  return useQuery({
    queryKey: queryKeys.foodLogs.byHouseholdDate(householdId, logDate),
    queryFn: async (): Promise<FoodLog[]> => {
      const { data, error } = await supabase
        .from('food_logs')
        .select('*')
        .eq('household_id', householdId!)
        .eq('log_date', logDate!)
        .order('created_at', { ascending: true })

      if (error) throw error
      return (data ?? []) as unknown as FoodLog[]
    },
    enabled: !!householdId && !!logDate,
  })
}

/**
 * Inserts multiple food log entries in a single batch (for "Log all as planned").
 */
export function useBulkInsertFoodLogs() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async (rows: InsertFoodLogParams[]): Promise<FoodLog[]> => {
      const userId = session?.user.id
      if (!userId) throw new Error('Not authenticated')
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')

      const inserts = rows.map(params => ({
        household_id: householdId,
        logged_by: userId,
        member_user_id: params.member_user_id ?? null,
        member_profile_id: params.member_profile_id ?? null,
        log_date: params.log_date,
        slot_name: params.slot_name ?? null,
        meal_id: params.meal_id ?? null,
        item_type: params.item_type ?? null,
        item_id: params.item_id ?? null,
        item_name: params.item_name,
        servings_logged: params.servings_logged,
        calories_per_serving: params.calories_per_serving,
        protein_per_serving: params.protein_per_serving,
        fat_per_serving: params.fat_per_serving,
        carbs_per_serving: params.carbs_per_serving,
        micronutrients: params.micronutrients ?? {},
        serving_unit: params.serving_unit ?? null,
        is_private: params.is_private ?? false,
      }))

      const { data, error } = await supabase
        .from('food_logs')
        .insert(inserts)
        .select()

      if (error) throw error
      return (data ?? []) as unknown as FoodLog[]
    },
    onSuccess: (data) => {
      const householdId = membership?.household_id
      // Invalidate all food-logs queries for this household (date may vary across rows)
      queryClient.invalidateQueries({ queryKey: ['food-logs', householdId] })
      // Also invalidate per-date keys found in the inserted rows
      const dates = [...new Set(data.map(r => r.log_date))]
      for (const date of dates) {
        queryClient.invalidateQueries({ queryKey: queryKeys.foodLogs.byHouseholdDate(householdId, date) })
      }
    },
  })
}

/** The kinds of log a food searched for or picked from the house makes; meals, water and recipes are logged elsewhere. */
const RECENT_FOOD_TYPES = ['food', 'usda', 'cnf', 'off', 'inventory', 'side']

/**
 * The foods a member logged lately, newest first, one per food, then those the
 * rest of the household logged: what the logging search shows before anything
 * is typed, to log the same again.
 */
export function useRecentFoods(
  householdId: string | undefined,
  memberId: string | undefined,
  memberType: 'user' | 'profile' | undefined,
  limit = 15,
) {
  return useQuery({
    queryKey: ['food-logs', householdId, 'recent', memberId] as const,
    queryFn: async (): Promise<FoodLog[]> => {
      const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10)
      const query = supabase
        .from('food_logs')
        .select('*')
        .eq('household_id', householdId!)
        .in('item_type', RECENT_FOOD_TYPES)
        .gte('log_date', since)
        .order('created_at', { ascending: false })
        .limit(600)
      const { data, error } = await query
      if (error) throw error
      // The member's own first, then what the rest of the household logged lately (a child with few logs of their own)
      const rows = (data ?? []) as unknown as FoodLog[]
      const own = (row: FoodLog) => (memberType === 'profile' ? row.member_profile_id : row.member_user_id) === memberId
      const seen = new Set<string>()
      const recent: FoodLog[] = []
      for (const row of [...rows.filter(own), ...rows.filter(row => !own(row))]) {
        const key = `${row.item_name.trim().toLowerCase()}|${(row.item_brand ?? '').trim().toLowerCase()}`
        if (seen.has(key)) continue
        seen.add(key)
        recent.push(row)
        if (recent.length >= limit) break
      }
      return recent
    },
    enabled: !!householdId && !!memberId && !!memberType,
  })
}
