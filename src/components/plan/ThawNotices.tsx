import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useInventoryItems } from '../../hooks/useInventory'
import { useIngredientSwaps } from '../../hooks/useIngredientSwaps'
import { applyIngredientSwaps, swapsForCook } from '../../utils/ingredientSwaps'
import { slotRecipeId } from '../../utils/slotStates'
import { packGrams, packsFor, thawAmount, thawNotices, thawSplit, THAW_DAYS_AHEAD, type ThawIngredient } from '../../utils/thaw'
import { SectionHead, Rule } from '../editorial'
import type { SlotWithMeal } from '../../hooks/useMealPlan'
import { postSystemNote } from '../../utils/systemNote'
import { useDoneMarks } from '../../hooks/useDoneMarks'
import { useAuth } from '../../hooks/useAuth'
import { useHousehold } from '../../hooks/useHousehold'
import { useQueryClient } from '@tanstack/react-query'
import { sidePeople, usePortionShares, useSlotSides } from '../../hooks/useSlotSides'
import { useRecipes } from '../../hooks/useRecipes'
import { guestIds } from '../../utils/guests'
import { useWeekSides } from './weekSides'

interface ThawNoticesProps {
  slots: SlotWithMeal[]
  planId: string | undefined
  /** Next week's plan, whose meals follow this week's as days 7 to 13: its own changes and courses apply to them. */
  nextPlanId?: string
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
 * for. "Done" asks whether to move what was taken out to the fridge in the
 * Inventory (the amount the meals need, or all of it), then ends the notice
 * for the whole household; moving the item to the fridge in the Inventory
 * ends it too.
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

export function ThawNotices({ slots: planSlots, planId, nextPlanId, weekStart, dayIndex, isToday, scaleBySlotId: planScales }: ThawNoticesProps) {
  const { data: weekSides = [] } = useSlotSides(planId)
  const { data: nextWeekSides = [] } = useSlotSides(nextPlanId)
  // Next week's courses sit on its days, which follow this week's as days 7 to 13
  const slotSides = useMemo(
    () => [...weekSides, ...nextWeekSides.map(side => ({ ...side, day_index: side.day_index + 7, make_on_day: side.make_on_day != null ? side.make_on_day + 7 : side.make_on_day }))],
    [weekSides, nextWeekSides],
  )
  const { data: cookbook } = useRecipes()
  const shares = usePortionShares()
  const guestsBySlotId = useWeekSides()?.guestsBySlotId
  // A course cooked from its own recipe with a meal is one more meal to thaw for: its meat
  // and fish come out of the freezer too, for a serving for each person having it
  const { slots, scaleBySlotId } = useMemo(() => {
    const scales = new Map(planScales ?? [])
    const everyone = [...shares.keys()]
    const courses = slotSides.flatMap(side => {
      const slot = planSlots.find(candidate => candidate.day_index === side.day_index && candidate.slot_name === side.slot_name)
      const makes = cookbook?.find(recipe => recipe.id === side.recipe_id)?.servings
      if (!slot?.meals || !side.recipe_id || !makes || makes <= 0) return []
      const people = everyone.length > 0 ? sidePeople(side, [...everyone, ...guestIds(guestsBySlotId?.get(slot.id))], shares) : 1
      const id = `${slot.id}:course:${side.id}`
      scales.set(id, people / makes)
      return [{
        ...slot,
        id,
        make_day_before: side.make_day_before ?? false,
        make_on_day: side.make_on_day ?? null,
        meals: { ...slot.meals, name: `${side.description}, with ${slot.meals.name}`, meal_items: [{ ...slot.meals.meal_items[0], item_type: 'recipe', item_id: side.recipe_id }] },
      } as SlotWithMeal]
    })
    return { slots: [...planSlots, ...courses], scaleBySlotId: scales }
  }, [planSlots, planScales, slotSides, cookbook, shares, guestsBySlotId])
  const { data: inventory = [] } = useInventoryItems()
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const queryClient = useQueryClient()
  const { data: weekSwaps = [] } = useIngredientSwaps(planId)
  const { data: nextWeekSwaps = [] } = useIngredientSwaps(nextPlanId)
  const swaps = useMemo(() => [...weekSwaps, ...nextWeekSwaps], [weekSwaps, nextWeekSwaps])
  // Notices marked done, as "<week>:<inventory item>:<day of the meal>"
  const [done, setDone] = useState<string[]>(readDone)
  const shared = useDoneMarks('thaw:')
  // The notice whose Done was tapped: asking whether to move it to the fridge
  const [asking, setAsking] = useState<string | null>(null)
  const [moving, setMoving] = useState(false)
  const [moveError, setMoveError] = useState<string | null>(null)

  // Each recipe cooked in the window, once for each plan it is in: a plan's changes are its own
  const cooks = useMemo(() => {
    const seen = new Map<string, { planId: string; recipeId: string }>()
    for (const slot of slots) {
      if (slot.day_index < dayIndex || slot.day_index > dayIndex + THAW_DAYS_AHEAD) continue
      const recipeId = slotRecipeId(slot)
      if (recipeId) seen.set(`${slot.plan_id}:${recipeId}`, { planId: slot.plan_id, recipeId })
    }
    return [...seen.values()]
  }, [slots, dayIndex])
  const recipeIds = useMemo(() => [...new Set(cooks.map(cook => cook.recipeId))].sort(), [cooks])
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
    // Each plan's swaps go on its own meals: next week's bacon added to the eggs is not this week's
    const adjusted = cooks.flatMap(({ planId: cookPlanId, recipeId }) => {
      const slot = slots.find(candidate => candidate.plan_id === cookPlanId && slotRecipeId(candidate) === recipeId)
      const scale = (slot ? scaleBySlotId?.get(slot.id) : undefined) ?? 1
      return applyIngredientSwaps(
        ingredients.filter(ingredient => ingredient.recipe_id === recipeId) as (ThawIngredient & { ingredient_type: 'food' | 'recipe'; ingredient_id: string })[],
        swapsForCook(swaps.filter(swap => swap.plan_id === cookPlanId && swap.recipe_id === recipeId), scale),
      ).map(ingredient => ({ ...ingredient, recipe_id: recipeId, plan_id: cookPlanId }))
    })
    return thawNotices(slots, adjusted, inventory, dayIndex, weekStart, scaleBySlotId)
      .filter(notice => !done.includes(`${weekStart}:${notice.item.id}:${notice.dayIndex}`))
      // Ticked off on anyone's device: done for the household
      .filter(notice => !shared.keys.includes(`thaw:${weekStart}:${notice.item.id}:${notice.dayIndex}`))
  }, [slots, ingredients, swaps, inventory, dayIndex, weekStart, cooks, scaleBySlotId, done, shared.keys])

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

  // Moves `move` of the item to the fridge (all of it when null): a part is a
  // new fridge row with the same food, and the freezer row keeps the rest.
  async function moveToFridge(itemId: string, split: { move: number; keep: number } | null): Promise<boolean> {
    const item = inventory.find(candidate => candidate.id === itemId)
    if (!item) return false
    if (split === null) {
      const { error } = await supabase.from('inventory_items').update({ storage_location: 'fridge' }).eq('id', itemId)
      if (error) return false
    } else {
      const { id: _id, created_at: _created, updated_at: _updated, ...copy } = item
      const total = Number(item.quantity_remaining)
      const { error: insertError } = await supabase.from('inventory_items').insert({
        ...copy,
        added_by: session?.user.id ?? item.added_by,
        quantity_remaining: split.move,
        storage_location: 'fridge',
        serving_micronutrients: item.serving_micronutrients ?? {},
        purchase_price: item.purchase_price != null && total > 0
          ? Math.round((item.purchase_price * split.move / total) * 100) / 100
          : null,
      })
      if (insertError) return false
      const { error: updateError } = await supabase.from('inventory_items').update({
        quantity_remaining: split.keep,
        purchase_price: item.purchase_price != null && total > 0
          ? Math.round((item.purchase_price * split.keep / total) * 100) / 100
          : null,
      }).eq('id', itemId)
      if (updateError) return false
    }
    await queryClient.invalidateQueries({ queryKey: ['inventory', membership?.household_id] })
    return true
  }

  async function answer(key: string, itemId: string, itemName: string, mealName: string, split: { move: number; keep: number } | null | 'stay') {
    setMoveError(null)
    if (split !== 'stay') {
      setMoving(true)
      const moved = await moveToFridge(itemId, split)
      setMoving(false)
      if (!moved) {
        setMoveError('Could not move it. Try again, or move it in Inventory.')
        return
      }
    }
    setAsking(null)
    markDone(key, itemName, mealName)
  }

  if (notices.length === 0) return null

  return (
    <div data-testid="thaw-notices">
      <SectionHead label="Take out of the freezer" aux={`${notices.length}`} />
      <Rule />
      <div className="py-2">
        {notices.map(notice => {
          const stockItem = inventory.find(candidate => candidate.id === notice.item.id)
          // Kept in packs of a known size: whole packs come out, not grams
          const perPack = stockItem ? packGrams(stockItem) : null
          const packs = perPack !== null && notice.grams > 0 ? Math.min(packsFor(notice.grams, perPack), Number(stockItem!.quantity_remaining)) : null
          const amount = packs !== null ? `${packs} pack${packs === 1 ? '' : 's'}` : thawAmount(notice.grams)
          const key = `${weekStart}:${notice.item.id}:${notice.dayIndex}`
          const stock = stockItem
          // A frozen pack the meal is (no weight asked for): one of them comes out
          const pack = notice.grams === 0 && stock?.unit === 'units' && Number(stock.quantity_remaining) > 1
          const split = !stock ? null : pack ? { move: 1, keep: Number(stock.quantity_remaining) - 1 } : thawSplit(stock, notice.grams)
          return (
            <div key={notice.item.id} style={{ padding: '6px 0' }}>
              <div style={{ fontSize: 14 }}>
                Take out <strong>{amount ? `${amount} of ` : ''}{notice.item.food_name}</strong>{packs !== null && perPack !== null ? ` (${thawAmount(packs * perPack)})` : ''}{isToday ? ' today' : ''} for {notice.meal === notice.item.food_name ? notice.when : `${notice.meal} (${notice.when})`}
                {notice.moreMeals > 0 && ` and ${notice.moreMeals} more meal${notice.moreMeals === 1 ? '' : 's'}`}
                {packs !== null && (
                  <span className="block" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                    The meals need about {thawAmount(notice.grams)}.
                  </span>
                )}
                {amount && packs === null && notice.moreMeals === 0 && Math.abs(notice.scale - 1) >= 0.05 && (
                  <span className="block" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                    The plan makes this recipe ×{Math.round(notice.scale * 10) / 10}: enough for everyone eating it and the leftovers planned from it.
                  </span>
                )}
              </div>
              {asking === key ? (
                <div data-testid="thaw-move-ask" className="mt-1">
                  <div style={{ fontSize: 13 }}>Move it to the fridge in Inventory?</div>
                  <div className="flex flex-wrap gap-2 mt-1">
                    {split && (amount || pack) && (
                      <button type="button" className="btn btn-sm" disabled={moving}
                        onClick={() => answer(key, notice.item.id, notice.item.food_name, notice.meal, split)}>
                        Move {amount || '1'}
                      </button>
                    )}
                    <button type="button" className="btn btn-sm" disabled={moving}
                      onClick={() => answer(key, notice.item.id, notice.item.food_name, notice.meal, null)}>
                      {split ? (stock?.unit === 'units' && packs !== null ? `Move all ${Number(stock.quantity_remaining)}` : 'Move all of it') : 'Move to the fridge'}
                    </button>
                    <button type="button" className="btn btn-sm" disabled={moving}
                      onClick={() => answer(key, notice.item.id, notice.item.food_name, notice.meal, 'stay')}>
                      Leave it
                    </button>
                  </div>
                  {moveError && <div role="alert" style={{ fontSize: 12, color: 'var(--tomato)' }}>{moveError}</div>}
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm mt-1"
                  onClick={() => { setMoveError(null); setAsking(key) }}
                  aria-label={`${notice.item.food_name} is taken out`}
                >
                  Done
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
