import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import { guestServing } from '../utils/guests'
import { useNutritionTargets } from './useNutritionTargets'

export interface SlotSide {
  id: string
  plan_id: string
  day_index: number
  slot_name: string
  description: string
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  /** The recipe this is, when it was picked from the recipes; null when it was typed. */
  recipe_id: string | null
  /** Made the day before the meal it goes with. */
  make_day_before?: boolean
  /** The plan's day it is made on, chosen earlier in the week; null: make_day_before says. */
  make_on_day?: number | null
  /** The people eating the meal who do not have this (member user or profile ids). */
  not_for?: string[]
  /** The inventory item it is, when picked from the house's food: Close the day takes it out. */
  inventory_item_id?: string | null
  /** Servings each person has of that item. */
  servings_each?: number | null
  /** One of the recipe's usual sides, put on the meal with it: it leaves with the meal. */
  from_usual?: boolean
  /** Each person has their share of it (a parent 1, a child 1/2), not all the same. */
  by_share?: boolean
}

/**
 * How many full servings of a side its eaters have between them: a side that
 * goes by share counts each person's share of a full portion (two parents and
 * a child at 1/2 make 2.5), any other counts the people. Guests among the ids
 * (guestIds) are counted the same way.
 */
export function sidePeople(side: Pick<SlotSide, 'by_share' | 'not_for'>, eaterIds: string[], shares: Map<string, number>): number {
  const having = eaterIds.filter(id => !(side.not_for ?? []).includes(id))
  return side.by_share ? having.reduce((sum, id) => sum + (shares.get(id) ?? guestServing(id) ?? 1), 0) : having.length
}

/** Each person's share of a full portion (a parent 1, a child 1/2) by member id, for those with one set. */
export function usePortionShares(): Map<string, number> {
  const { data: membership } = useHousehold()
  const { data: targets } = useNutritionTargets(membership?.household_id)
  return useMemo(() => new Map((targets ?? []).flatMap(target => {
    const id = target.user_id ?? target.member_profile_id
    const share = Number(target.portion_fraction)
    return id && share > 0 ? [[id, share] as [string, number]] : []
  })), [targets])
}

/**
 * What was added to planned meals this week (a salad with a frozen ready
 * meal, a dessert). One serving counts for everyone eating that meal. One
 * picked from the recipes is bought for; a typed one is not.
 */
export function useSlotSides(planId: string | undefined) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.slotSides.list(householdId, planId),
    queryFn: async (): Promise<SlotSide[]> => {
      const { data, error } = await supabase
        .from('slot_sides')
        .select('id, plan_id, day_index, slot_name, description, calories, protein_g, carbs_g, fat_g, recipe_id, make_day_before, make_on_day, not_for, inventory_item_id, servings_each, from_usual, by_share')
        .eq('plan_id', planId!)
        .order('created_at', { ascending: true })
      if (error) throw error
      return (data ?? []) as SlotSide[]
    },
    enabled: !!householdId && !!planId,
  })
}

export function useAddSlotSide() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (params: {
      planId: string
      dayIndex: number
      slotName: string
      description: string
      calories: number
      protein_g: number
      carbs_g: number
      fat_g: number
      recipeId?: string
      /** Picked from the house's food: the item, and servings each person has. */
      inventoryItemId?: string
      servingsEach?: number
      /** Each person has their share of a portion (a child 1/2), as for a course cooked from a recipe. */
      byShare?: boolean
      /** The people left off it from the start (a child, for a drink with alcohol). */
      notFor?: string[]
    }) => {
      const { error } = await supabase.from('slot_sides').insert({
        household_id: householdId!,
        plan_id: params.planId,
        day_index: params.dayIndex,
        slot_name: params.slotName,
        description: params.description,
        calories: params.calories,
        protein_g: params.protein_g,
        carbs_g: params.carbs_g,
        fat_g: params.fat_g,
        recipe_id: params.recipeId ?? null,
        inventory_item_id: params.inventoryItemId ?? null,
        servings_each: params.inventoryItemId ? params.servingsEach ?? null : null,
        by_share: params.byShare ?? false,
        not_for: params.notFor ?? [],
        created_by: session!.user.id,
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['slot-sides', householdId] })
    },
  })
}

export function useRemoveSlotSide() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('slot_sides').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['slot-sides', householdId] })
    },
  })
}
