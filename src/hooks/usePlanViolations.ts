import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { WontEatEntry } from '../types/database'
import type { SlotWithMeal } from './useMealPlan'
import { useNutritionTargets } from './useNutritionTargets'
import { slotRecipeId } from '../utils/slotStates'
import { isCurrentlyPregnant, pregnancyUnsafeMatch } from '../../supabase/functions/_shared/pregnancySafety'

export interface SlotViolation {
  slotId: string
  dayIndex: number
  mealType: string
  recipeName: string
  memberName: string
  memberId: string
  foodName: string
  strength: 'dislikes' | 'refuses' | 'allergy'
  /** Set when this is a pregnancy food rule the person keeps, not a won't-eat entry. */
  pregnancyRule?: string
}

interface MemberInfo {
  id: string
  name: string
}

export function usePlanViolations(
  householdId: string | undefined,
  slots: SlotWithMeal[],
  members: MemberInfo[],
) {
  const { data: wontEatEntries = [] } = useQuery({
    queryKey: ['wont-eat', householdId],
    queryFn: async (): Promise<WontEatEntry[]> => {
      const { data, error } = await supabase
        .from('wont_eat_entries')
        .select('*')
        .eq('household_id', householdId!)
      if (error) throw error
      return (data ?? []) as unknown as WontEatEntry[]
    },
    enabled: !!householdId,
  })

  // Planned meals with a food a pregnant person's own rules avoid. The planner
  // keeps these out by itself; a meal put on the plan by hand is only warned about.
  const { data: targets = [] } = useNutritionTargets(householdId)
  const pregnant = useMemo(
    () => targets.filter(row => isCurrentlyPregnant(row, new Date())),
    [targets],
  )
  const recipeIds = useMemo(
    () => (pregnant.length === 0 ? [] : [...new Set(slots.map(slot => slotRecipeId(slot)).filter((id): id is string => !!id))].sort()),
    [slots, pregnant.length],
  )
  const { data: plannedIngredients = [] } = useQuery({
    queryKey: ['planned-ingredients', recipeIds.join(',')],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('recipe_ingredients')
        .select('recipe_id, ingredient_id, ingredient_name')
        .in('recipe_id', recipeIds)
      if (error) throw error
      return data ?? []
    },
    enabled: recipeIds.length > 0,
  })
  const pregnancyViolations = useMemo<SlotViolation[]>(() => {
    const result: SlotViolation[] = []
    for (const slot of slots) {
      if (!slot.meals) continue
      const recipeId = slotRecipeId(slot)
      const names = plannedIngredients.filter(row => row.recipe_id === recipeId).map(row => row.ingredient_name ?? '')
      for (const row of pregnant) {
        const memberId = row.user_id ?? row.member_profile_id ?? ''
        const match = pregnancyUnsafeMatch(slot.meals.name, names, row.pregnancy_allowed ?? [])
        if (!match) continue
        result.push({
          slotId: slot.id,
          dayIndex: slot.day_index,
          mealType: slot.slot_name,
          recipeName: slot.meals.name,
          memberName: members.find(member => member.id === memberId)?.name ?? 'Someone',
          memberId,
          foodName: match.term,
          strength: 'refuses',
          pregnancyRule: match.label,
        })
      }
    }
    return result
  }, [slots, plannedIngredients, pregnant, members])

  const wontEatViolations = useMemo<SlotViolation[]>(() => {
    if (!wontEatEntries.length || !slots.length || !members.length) return []

    const result: SlotViolation[] = []

    for (const slot of slots) {
      if (!slot.meals || !slot.meals.meal_items.length) continue

      for (const rawItem of slot.meals.meal_items) {
        const item = rawItem as typeof rawItem & { item_name?: string }
        const itemName = (item.item_name ?? '').toLowerCase()
        if (!itemName) continue

        for (const member of members) {
          const memberEntries = wontEatEntries.filter(
            e => e.member_user_id === member.id || e.member_profile_id === member.id
          )
          for (const entry of memberEntries) {
            if (itemName.includes(entry.food_name.toLowerCase())) {
              result.push({
                slotId: slot.id,
                dayIndex: slot.day_index,
                mealType: slot.slot_name,
                recipeName: slot.meals.name,
                memberName: member.name,
                memberId: member.id,
                foodName: entry.food_name,
                strength: entry.strength,
              })
            }
          }
        }
      }
    }

    return result
  }, [wontEatEntries, slots, members])

  const violations = useMemo(() => [...wontEatViolations, ...pregnancyViolations], [wontEatViolations, pregnancyViolations])

  const hasAllergyViolation = violations.some(v => v.strength === 'allergy')

  return { violations, hasAllergyViolation }
}
