import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

const sendMock = vi.fn().mockResolvedValue({ success: true, reply: 'Done', recipes: [], remaining: 39 })
const resetMock = vi.fn().mockResolvedValue(undefined)
const saveMock = vi.fn().mockResolvedValue({ id: 'recipe-9', name: 'Chicken Rice Bake' })

const DRAFT = {
  name: 'Chicken Rice Bake',
  slot: 'Dinner',
  servings: 4,
  description: 'One pan, little washing up.',
  instructions: '1. Heat the oven to 200 C.\n2. Bake for 40 minutes.',
  ingredients: [
    { name: 'Chicken Thighs', quantity_grams: 600, display_amount: 600, display_unit: 'g', calories_per_100g: 180, protein_per_100g: 24, fat_per_100g: 9, carbs_per_100g: 0 },
    { name: 'Leek', quantity_grams: 150, display_amount: 1, display_unit: '', calories_per_100g: 61, protein_per_100g: 1.5, fat_per_100g: 0.3, carbs_per_100g: 14 },
  ],
}

let messages: unknown[] = []

vi.mock('../src/hooks/useRecipeChat', () => ({
  useRecipeChatMessages: vi.fn(() => ({ data: messages, isPending: false, isError: false })),
  useSendRecipeChat: vi.fn(() => ({ mutateAsync: sendMock, isPending: false })),
  useResetRecipeChat: vi.fn(() => ({ mutateAsync: resetMock, isPending: false })),
  useSaveRecipeDraft: vi.fn(() => ({ mutateAsync: saveMock, isPending: false })),
}))

vi.mock('../src/hooks/useRecipes', () => ({
  useRecipes: vi.fn(() => ({ data: [] })),
}))

vi.mock('../src/hooks/useInventory', () => ({
  useInventoryItems: vi.fn(() => ({
    data: [
      { food_name: 'chicken thighs ', removed_at: null, quantity_remaining: 2 },
      { food_name: 'Leek', removed_at: null, quantity_remaining: 0 },
    ],
  })),
}))

async function renderPanel() {
  const { RecipeHelperPanel } = await import('../src/components/recipe/RecipeHelperPanel')
  return render(React.createElement(MemoryRouter, null, React.createElement(RecipeHelperPanel, { onClose: vi.fn() })))
}

describe('RecipeHelperPanel', () => {
  beforeEach(() => {
    sendMock.mockClear()
    resetMock.mockClear()
    saveMock.mockClear()
    messages = [
      { id: 'm-1', role: 'user', content: 'A dinner with the chicken', recipes: [], created_at: '2026-04-06T10:00:00Z' },
      { id: 'm-2', role: 'assistant', content: 'Here is a bake. You would need a leek.', recipes: [DRAFT], created_at: '2026-04-06T10:00:01Z' },
    ]
  })

  it('sends an example request when it is tapped', async () => {
    messages = []
    await renderPanel()

    expect(screen.queryByRole('button', { name: 'Start over' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Three dinners from what we have, with as little shopping as possible' }))

    await waitFor(() => expect(sendMock).toHaveBeenCalledWith('Three dinners from what we have, with as little shopping as possible'))
    expect(await screen.findByText(/39 messages left today/)).toBeInTheDocument()
  })

  it('shows a draft as a card, marking what is in stock and what is to buy', async () => {
    await renderPanel()

    const card = screen.getByTestId('recipe-helper-draft')
    expect(card).toHaveTextContent('Chicken Rice Bake')
    expect(card).toHaveTextContent('One pan, little washing up.')
    expect(card).toHaveTextContent('Serves 4 · Dinner')
    expect(card).toHaveTextContent('Chicken Thighs · have it')
    expect(card).toHaveTextContent('Leek · to buy')
  })

  it('keeps the steps behind a toggle', async () => {
    await renderPanel()

    expect(screen.queryByText(/Bake for 40 minutes/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show steps' }))
    expect(screen.getByText(/Bake for 40 minutes/)).toBeInTheDocument()
  })

  it('says so when a draft could not be saved', async () => {
    saveMock.mockRejectedValueOnce(new Error('nope'))
    await renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Save to my recipes' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('That recipe could not be saved. Try again.')
    expect(screen.getByRole('button', { name: 'Save to my recipes' })).toBeInTheDocument()
  })

  it('saves a draft, links to the recipe, and still shows it saved when opened again', async () => {
    const first = await renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Save to my recipes' }))

    await waitFor(() => expect(saveMock).toHaveBeenCalledWith(DRAFT))
    expect(await screen.findByRole('link', { name: 'Open the recipe' })).toHaveAttribute('href', '/recipes/recipe-9')
    expect(screen.queryByRole('button', { name: 'Save to my recipes' })).not.toBeInTheDocument()

    first.unmount()
    await renderPanel()
    expect(screen.getByRole('link', { name: 'Open the recipe' })).toBeInTheDocument()
  })

  it('clears the conversation with Start over', async () => {
    await renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Start over' }))

    await waitFor(() => expect(resetMock).toHaveBeenCalled())
  })
})
