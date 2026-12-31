import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const SLOTS = [{
  id: 'slot-1', plan_id: 'plan-1', day_index: 1, slot_name: 'Snacks', meal_id: 'meal-peaches', is_locked: false, fill_source: 'ready_meal',
  leftover_of_day: null, meals: { id: 'meal-peaches', name: 'Sliced Peaches', meal_items: [{ item_type: 'food', item_id: 'ready:peaches', calories_per_100g: 100, protein_per_100g: 1, fat_per_100g: 0, carbs_per_100g: 25 }] },
}]
const RECIPES = [
  { id: 'r-balls', name: 'Protein Balls', meal_types: ['Snacks'], servings: 10 },
  { id: 'r-stew', name: 'Beef Stew', meal_types: ['Dinner'], servings: 4 },
]
const MACROS = new Map([['r-balls', { calories: 110, protein: 4, carbs: 12, fat: 5 }], ['r-stew', { calories: 500, protein: 30, carbs: 40, fat: 20 }]])
const snapshot: Record<string, unknown> | null = null

vi.mock('../src/hooks/useMealPlan', () => ({
  useMealPlanSlots: () => ({ data: SLOTS }),
  useSwapSlots: () => ({ mutate: () => {}, mutateAsync: () => Promise.resolve(), isPending: false }),
  useMoveSlot: () => ({ mutate: () => {}, mutateAsync: () => Promise.resolve(), isPending: false }),
  useAssignSlot: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))
vi.mock('../src/hooks/useMeals', () => ({ useGetOrCreateMealForRecipe: () => ({ mutateAsync: vi.fn(), isPending: false }) }))
vi.mock('../src/hooks/useRecipes', () => ({ useRecipes: () => ({ data: RECIPES }), useRecipeMacros: () => ({ data: MACROS }) }))
vi.mock('../src/hooks/useHousehold', () => ({ useHousehold: () => ({ data: { household_id: 'hh-1' } }) }))
vi.mock('../src/hooks/useNutritionTargets', () => ({ useNutritionTargets: () => ({ data: [] }) }))
vi.mock('../src/hooks/useFoodPrices', () => ({
  useFoodPrices: () => ({ data: [] }),
  useReferencePrices: () => ({ data: [] }),
  getPriceForIngredient: () => null,
}))
vi.mock('../src/hooks/usePlanGeneration', () => ({
  useLatestGeneration: () => ({ data: snapshot ? { constraint_snapshot: snapshot } : null }),
}))
const INGREDIENTS = [{ recipe_id: 'r-balls', ingredient_id: null, ingredient_name: 'Oats', quantity_grams: 100 }]
const assignHouse = vi.fn()
vi.mock('../src/hooks/useAssignInventoryItem', () => ({ useAssignInventoryItem: () => ({ mutateAsync: assignHouse, isPending: false }) }))
vi.mock('../src/hooks/useInventory', () => {
  const row = (id: string, food_name: string, calories: number, over: object = {}) => ({
    id, food_id: null, food_name, quantity_remaining: 3, unit: 'units', unit_size: null, removed_at: null, is_leftover: false,
    is_ready_meal: false, eat_as_is: true, ready_meal_slots: null, expires_at: null, serving_grams: 100, servings_per_unit: 1,
    serving_calories: calories, serving_protein_g: 2, storage_location: 'pantry', ...over,
  })
  return { useInventoryItems: () => ({ data: [
    row('peaches', 'Sliced Peaches', 100),
    row('yogurt', 'Yogurt Tubes', 90),
    row('bars', 'Granola Bars', 190),
    row('pizza', 'Frozen Pizza', 120, { eat_as_is: false, is_ready_meal: true, ready_meal_slots: ['Snacks', 'Lunch'] }),
    row('balls', 'Protein Balls', 0, { eat_as_is: false, is_leftover: true, serving_calories: null, leftover_from_recipe_id: 'r-balls' }),
    row('stew', 'Beef Stew', 0, { eat_as_is: false, is_leftover: true, serving_calories: null, leftover_from_recipe_id: 'r-stew' }),
  ] }) }
})
vi.mock('../src/hooks/useAlwaysOnHand', () => ({ useAlwaysOnHand: () => ({ data: [] }) }))
vi.mock('../src/lib/supabase', () => {
  const rows = (table: string) => (table === 'recipe_ingredients' ? INGREDIENTS : [])
  const query = (table: string) => {
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'in', 'range']) q[m] = () => q
    q.then = (resolve: (v: unknown) => void) => resolve({ data: rows(table), error: null })
    return q
  }
  return { supabase: { from: query } }
})

async function renderIt(props: Record<string, unknown>) {
  const { SwapSuggestions } = await import('../src/components/plan/SwapSuggestions')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(React.createElement(QueryClientProvider, { client },
    React.createElement(SwapSuggestions, { planId: 'plan-1', weekStart: '2026-12-14', ...props })))
}

describe('Suggest alternatives for a snack', () => {
  it('suggests snacks from the house closest to the current one, and recipes', async () => {
    await renderIt({ mealId: 'meal-peaches', slotId: 'slot-1' })
    const house = await screen.findByTestId('swap-house-foods')
    expect(house).toHaveTextContent('Yogurt Tubes')
    expect(house).toHaveTextContent('Granola Bars')
    expect(house).not.toHaveTextContent('Sliced Peaches')
    expect(house).not.toHaveTextContent('Frozen Pizza')
    expect(house).toHaveTextContent('Protein Balls110 kcal')
    expect(house).not.toHaveTextContent('Beef Stew')
    expect(house).not.toHaveTextContent('Frozen Pizza')
    expect(house.textContent!.indexOf('Yogurt Tubes')).toBeLessThan(house.textContent!.indexOf('Protein Balls'))
    expect((await screen.findAllByText('Protein Balls')).length).toBe(2)
    fireEvent.click(screen.getByText('Yogurt Tubes'))
    expect(assignHouse).toHaveBeenCalledWith(expect.objectContaining({ dayIndex: 1, slotName: 'Snacks', inventoryItemId: 'yogurt' }))
  })

  it('suggests for an empty snack', async () => {
    await renderIt({ emptySlot: { dayIndex: 4, slotName: 'Snacks' } })
    expect(await screen.findByText(/^For /)).toBeInTheDocument()
    expect(await screen.findByTestId('swap-house-foods')).toHaveTextContent('Sliced Peaches')
  })
})
