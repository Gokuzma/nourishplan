import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const update = vi.fn()
vi.mock('../src/lib/supabase', () => ({
  supabase: { from: () => ({ update: (values: unknown) => { update(values); return { eq: async () => ({ error: null }) } } }) },
}))
vi.mock('../src/hooks/useInventory', () => ({
  useInventoryItems: () => ({ data: [{ id: 'fries', food_name: 'Fries', unit: 'kg', quantity_remaining: 0.34, serving_grams: 85, servings_per_unit: null }] }),
}))

import { SideName } from '../src/components/plan/SideAmount'

const side = {
  id: 'side-1', plan_id: 'p', day_index: 6, slot_name: 'Dinner', description: 'Fries',
  calories: 120, protein_g: 2, carbs_g: 18, fat_g: 5, recipe_id: null, inventory_item_id: 'fries', servings_each: 1,
}
const renderIt = (over: object = {}) => render(
  <QueryClientProvider client={new QueryClient()}><SideName side={{ ...side, ...over }} people={2} /></QueryClientProvider>,
)

describe('amount of a side from the house', () => {
  beforeEach(() => update.mockClear())

  it('shows what the meal uses and sets all of it, shared by the people having it', async () => {
    renderIt()
    fireEvent.click(screen.getByRole('button', { name: 'View Fries' }))
    expect(screen.getByTestId('side-amount')).toHaveTextContent('Using 2 servings (1 each)')
    fireEvent.click(screen.getByTestId('side-amount-change'))
    fireEvent.click(screen.getByTestId('side-amount-all'))
    await waitFor(() => expect(update).toHaveBeenCalledWith({ servings_each: 2, calories: 240, protein_g: 4, carbs_g: 36, fat_g: 10 }))
  })

  it('is just the name for a side not from the house', () => {
    renderIt({ inventory_item_id: null })
    expect(screen.queryByRole('button', { name: 'View Fries' })).toBeNull()
    expect(screen.getByText('Fries')).toBeInTheDocument()
  })
})
