import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

const invokeMock = vi.fn(async (name: string, _options?: { body: Record<string, unknown> }) => {
  if (name === 'suggest-recipe-changes') {
    return {
      data: {
        success: true,
        suggestions: [
          { replace: 'add', with: 'black beans', why: 'More protein for little money.' },
          { replace: 'corn tortillas', with: 'flour tortillas', why: 'You have them at home.' },
        ],
        note: '',
      },
      error: null,
    }
  }
  return { data: { success: true, recipeId: 'r-new' }, error: null }
})

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    functions: { invoke: (name: string, options: { body: Record<string, unknown> }) => invokeMock(name, options) },
    from: vi.fn(() => ({ select: () => ({ eq: async () => ({ data: [], error: null }) }) })),
  },
}))

vi.mock('../src/hooks/useHousehold', () => ({
  useHouseholdMembers: () => ({ data: [] }),
  useHousehold: vi.fn(() => ({ data: { household_id: 'hh-1' } })),
}))

vi.mock('../src/hooks/useInventory', () => ({
  useInventoryItems: vi.fn(() => ({ data: [] })),
}))

vi.mock('../src/hooks/useFoodPrices', () => ({
  useFoodPrices: vi.fn(() => ({ data: [] })),
  useReferencePrices: vi.fn(() => ({ data: [] })),
  getPriceForIngredient: vi.fn(() => 1),
}))

describe('RecipeSuggestions', () => {
  it('saves ticked suggestions as a new recipe', async () => {
    const { RecipeSuggestions } = await import('../src/components/recipe/RecipeSuggestions')
    render(
      React.createElement(QueryClientProvider, { client: new QueryClient() },
        React.createElement(MemoryRouter, null,
          React.createElement(RecipeSuggestions, {
            recipeName: 'Tacos',
            servings: 4,
            ingredients: [{ ingredient_id: 'i-1', ingredient_name: 'corn tortillas', quantity_grams: 200 }],
            mealTypes: ['Dinner'],
          }))),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Boost protein' }))
    const checkboxes = await screen.findAllByRole('checkbox')
    expect(checkboxes).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Save as a new recipe' })).toBeNull()

    fireEvent.click(checkboxes[0])
    fireEvent.click(checkboxes[1])
    fireEvent.click(screen.getByRole('button', { name: 'Save as a new recipe' }))

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('create-recipe-from-suggestion', expect.anything()))
    const body = invokeMock.mock.calls.find(call => call[0] === 'create-recipe-from-suggestion')![1]!.body
    expect(body.name).toBe('Tacos (with black beans and flour tortillas)')
    expect(body.description).toContain('200 g corn tortillas')
    expect(body.description).toContain('Add black beans.')
    expect(body.description).toContain('Replace corn tortillas with flour tortillas.')
    expect(body.mealTypes).toEqual(['Dinner'])

    expect(await screen.findByText(/Saved as Tacos \(with black beans and flour tortillas\)\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the new recipe' })).toHaveAttribute('href', '/recipes/r-new')
  })
})
