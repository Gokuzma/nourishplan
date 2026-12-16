import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { localToday } from '../utils/localDate'
import { dayBefore, dueRatingDays, ratingSettles, type RatingCook, type RatingSlotDay } from '../utils/ratingDue'

/**
 * The recipes eaten today or yesterday that are due a "how was it" question,
 * each with the day it was eaten (see dueRatingDays). Shared by the star ratings
 * and the children's reactions.
 */
export async function fetchDueMeals(householdId: string, today: string): Promise<Map<string, string>> {
  // Cooks of yesterday, today and the two days before yesterday: something made
  // ahead is asked about on the day it is eaten, and a meal not rated on its day
  // is asked about once more the next day
  const yesterday = dayBefore(today)
  const from = new Date(today + 'T00:00:00Z')
  from.setUTCDate(from.getUTCDate() - 3)
  const { data: spendLogs, error: spendError } = await supabase
    .from('spend_logs')
    .select('recipe_id, log_date, slot_ids' as 'recipe_id, log_date')
    .eq('household_id', householdId)
    .gte('log_date', from.toISOString().slice(0, 10))
    .lte('log_date', today)
    .eq('source', 'cook')
    .not('recipe_id', 'is', null)

  if (spendError) throw spendError
  const cooks = (spendLogs ?? []) as unknown as RatingCook[]
  if (cooks.length === 0) return new Map()

  // The day each planned meal a cook was for falls on, and what has been logged yesterday and today
  const slotIds = [...new Set(cooks.flatMap(cook => cook.slot_ids ?? []))]
  const slotDay = new Map<string, RatingSlotDay>()
  if (slotIds.length > 0) {
    const { data: slots } = await supabase.from('meal_plan_slots').select('id, day_index, meal_id, meal_plans(week_start)').in('id', slotIds)
    for (const slot of (slots ?? []) as unknown as { id: string; day_index: number; meal_id: string | null; meal_plans: { week_start: string } | null }[]) {
      if (!slot.meal_plans) continue
      const day = new Date(slot.meal_plans.week_start + 'T00:00:00Z')
      day.setUTCDate(day.getUTCDate() + slot.day_index)
      slotDay.set(slot.id, { date: day.toISOString().slice(0, 10), mealId: slot.meal_id })
    }
  }
  const { data: recentLogs } = await supabase
    .from('food_logs')
    .select('meal_id, log_date')
    .eq('household_id', householdId)
    .in('log_date', [yesterday, today])
    .not('meal_id', 'is', null)
  const loggedMealIdsByDate = new Map<string, Set<string>>()
  for (const log of (recentLogs ?? []) as { meal_id: string; log_date: string }[]) {
    const ids = loggedMealIdsByDate.get(log.log_date) ?? new Set<string>()
    ids.add(log.meal_id)
    loggedMealIdsByDate.set(log.log_date, ids)
  }

  return dueRatingDays(cooks, slotDay, loggedMealIdsByDate, today)
}

export function useUnratedCookedMeals(
  householdId: string | undefined,
  userId: string | undefined,
  today: string | undefined
) {
  return useQuery({
    queryKey: ['unrated-cooked', householdId, userId, today] as const,
    queryFn: async (): Promise<{ recipeId: string; recipeName: string; eatenOn: string }[]> => {
      const due = await fetchDueMeals(householdId!, today!)
      if (due.size === 0) return []

      const recipeIds = [...due.keys()]
      const { data: existingRatings, error: ratingsError } = await supabase
        .from('recipe_ratings')
        .select('recipe_id, rating, rated_at')
        .eq('rated_by_user_id', userId!)
        .in('recipe_id', recipeIds)

      if (ratingsError) throw ratingsError

      const settledIds = new Set(
        ((existingRatings ?? []) as { recipe_id: string; rating: number; rated_at: string }[])
          .filter(rating => ratingSettles(rating, due.get(rating.recipe_id)!))
          .map(rating => rating.recipe_id),
      )
      const unratedIds = recipeIds.filter(id => !settledIds.has(id))
      if (unratedIds.length === 0) return []

      const { data: recipes, error: recipesError } = await supabase
        .from('recipes')
        .select('id, name')
        .in('id', unratedIds)

      if (recipesError) throw recipesError

      // Today's meals first, then yesterday's
      return (recipes ?? [])
        .map(r => ({ recipeId: r.id, recipeName: r.name, eatenOn: due.get(r.id)! }))
        .sort((a, b) => b.eatenOn.localeCompare(a.eatenOn) || a.recipeName.localeCompare(b.recipeName))
    },
    enabled: !!householdId && !!userId && !!today,
  })
}

export function useRateMeal() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (params: {
      householdId: string
      recipeId: string
      recipeName: string
      rating: number
      userId: string
      /** With a low rating: what could be better, and whether the recipe should go. */
      feedback?: string
      deleteRequested?: boolean
    }) => {
      const today = localToday()
      const { error } = await supabase
        .from('recipe_ratings')
        .insert({
          household_id: params.householdId,
          recipe_id: params.recipeId,
          recipe_name: params.recipeName,
          rated_by_user_id: params.userId,
          rating: params.rating,
          rated_at: today,
          feedback: params.feedback ? params.feedback : null,
          delete_requested: !!params.deleteRequested,
        } as never)
      if (error) throw error
    },
    onSuccess: (_data, params) => {
      queryClient.invalidateQueries({ queryKey: ['unrated-cooked'] })
      queryClient.invalidateQueries({ queryKey: queryKeys.ratings.list(params.householdId) })
    },
  })
}
