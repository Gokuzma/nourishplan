import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useInventoryItems, useUpdateInventoryItem } from '../../hooks/useInventory'
import { useIngredientSwaps } from '../../hooks/useIngredientSwaps'
import { applyIngredientSwaps } from '../../utils/ingredientSwaps'
import { slotRecipeId } from '../../utils/slotStates'
import { thawNotices, THAW_DAYS_AHEAD, type ThawIngredient } from '../../utils/thaw'
import { SectionHead, Rule } from '../editorial'
import type { SlotWithMeal } from '../../hooks/useMealPlan'

interface ThawNoticesProps {
  slots: SlotWithMeal[]
  planId: string | undefined
  weekStart: string
  /** The day shown on the page, counted from the plan's first day. */
  dayIndex: number
  isToday: boolean
}

/**
 * "Take out of the freezer" on the Today page: the frozen meat and fish that
 * the meals of the next two days need, each with the meal it is for. Moving
 * the item to the fridge (the button, or in the Inventory) ends its notice.
 */
export function ThawNotices({ slots, planId, weekStart, dayIndex, isToday }: ThawNoticesProps) {
  const { data: inventory = [] } = useInventoryItems()
  const { data: swaps = [] } = useIngredientSwaps(planId)
  const updateItem = useUpdateInventoryItem()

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
        .select('recipe_id, ingredient_type, ingredient_id, ingredient_name')
        .in('recipe_id', recipeIds)
      if (error) throw error
      return (data ?? []) as ThawIngredient[]
    },
    enabled: recipeIds.length > 0,
  })

  const notices = useMemo(() => {
    // Each recipe's ingredients with this week's swaps and leave-outs made
    const adjusted = recipeIds.flatMap(recipeId => applyIngredientSwaps(
      ingredients.filter(ingredient => ingredient.recipe_id === recipeId) as (ThawIngredient & { ingredient_type: 'food' | 'recipe'; ingredient_id: string })[],
      swaps.filter(swap => swap.recipe_id === recipeId),
    ))
    return thawNotices(slots, adjusted, inventory, dayIndex, weekStart)
  }, [slots, ingredients, swaps, inventory, dayIndex, weekStart, recipeIds])

  if (notices.length === 0) return null

  return (
    <div data-testid="thaw-notices">
      <SectionHead label="Take out of the freezer" aux={`${notices.length}`} />
      <Rule />
      <div className="py-2">
        {notices.map(notice => (
          <div key={notice.item.id} style={{ padding: '6px 0' }}>
            <div style={{ fontSize: 14 }}>
              Take out <strong>{notice.item.food_name}</strong>{isToday ? ' today' : ''} for {notice.meal} ({notice.when})
            </div>
            <button
              type="button"
              className="btn btn-sm mt-1"
              disabled={updateItem.isPending}
              onClick={() => updateItem.mutate({ id: notice.item.id, updates: { storage_location: 'fridge' } })}
              aria-label={`${notice.item.food_name} is in the fridge now`}
            >
              It's in the fridge now
            </button>
          </div>
        ))}
        {updateItem.isError && <p role="alert" className="text-xs text-red-600">Could not move it. Try again, or change it in the Inventory.</p>}
      </div>
    </div>
  )
}
