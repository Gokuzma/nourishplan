import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useInventoryItems } from '../../hooks/useInventory'
import { useIngredientSwaps } from '../../hooks/useIngredientSwaps'
import { applyIngredientSwaps, swapsForCook } from '../../utils/ingredientSwaps'
import { slotRecipeId } from '../../utils/slotStates'
import { thawAmount, thawNotices, THAW_DAYS_AHEAD, type ThawIngredient } from '../../utils/thaw'
import { SectionHead, Rule } from '../editorial'
import type { SlotWithMeal } from '../../hooks/useMealPlan'
import { postSystemNote } from '../../utils/systemNote'
import { useDoneMarks } from '../../hooks/useDoneMarks'
import { useAuth } from '../../hooks/useAuth'
import { useHousehold } from '../../hooks/useHousehold'
import { useQueryClient } from '@tanstack/react-query'

interface ThawNoticesProps {
  slots: SlotWithMeal[]
  planId: string | undefined
  weekStart: string
  /** The day shown on the page, counted from the plan's first day. */
  dayIndex: number
  isToday: boolean
  /** How many times each slot's recipe is cooked, by slot id. */
  scaleBySlotId?: Map<string, number>
}

/**
 * "Take out of the freezer" on the Today page: the frozen meat and fish that
 * the meals of the next two days need, each with how much and the meal it is
 * for. "Done" ends a notice for the whole household; so does moving the item to the fridge in
 * the Inventory.
 */
const DONE_KEY = 'thaw-done'

function readDone(): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter(entry => typeof entry === 'string') : []
  } catch {
    return []
  }
}

export function ThawNotices({ slots, planId, weekStart, dayIndex, isToday, scaleBySlotId }: ThawNoticesProps) {
  const { data: inventory = [] } = useInventoryItems()
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const queryClient = useQueryClient()
  const { data: swaps = [] } = useIngredientSwaps(planId)
  // Notices marked done, as "<week>:<inventory item>:<day of the meal>"
  const [done, setDone] = useState<string[]>(readDone)
  const shared = useDoneMarks('thaw:')

  const recipeIds = useMemo(
    () => [...new Set(
      slots
        .filter(slot => slot.day_index >= dayIndex && slot.day_index <= dayIndex + THAW_DAYS_AHEAD)
        .map(slot => slotRecipeId(slot))
        .filter((id): id is string => !!id),
    )].sort(),
    [slots, dayIndex],
  )
  const { data: ingredients = [] } = useQuery({
    queryKey: ['thaw-ingredients', recipeIds.join(',')],
    queryFn: async (): Promise<ThawIngredient[]> => {
      const { data, error } = await supabase
        .from('recipe_ingredients')
        .select('recipe_id, ingredient_type, ingredient_id, ingredient_name, quantity_grams')
        .in('recipe_id', recipeIds)
      if (error) throw error
      return (data ?? []) as ThawIngredient[]
    },
    enabled: recipeIds.length > 0,
  })

  const notices = useMemo(() => {
    // Each recipe's ingredients with this week's swaps and leave-outs made
    // Something added to the meal for the week (ground beef in the burrito bowls) comes back with no recipe
    // on it, so each is stamped with the recipe it belongs to: frozen, it needs taking out like the rest.
    // An amount typed for a whole cook is restated per making, as the notice multiplies by the cook's scale
    const adjusted = recipeIds.flatMap(recipeId => {
      const slot = slots.find(candidate => slotRecipeId(candidate) === recipeId)
      const scale = (slot ? scaleBySlotId?.get(slot.id) : undefined) ?? 1
      return applyIngredientSwaps(
        ingredients.filter(ingredient => ingredient.recipe_id === recipeId) as (ThawIngredient & { ingredient_type: 'food' | 'recipe'; ingredient_id: string })[],
        swapsForCook(swaps.filter(swap => swap.recipe_id === recipeId), scale),
      ).map(ingredient => ({ ...ingredient, recipe_id: recipeId }))
    })
    return thawNotices(slots, adjusted, inventory, dayIndex, weekStart, scaleBySlotId)
      .filter(notice => !done.includes(`${weekStart}:${notice.item.id}:${notice.dayIndex}`))
      // Ticked off on anyone's device: done for the household
      .filter(notice => !shared.keys.includes(`thaw:${weekStart}:${notice.item.id}:${notice.dayIndex}`))
  }, [slots, ingredients, swaps, inventory, dayIndex, weekStart, recipeIds, scaleBySlotId, done, shared.keys])

  function markDone(key: string, itemName: string, mealName: string) {
    // The others see it was taken out, and by whom: said once, by the first to tick it
    shared.markDone(`thaw:${key}`).then(first => {
      if (!first) return
      postSystemNote(membership?.household_id, session?.user.id, `completed thaw: ${itemName}, for ${mealName}`)
        .then(() => queryClient.invalidateQueries({ queryKey: ['household-notes', membership?.household_id] }))
    })
    const next = [...done, key].slice(-60)
    setDone(next)
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify(next))
    } catch {
      // Not saved (private window): it stays hidden until the page is reloaded
    }
  }

  if (notices.length === 0) return null

  return (
    <div data-testid="thaw-notices">
      <SectionHead label="Take out of the freezer" aux={`${notices.length}`} />
      <Rule />
      <div className="py-2">
        {notices.map(notice => {
          const amount = thawAmount(notice.grams)
          return (
            <div key={notice.item.id} style={{ padding: '6px 0' }}>
              <div style={{ fontSize: 14 }}>
                Take out <strong>{amount ? `${amount} of ` : ''}{notice.item.food_name}</strong>{isToday ? ' today' : ''} for {notice.meal} ({notice.when})
                {notice.moreMeals > 0 && ` and ${notice.moreMeals} more meal${notice.moreMeals === 1 ? '' : 's'}`}
                {amount && notice.moreMeals === 0 && Math.abs(notice.scale - 1) >= 0.05 && (
                  <span className="block" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                    The plan makes this recipe ×{Math.round(notice.scale * 10) / 10}: enough for everyone eating it and the leftovers planned from it.
                  </span>
                )}
              </div>
              <button
                type="button"
                className="btn btn-sm mt-1"
                onClick={() => markDone(`${weekStart}:${notice.item.id}:${notice.dayIndex}`, notice.item.food_name, notice.meal)}
                aria-label={`${notice.item.food_name} is taken out`}
              >
                Done
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
