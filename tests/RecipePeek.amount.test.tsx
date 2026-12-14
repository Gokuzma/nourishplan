import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const setSwap = vi.fn()
let swaps: Record<string, unknown>[] = []
const mutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }

vi.mock('../src/hooks/useRecipes', () => ({
  useRecipe: () => ({ data: { id: 'r1', name: 'Cheesy Pasta', servings: 4, meal_types: ['Dinner'] }, isPending: false }),
  useRecipeIngredients: () => ({
    data: [{ id: 'ing-1', recipe_id: 'r1', ingredient_type: 'food', ingredient_id: null, ingredient_name: 'Shredded Cheese', quantity_grams: 100, sort_order: 0 }],
    isPending: false,
  }),
  useRecipes: () => ({ data: [] }),
}))
vi.mock('../src/hooks/useInventory', () => ({
  useInventoryItems: () => ({ data: [{ id: 'cheese', food_name: 'Shredded Cheese', quantity_remaining: 0.5, unit: 'kg', removed_at: null, is_leftover: false }] }),
}))
vi.mock('../src/hooks/useCustomFoods', () => ({ useCustomFoods: () => ({ data: [] }) }))
vi.mock('../src/hooks/useIngredientSwaps', () => ({
  useIngredientSwaps: () => ({ data: swaps }),
  useSetIngredientSwap: () => ({ ...mutation, mutate: setSwap }),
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
vi.mock('../src/lib/supabase', () => ({ supabase: { from: () => ({}) } }))

async function renderPeek() {
  const { RecipePeek } = await import('../src/components/plan/RecipePeek')
  render(React.createElement(QueryClientProvider, { client: new QueryClient() },
    React.createElement(RecipePeek, { recipeId: 'r1', planId: 'plan-1', onOpenFull: () => {}, onClose: () => {} })))
}

describe('recipe card: change only how much of an ingredient', () => {
  beforeEach(() => { setSwap.mockClear(); swaps = [] })

  it('saves a new amount for the same ingredient, with what the house has', async () => {
    await renderPeek()
    fireEvent.click(screen.getByRole('button', { name: 'Change how much Shredded Cheese this week' }))
    expect(screen.getByTestId('peek-amount-only')).toHaveTextContent('How much Shredded Cheese the recipe uses')
    expect(screen.queryByLabelText('Use instead of Shredded Cheese')).toBeNull()
    expect(screen.getByTestId('peek-stock-matches')).toHaveTextContent('you have 0.5 kg (500 g)')
    fireEvent.change(screen.getByLabelText('How much Shredded Cheese'), { target: { value: '150' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save amount' }))
    expect(setSwap).toHaveBeenCalledWith(
      expect.objectContaining({ ingredientName: 'Shredded Cheese', withName: 'Shredded Cheese', amount: expect.objectContaining({ value: 150, grams: 150 }) }),
      expect.anything(),
    )
  })

  it('shows a changed amount as the same ingredient, not a swap', async () => {
    swaps = [{ id: 's1', plan_id: 'plan-1', recipe_id: 'r1', ingredient_name: 'Shredded Cheese', action: 'swap', with_name: 'Shredded Cheese', with_amount: 150, with_unit: 'g', with_grams: 150, at_scale: 1, with_recipe_id: null, auto: false, rule_id: null }]
    await renderPeek()
    expect(screen.getByTestId('ingredient-amount-changed')).toHaveTextContent('now 150 g this week')
    expect(screen.queryByTestId('ingredient-swap')).toBeNull()
    expect(screen.getByRole('button', { name: 'Change how much Shredded Cheese this week' })).toBeInTheDocument()
  })

  it('leaves an ingredient out with one tap', async () => {
    await renderPeek()
    fireEvent.click(screen.getByRole('button', { name: 'Leave Shredded Cheese out this week' }))
    expect(setSwap).toHaveBeenCalledWith(expect.objectContaining({ ingredientName: 'Shredded Cheese', withName: null }), expect.anything())
  })
})
