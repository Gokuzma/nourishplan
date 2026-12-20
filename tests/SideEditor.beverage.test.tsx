import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const ingredientNames: Record<string, string[]> = {
  wine: ['red wine', 'orange', 'cinnamon stick'],
  latte: ['espresso', 'milk', 'maple syrup'],
  stew: ['beef chuck', 'red wine'],
}
vi.mock('../src/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: async (_column: string, id: string) => ({ data: (ingredientNames[id] ?? []).map(name => ({ ingredient_name: name })), error: null }) }),
    }),
  },
}))
vi.mock('../src/hooks/useHousehold', () => ({
  useHousehold: () => ({ data: { household_id: 'h' } }),
  useMemberProfiles: () => ({ data: [{ id: 'alex', is_child: true, birth_year: null }] }),
}))
vi.mock('../src/hooks/useNutritionTargets', () => ({
  useNutritionTargets: () => ({ data: [
    { user_id: 'mom', member_profile_id: null, birth_date: '1988-04-02', is_pregnant: false, due_date: null, portion_fraction: 1 },
    { user_id: null, member_profile_id: 'alex', birth_date: null, is_pregnant: false, due_date: null, portion_fraction: 0.5 },
  ] }),
}))
const recipes = [
  { id: 'stew', name: 'Beef Stew', servings: 4, meal_types: ['Dinner'] },
  { id: 'latte', name: 'Maple Latte', servings: 2, meal_types: ['Beverage'] },
  { id: 'wine', name: 'Mulled Wine', servings: 6, meal_types: ['Beverage'] },
]
const macros = new Map(recipes.map(recipe => [recipe.id, { calories: 150, protein: 1, carbs: 12, fat: 0 }]))
vi.mock('../src/hooks/useRecipes', () => ({
  useRecipes: () => ({ data: recipes }),
  useRecipeMacros: () => ({ data: macros, refetch: async () => ({ data: macros }) }),
}))
const addSide = vi.fn(async (_params: unknown) => undefined)
vi.mock('../src/hooks/useSlotSides', () => ({
  useAddSlotSide: () => ({ mutateAsync: addSide, isPending: false }),
  useRemoveSlotSide: () => ({ mutate: vi.fn() }),
  usePortionShares: () => new Map(),
  sidePeople: () => 0,
}))
vi.mock('../src/hooks/useInventory', () => ({ useInventoryItems: () => ({ data: [] }) }))
vi.mock('../src/hooks/useCustomFoods', () => ({ useCustomFoods: () => ({ data: [] }) }))

import { SideForm } from '../src/components/plan/SideEditor'

const renderForm = () => render(
  <MemoryRouter>
    <QueryClientProvider client={new QueryClient()}>
      <SideForm planId="p" dayIndex={5} slotName="Dinner" onDone={() => {}} />
    </QueryClientProvider>
  </MemoryRouter>,
)

describe('adding a drink to a meal', () => {
  beforeEach(() => addSide.mockClear())

  it('lists the beverages before the meals', () => {
    renderForm()
    const names = screen.getAllByRole('button').map(button => button.textContent)
    expect(names.indexOf('Maple Latte')).toBeLessThan(names.indexOf('Beef Stew'))
    expect(names.indexOf('Mulled Wine')).toBeLessThan(names.indexOf('Beef Stew'))
  })

  it('leaves the child off a drink with alcohol', async () => {
    renderForm()
    fireEvent.click(screen.getByRole('button', { name: 'Mulled Wine' }))
    await waitFor(() => expect(addSide).toHaveBeenCalledTimes(1))
    expect(addSide.mock.calls[0][0]).toMatchObject({ recipeId: 'wine', byShare: true, notFor: ['alex'] })
  })

  it('gives everyone a drink with none, and a meal cooked with wine', async () => {
    renderForm()
    fireEvent.click(screen.getByRole('button', { name: 'Maple Latte' }))
    await waitFor(() => expect(addSide).toHaveBeenCalledTimes(1))
    expect(addSide.mock.calls[0][0]).toMatchObject({ recipeId: 'latte', notFor: [] })
    fireEvent.click(screen.getByRole('button', { name: 'Beef Stew' }))
    await waitFor(() => expect(addSide).toHaveBeenCalledTimes(2))
    expect(addSide.mock.calls[1][0]).toMatchObject({ recipeId: 'stew', notFor: [] })
  })
})
