import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const update = vi.fn()
vi.mock('../src/lib/supabase', () => ({
  supabase: { from: () => ({ update: (values: unknown) => { update(values); return { eq: async () => ({ error: null }) } } }) },
}))
vi.mock('../src/hooks/useInventory', () => ({
  useInventoryItems: () => ({ data: [{ id: 'nuggets', food_name: 'Chicken Nuggets', unit: 'kg', quantity_remaining: 0.6, serving_grams: 54, servings_per_unit: null }] }),
}))

import { HouseFoodNutritionCard } from '../src/components/plan/HouseFoodNutrition'

const item = { item_id: 'ready:nuggets', calories_per_100g: 130, protein_per_100g: 7, carbs_per_100g: 10, fat_per_100g: 7 } as never
const renderCard = (slot: object) => render(
  <QueryClientProvider client={new QueryClient()}>
    <HouseFoodNutritionCard item={item} name="Chicken Nuggets" slot={{ id: 'slot-1', meal_id: 'meal-1', ...slot }} plannedServings={3} />
  </QueryClientProvider>,
)

describe('amount of a food from the house used at a meal', () => {
  beforeEach(() => update.mockClear())

  it('shows the plan\'s servings and sets all of it', async () => {
    renderCard({})
    expect(screen.getByTestId('house-food-amount')).toHaveTextContent('Using 3 servings')
    fireEvent.click(screen.getByTestId('house-food-change'))
    fireEvent.click(screen.getByTestId('house-food-all'))
    await waitFor(() => expect(update).toHaveBeenCalledWith({ cook_servings: 11.11, cook_servings_meal_id: 'meal-1' }))
  })

  it('shows an amount set by hand and goes back to the plan', async () => {
    renderCard({ cook_servings: 6, cook_servings_meal_id: 'meal-1' })
    expect(screen.getByTestId('house-food-amount')).toHaveTextContent('Using 6 servings set by hand (the plan has 3)')
    fireEvent.click(screen.getByText("back to the plan's 3"))
    await waitFor(() => expect(update).toHaveBeenCalledWith({ cook_servings: null, cook_servings_meal_id: null }))
  })
})
