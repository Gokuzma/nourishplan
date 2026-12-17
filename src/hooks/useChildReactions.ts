import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { fetchDueMealsWithSlots, type DueMealSlot } from './useRatings'
import { childWasAtMeal, reactionSettles } from '../utils/childReactions'
import { dayOfWeekFor } from '../utils/mealPlan'
import type { ChildMealReaction, ChildReaction } from '../types/database'

/** A meal one child has not been marked for yet. */
export interface DueChildReaction {
  profileId: string
  recipeId: string
  recipeName: string
  eatenOn: string
  /** The answer already saved for this meal, if any (the meal stays listed so a note can be added). */
  saved?: { reaction: ChildReaction; note: string | null }
}

/**
 * The meals eaten today or yesterday for each child, with the answer saved for each if there is one,
 * found the same way as the star ratings' question (fetchDueMeals), leaving out
 * meals the child was not at (away in their schedule, skipped, or 0 servings).
 */
export function useDueChildReactions(householdId: string | undefined, childIds: string[], today: string | undefined) {
  return useQuery({
    queryKey: [...queryKeys.childReactions.due(householdId, today), childIds.join(',')] as const,
    queryFn: async (): Promise<DueChildReaction[]> => {
      const { due, slotsByRecipeId } = await fetchDueMealsWithSlots(householdId!, today!)
      if (due.size === 0) return []
      const recipeIds = [...due.keys()]
      const dueSlots = [...slotsByRecipeId.values()].flat()
      const slotIds = [...new Set(dueSlots.map(slot => slot.id))]
      const weekStarts = [...new Set(dueSlots.map(slot => slot.weekStart))]

      const [
        { data: saved, error: savedError },
        { data: recipes, error: recipesError },
        { data: schedule, error: scheduleError },
        { data: exceptions, error: exceptionsError },
        { data: skips, error: skipsError },
      ] = await Promise.all([
        supabase
          .from('child_meal_reactions')
          .select('member_profile_id, recipe_id, eaten_on, reaction, note')
          .in('member_profile_id', childIds)
          .in('recipe_id', recipeIds),
        supabase.from('recipes').select('id, name').in('id', recipeIds),
        supabase
          .from('member_schedule_slots')
          .select('member_profile_id, day_of_week, slot_name, status')
          .in('member_profile_id', childIds),
        supabase
          .from('member_schedule_exceptions')
          .select('member_profile_id, week_start, day_of_week, slot_name, status')
          .in('member_profile_id', childIds)
          .in('week_start', weekStarts.length > 0 ? weekStarts : ['1970-01-01']),
        supabase
          .from('plan_slot_skips')
          .select('slot_id, member_id')
          .in('slot_id', slotIds.length > 0 ? slotIds : ['00000000-0000-0000-0000-000000000000']),
      ])
      if (savedError) throw savedError
      if (recipesError) throw recipesError
      if (scheduleError) throw scheduleError
      if (exceptionsError) throw exceptionsError
      if (skipsError) throw skipsError

      // A child's schedule status at a meal: this week's change if there is one, else the usual week
      const scheduleKey = (slot: DueMealSlot) => `${dayOfWeekFor(slot.weekStart, slot.dayIndex)}:${slot.slotName === 'Snacks' ? 'Snack' : slot.slotName}`
      const usualStatus = new Map((schedule ?? []).map(row => [`${row.member_profile_id}:${row.day_of_week}:${row.slot_name}`, row.status]))
      const weekStatus = new Map((exceptions ?? []).map(row => [`${row.member_profile_id}:${row.week_start}:${row.day_of_week}:${row.slot_name}`, row.status]))
      const statusAt = (profileId: string, slot: DueMealSlot) =>
        weekStatus.get(`${profileId}:${slot.weekStart}:${scheduleKey(slot)}`) ?? usualStatus.get(`${profileId}:${scheduleKey(slot)}`)
      const wasAt = (profileId: string, recipeId: string) => {
        const slots = slotsByRecipeId.get(recipeId) ?? []
        // A cook that names no planned meal: nothing says who ate it, so ask
        if (slots.length === 0) return true
        return slots.some(slot => childWasAtMeal({
          status: statusAt(profileId, slot),
          skipped: (skips ?? []).some(skip => skip.slot_id === slot.id && (skip.member_id === null || skip.member_id === profileId)),
          servings: slot.memberServings?.[profileId],
        }))
      }

      const nameOf = new Map((recipes ?? []).map(recipe => [recipe.id, recipe.name]))
      const savedFor = new Map<string, { reaction: ChildReaction; note: string | null }>()
      for (const row of saved ?? []) {
        if (!row.recipe_id || !reactionSettles(row, due.get(row.recipe_id)!)) continue
        savedFor.set(`${row.member_profile_id}:${row.recipe_id}`, { reaction: row.reaction as ChildReaction, note: row.note })
      }
      const result: DueChildReaction[] = []
      for (const profileId of childIds) {
        for (const recipeId of recipeIds) {
          const recipeName = nameOf.get(recipeId)
          const answer = savedFor.get(`${profileId}:${recipeId}`)
          // "Didn't have it" puts the meal away
          if (!recipeName || answer?.reaction === 'skipped' || !wasAt(profileId, recipeId)) continue
          result.push({ profileId, recipeId, recipeName, eatenOn: due.get(recipeId)!, ...(answer ? { saved: answer } : {}) })
        }
      }
      // Meals still to answer first; then today's meals before yesterday's
      return result.sort((a, b) => Number(!!a.saved) - Number(!!b.saved) || b.eatenOn.localeCompare(a.eatenOn) || a.recipeName.localeCompare(b.recipeName))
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
