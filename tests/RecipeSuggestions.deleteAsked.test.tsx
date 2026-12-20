import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

const ratings = [
  { id: 'rt-1', rating: 2, feedback: null, rated_at: '2026-12-17', rated_by_user_id: 'u-1', addressed_at: null, delete_requested: true },
]

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    functions: { invoke: vi.fn() },
    from: (table: string) => ({
      select: () => ({
        eq: () => Object.assign(Promise.resolve({ data: [], error: null }), {
          order: () => ({ limit: async () => ({ data: table === 'recipe_ratings' ? ratings : [], error: null }) }),
        }),
      }),
    }),
  },
}))
vi.mock('../src/hooks/useHousehold', () => ({
  useHouseholdMembers: () => ({ data: [{ user_id: 'u-1', profiles: { display_name: 'Stacy' } }] }),
  useHousehold: () => ({ data: { household_id: 'hh-1' } }),
}))
vi.mock('../src/hooks/useInventory', () => ({ useInventoryItems: () => ({ data: [] }) }))
vi.mock('../src/hooks/useFoodPrices', () => ({
  useFoodPrices: () => ({ data: [] }),
  useReferencePrices: () => ({ data: [] }),
  getPriceForIngredient: () => 1,
}))

describe('recipe feedback: a request to delete the recipe', () => {
  it('says who asked for the recipe to be deleted, and offers to keep it', async () => {
    const { RecipeSuggestions } = await import('../src/components/recipe/RecipeSuggestions')
    render(
      React.createElement(QueryClientProvider, { client: new QueryClient() },
        React.createElement(MemoryRouter, null,
          React.createElement(RecipeSuggestions, {
            recipeId: 'r-1',
            recipeName: 'Sheet-Pan Salmon',
            servings: 4,
            ingredients: [{ ingredient_id: 'i-1', ingredient_name: 'salmon', quantity_grams: 400 }],
          }))),
    )
    expect(await screen.findByTestId('recipe-delete-asked')).toHaveTextContent('Asked for this recipe to be deleted')
    expect(screen.getByTestId('recipe-feedback')).toHaveTextContent('Stacy · 2 of 5')
    expect(screen.getByRole('button', { name: 'Keep the recipe' })).toBeInTheDocument()
  })
})
