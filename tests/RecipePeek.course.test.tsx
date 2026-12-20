import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const { updates } = vi.hoisted(() => ({ updates: [] as { table: string; values: unknown; id: string }[] }))
const mutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }

vi.mock('../src/hooks/useRecipes', () => ({
  useRecipe: () => ({ data: { id: 'r1', name: 'Rugelach', servings: 18, meal_types: ['Dessert'] }, isPending: false }),
  useRecipeIngredients: () => ({ data: [], isPending: false }),
  useRecipes: () => ({ data: [] }),
}))
vi.mock('../src/hooks/useInventory', () => ({ useInventoryItems: () => ({ data: [] }) }))
vi.mock('../src/hooks/useCustomFoods', () => ({ useCustomFoods: () => ({ data: [] }) }))
vi.mock('../src/hooks/useIngredientSwaps', () => ({
  useIngredientSwaps: () => ({ data: [] }),
  useSetIngredientSwap: () => mutation,
  useRemoveIngredientSwap: () => mutation,
  useAddPlanIngredient: () => mutation,
  useUpdatePlanIngredientAmount: () => mutation,
}))
vi.mock('../src/hooks/useSwapRules', () => ({
  useSwapRules: () => ({ data: [] }),
  useSwapRuleSkips: () => ({ data: [] }),
  useAddSwapRule: () => mutation,
  useSkipSwapRule: () => mutation,
  useUnskipSwapRule: () => mutation,
}))
vi.mock('../src/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      update: (values: unknown) => ({ eq: async (_column: string, id: string) => { updates.push({ table, values, id }); return { error: null } } }),
    }),
  },
}))

describe('recipe card of a course', () => {
  it('sets the day a course is made, earlier in the week, on the course', async () => {
    const { RecipePeek } = await import('../src/components/plan/RecipePeek')
    render(React.createElement(QueryClientProvider, { client: new QueryClient() },
      React.createElement(RecipePeek, {
        recipeId: 'r1', planId: 'plan-1', weekStart: '2026-12-21', onOpenFull: () => {}, onClose: () => {},
        course: { id: 'side-1', day_index: 3, make_day_before: false, make_on_day: null },
      })))
    const select = screen.getByLabelText('Day to make it')
    expect(screen.getByRole('option', { name: 'Monday' })).toBeInTheDocument()
    expect(screen.getByTestId('recipe-peek-day-before')).toHaveTextContent('For this course only.')
    fireEvent.change(select, { target: { value: '0' } })
    await waitFor(() => expect(updates).toEqual([{ table: 'slot_sides', values: { make_day_before: true, make_on_day: 0 }, id: 'side-1' }]))
  })
})
