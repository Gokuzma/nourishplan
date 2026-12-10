import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useHousehold } from './useHousehold'
import { useAuth } from './useAuth'
import { queryKeys } from '../lib/queryKeys'

/** A swap the household always makes: Greek yogurt wherever a recipe says sour cream. */
export interface SwapRule {
  id: string
  from_name: string
  to_name: string
}

/** The household's always-swaps. */
export function useSwapRules() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.inventory.swapRules(householdId),
    queryFn: async (): Promise<SwapRule[]> => {
      const { data, error } = await supabase
        .from('swap_rules')
        .select('id, from_name, to_name')
        .eq('household_id', householdId!)
        .order('from_name')
      if (error) throw error
      return data ?? []
    },
    enabled: !!householdId,
  })
}

// The plans a rule is put on or taken off: this week's and the ones after it.
// Weeks already over keep their swaps as they were cooked.
async function currentPlanIds(householdId: string): Promise<string[]> {
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10)
  const { data, error } = await supabase
    .from('meal_plans')
    .select('id')
    .eq('household_id', householdId)
    .gt('week_start', weekAgo)
  if (error) throw error
  return (data ?? []).map(plan => plan.id)
}

// The week's meals, recipes, swaps and the grocery list all follow a rule
function useRefresh() {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()
  return () => {
    queryClient.invalidateQueries({ queryKey: ['inventory', membership?.household_id] })
    queryClient.invalidateQueries({ queryKey: ['ingredient-swaps'] })
    queryClient.invalidateQueries({ queryKey: ['meal-plan-slots'] })
    queryClient.invalidateQueries({ queryKey: ['grocery'] })
  }
}

/** Adds an always-swap (or changes what an existing one uses) and puts it on this week's recipes. */
export function useAddSwapRule() {
  const { data: membership } = useHousehold()
  const { session } = useAuth()
  const refresh = useRefresh()

  return useMutation({
    mutationFn: async ({ fromName, toName }: { fromName: string; toName: string }) => {
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')
      const from = fromName.trim().slice(0, 100)
      const to = toName.trim().slice(0, 100)
      if (!from || !to) throw new Error('Name both foods')
      if (from.toLowerCase() === to.toLowerCase()) throw new Error('Those are the same food')
      const { data: existing, error: findError } = await supabase
        .from('swap_rules')
        .select('id')
        .eq('household_id', householdId)
        .ilike('from_name', from.replace(/[%_\\]/g, match => `\\${match}`))
      if (findError) throw findError
      if (existing && existing.length > 0) {
        const { error } = await supabase.from('swap_rules').update({ to_name: to }).eq('id', existing[0].id)
        if (error) throw error
        // The swaps it made this week change to the new food too
        const { error: swapError } = await supabase.from('plan_ingredient_swaps').update({ with_name: to }).eq('rule_id', existing[0].id).in('plan_id', await currentPlanIds(householdId))
        if (swapError) throw swapError
      } else {
        const { error } = await supabase.from('swap_rules').insert({ household_id: householdId, from_name: from, to_name: to, created_by: session?.user.id ?? null })
        if (error) throw error
      }
      for (const planId of await currentPlanIds(householdId)) {
        const { error } = await supabase.rpc('apply_swap_rules', { p_plan_id: planId })
        if (error) throw error
      }
    },
    onSuccess: refresh,
  })
}

/** Stops an always-swap: its swaps come off this week's recipes; weeks already over keep theirs. */
export function useRemoveSwapRule() {
  const { data: membership } = useHousehold()
  const refresh = useRefresh()

  return useMutation({
    mutationFn: async (id: string) => {
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')
      const { error: swapError } = await supabase.from('plan_ingredient_swaps').delete().eq('rule_id', id).in('plan_id', await currentPlanIds(householdId))
      if (swapError) throw swapError
      const { error } = await supabase.from('swap_rules').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

/** A recipe made as written for one week despite an always-swap. */
export interface SwapRuleSkip {
  id: string
  recipe_id: string
  rule_id: string
}

/** The recipes of one week made as written despite an always-swap. */
export function useSwapRuleSkips(planId: string | undefined) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id

  return useQuery({
    queryKey: queryKeys.inventory.swapRuleSkips(householdId, planId),
    queryFn: async (): Promise<SwapRuleSkip[]> => {
      const { data, error } = await supabase
        .from('swap_rule_skips')
        .select('id, recipe_id, rule_id')
        .eq('plan_id', planId!)
      if (error) throw error
      return data ?? []
    },
    enabled: !!householdId && !!planId,
  })
}

/** Makes a recipe as written this week, despite an always-swap; other weeks follow the rule. */
export function useSkipSwapRule() {
  const { data: membership } = useHousehold()
  const refresh = useRefresh()

  return useMutation({
    mutationFn: async ({ planId, recipeId, ruleId, swapId }: { planId: string; recipeId: string; ruleId: string; swapId: string }) => {
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')
      const { error } = await supabase.from('swap_rule_skips').upsert({ household_id: householdId, plan_id: planId, recipe_id: recipeId, rule_id: ruleId }, { onConflict: 'plan_id,recipe_id,rule_id', ignoreDuplicates: true })
      if (error) throw error
      const { error: swapError } = await supabase.from('plan_ingredient_swaps').delete().eq('id', swapId)
      if (swapError) throw swapError
    },
    onSuccess: refresh,
  })
}

/** Puts an always-swap back on a recipe made as written this week. */
export function useUnskipSwapRule() {
  const refresh = useRefresh()

  return useMutation({
    mutationFn: async ({ planId, skipId }: { planId: string; skipId: string }) => {
      const { error } = await supabase.from('swap_rule_skips').delete().eq('id', skipId)
      if (error) throw error
      const { error: applyError } = await supabase.rpc('apply_swap_rules', { p_plan_id: planId })
      if (applyError) throw applyError
    },
    onSuccess: refresh,
  })
}
