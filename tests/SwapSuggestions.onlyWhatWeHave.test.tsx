import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const SLOTS = [{
  id: 'slot-1', plan_id: 'plan-1', day_index: 1, slot_name: 'Lunch', meal_id: 'meal-ham', is_locked: false, fill_source: null,
  leftover_of_day: null, meals: { id: 'meal-ham', name: 'Ham Sandwich', meal_items: [{ item_type: 'recipe', item_id: 'r-ham' }] },
}]
const RECIPES = [
  { id: 'r-ham', name: 'Ham Sandwich', meal_types: ['Lunch'], servings: 1 },
  { id: 'r-soup', name: 'Chicken Soup', meal_types: ['Lunch'], servings: 1 },
  { id: 'r-wrap', name: 'Turkey Wrap', meal_types: ['Lunch'], servings: 1 },
]
const MACROS = new Map(RECIPES.map(r => [r.id, { calories: 450, protein: 20, carbs: 40, fat: 15 }]))
let snapshot: Record<string, unknown> | null = null

vi.mock('../src/hooks/useMealPlan', () => ({
  useMealPlanSlots: () => ({ data: SLOTS }),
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
vi.mock('../src/lib/supabase', () => {
  const rows = (table: string) => (table === 'recipe_ingredients' ? [] : [])
  const query = (table: string) => {
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'in']) q[m] = () => q
    q.then = (resolve: (v: unknown) => void) => resolve({ data: rows(table), error: null })
    return q
  }
  return { supabase: { from: query } }
})

async function renderIt() {
  const { SwapSuggestions } = await import('../src/components/plan/SwapSuggestions')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(React.createElement(QueryClientProvider, { client },
    React.createElement(SwapSuggestions, { planId: 'plan-1', weekStart: '2026-12-14', mealId: 'meal-ham', slotId: 'slot-1' })))
}

describe('Suggest alternatives: Only what we have', () => {
  it('starts ticked on a week planned with Only what we have, and can be unticked', async () => {
    snapshot = { onlyWhatWeHave: { covered: 2 }, houseCoveredIds: ['r-ham', 'r-soup'] }
    await renderIt()
    expect(await screen.findByText('Chicken Soup')).toBeInTheDocument()
    expect(screen.queryByText('Turkey Wrap')).toBeNull()
    fireEvent.click(screen.getByTestId('swap-only-what-we-have'))
    expect(await screen.findByText('Turkey Wrap')).toBeInTheDocument()
  })

  it('is there, unticked, on a week planned another way', async () => {
    snapshot = { inventoryFocus: 1, houseCoveredIds: ['r-ham', 'r-soup'] }
    await renderIt()
    expect(await screen.findByText('Turkey Wrap')).toBeInTheDocument()
    const toggle = screen.getByTestId('swap-only-what-we-have') as HTMLInputElement
    expect(toggle.checked).toBe(false)
    fireEvent.click(toggle)
    expect(await screen.findByText('Chicken Soup')).toBeInTheDocument()
    expect(screen.queryByText('Turkey Wrap')).toBeNull()
  })

  it('is shown but cannot be used on a week planned before coverage was recorded', async () => {
    snapshot = { inventoryFocus: 2 }
    await renderIt()
    expect(await screen.findByText('Turkey Wrap')).toBeInTheDocument()
    expect((screen.getByTestId('swap-only-what-we-have') as HTMLInputElement).disabled).toBe(true)
  })
})
