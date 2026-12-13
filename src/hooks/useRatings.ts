import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { localToday } from '../utils/localDate'

export function useUnratedCookedMeals(
  householdId: string | undefined,
  userId: string | undefined,
  today: string | undefined
) {
  return useQuery({
    queryKey: ['unrated-cooked', householdId, userId, today] as const,
    queryFn: async (): Promise<{ recipeId: string; recipeName: string }[]> => {
      // Cooks of today and the two days before: something made ahead is asked about on the day it is eaten
      const from = new Date(today! + 'T00:00:00Z')
      from.setUTCDate(from.getUTCDate() - 2)
      const { data: spendLogs, error: spendError } = await supabase
        .from('spend_logs')
        .select('recipe_id, log_date, slot_ids' as 'recipe_id, log_date')
        .eq('household_id', householdId!)
        .gte('log_date', from.toISOString().slice(0, 10))
        .lte('log_date', today!)
        .eq('source', 'cook')
        .not('recipe_id', 'is', null)

      if (spendError) throw spendError
      const cooks = (spendLogs ?? []) as unknown as { recipe_id: string; log_date: string; slot_ids: string[] | null }[]
      if (cooks.length === 0) return []

      // The day each planned meal a cook was for falls on, and what has been logged today
      const slotIds = [...new Set(cooks.flatMap(cook => cook.slot_ids ?? []))]
      const slotDay = new Map<string, { date: string; mealId: string | null }>()
      if (slotIds.length > 0) {
        const { data: slots } = await supabase.from('meal_plan_slots').select('id, day_index, meal_id, meal_plans(week_start)').in('id', slotIds)
        for (const slot of (slots ?? []) as unknown as { id: string; day_index: number; meal_id: string | null; meal_plans: { week_start: string } | null }[]) {
          if (!slot.meal_plans) continue
          const day = new Date(slot.meal_plans.week_start + 'T00:00:00Z')
          day.setUTCDate(day.getUTCDate() + slot.day_index)
          slotDay.set(slot.id, { date: day.toISOString().slice(0, 10), mealId: slot.meal_id })
        }
      }
      const { data: loggedToday } = await supabase.from('food_logs').select('meal_id').eq('household_id', householdId!).eq('log_date', today!).not('meal_id', 'is', null)
      const loggedMealIds = new Set((loggedToday ?? []).map(log => log.meal_id as string))

      // Cooked and eaten today: asked straight away. Made ahead: asked on its day, once it is logged.
      // A cook that names no planned meal is asked about on the day it was cooked.
      const due = cooks.filter(cook => {
        const days = (cook.slot_ids ?? []).map(id => slotDay.get(id)).filter((day): day is { date: string; mealId: string | null } => !!day)
        if (days.length === 0) return cook.log_date === today
        return days.some(day => day.date === today && (cook.log_date === today || (day.mealId !== null && loggedMealIds.has(day.mealId))))
      })
      if (due.length === 0) return []

      const recipeIds = [...new Set(due.map(cook => cook.recipe_id))]

      // Not asked again: rated today, or rated 4 stars or more at any time (a recipe
      // given 3 or less is asked about again, to see whether it got better)
      const { data: existingRatings, error: ratingsError } = await supabase
        .from('recipe_ratings')
        .select('recipe_id, rating, rated_at')
        .eq('rated_by_user_id', userId!)
        .in('recipe_id', recipeIds)

      if (ratingsError) throw ratingsError

      const ratedIds = new Set(
        ((existingRatings ?? []) as { recipe_id: string; rating: number; rated_at: string }[])
          .filter(r => r.rated_at === today || Number(r.rating) >= 4)
          .map(r => r.recipe_id),
      )
      const unratedIds = recipeIds.filter(id => !ratedIds.has(id))
      if (unratedIds.length === 0) return []

      const { data: recipes, error: recipesError } = await supabase
        .from('recipes')
        .select('id, name')
        .in('id', unratedIds)

      if (recipesError) throw recipesError

      return (recipes ?? []).map(r => ({ recipeId: r.id, recipeName: r.name }))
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
