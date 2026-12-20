import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const setSwap = vi.fn()
const updateAmount = vi.fn()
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
const cheese = { id: 'cheese', food_name: 'Shredded Cheese', quantity_remaining: 0.5, unit: 'kg', removed_at: null, is_leftover: false }
let inventory: Record<string, unknown>[] = [cheese]
vi.mock('../src/hooks/useInventory', () => ({
  useInventoryItems: () => ({ data: inventory }),
}))
vi.mock('../src/hooks/useCustomFoods', () => ({ useCustomFoods: () => ({ data: [] }) }))
vi.mock('../src/hooks/useIngredientSwaps', () => ({
  useIngredientSwaps: () => ({ data: swaps }),
  useSetIngredientSwap: () => ({ ...mutation, mutate: setSwap }),
  useRemoveIngredientSwap: () => mutation,
  useAddPlanIngredient: () => mutation,
  useUpdatePlanIngredientAmount: () => ({ ...mutation, mutate: updateAmount }),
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
  beforeEach(() => { setSwap.mockClear(); swaps = []; inventory = [cheese] })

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

  it('fills in the amount the recipe uses with one tap, and keeps it a weight when a food is then picked', async () => {
    inventory = [cheese, { id: 'moz', food_name: 'Mozzarella', quantity_remaining: 1, unit: 'units', unit_size: 340, serving_grams: 30, removed_at: null, is_leftover: false }]
    await renderPeek()
    fireEvent.click(screen.getByRole('button', { name: 'Change Shredded Cheese for this week' }))
    expect(screen.getByTestId('peek-same-amount')).toHaveTextContent('same amount (100 g)')
    fireEvent.click(screen.getByTestId('peek-same-amount'))
    expect(screen.getByLabelText('How much to use instead of Shredded Cheese')).toHaveValue(100)
    // Picking a food goes back to its own units: the amount filled in stays 100 g, not 100 packages
    fireEvent.change(screen.getByLabelText('Use instead of Shredded Cheese'), { target: { value: 'Mozzarella' } })
    expect(screen.getByLabelText('Unit of the amount')).toHaveValue('g')
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    expect(setSwap).toHaveBeenCalledWith(
      expect.objectContaining({ ingredientName: 'Shredded Cheese', withName: 'Mozzarella', amount: expect.objectContaining({ value: 100, unit: 'g', grams: 100 }) }),
      expect.anything(),
    )
  })

  it('goes back to the unit picked once the amount is typed over', async () => {
    inventory = [cheese, { id: 'moz', food_name: 'Mozzarella', quantity_remaining: 1, unit: 'units', unit_size: 340, serving_grams: 30, removed_at: null, is_leftover: false }]
    await renderPeek()
    fireEvent.click(screen.getByRole('button', { name: 'Change Shredded Cheese for this week' }))
    fireEvent.change(screen.getByLabelText('Use instead of Shredded Cheese'), { target: { value: 'Mozzarella' } })
    fireEvent.click(screen.getByTestId('peek-same-amount'))
    expect(screen.getByLabelText('Unit of the amount')).toHaveValue('g')
    fireEvent.change(screen.getByLabelText('How much to use instead of Shredded Cheese'), { target: { value: '2' } })
    expect(screen.getByLabelText('Unit of the amount')).not.toHaveValue('g')
  })

  it('changes the amount of a swap where it stands, without taking the swap off', async () => {
    inventory = [cheese, { id: 'moz', food_name: 'Mozzarella', quantity_remaining: 1, unit: 'units', unit_size: 340, serving_grams: 30, removed_at: null, is_leftover: false }]
    swaps = [{ id: 's1', plan_id: 'plan-1', recipe_id: 'r1', ingredient_name: 'Shredded Cheese', action: 'swap', with_name: 'Mozzarella', with_amount: 2, with_unit: 'serving', with_grams: 60, at_scale: 1, with_recipe_id: null, with_item_id: null, auto: false, rule_id: null }]
    updateAmount.mockClear()
    await renderPeek()
    fireEvent.click(screen.getByRole('button', { name: 'Change how much Mozzarella this week' }))
    expect(screen.getByTestId('peek-swap-amount')).toHaveTextContent('How much Mozzarella in place of the Shredded Cheese, this week only (now 2 servings).')
    expect(screen.getByLabelText('How much Mozzarella')).toHaveValue(2)
    expect(screen.getByLabelText('Unit of the amount')).toHaveValue('serving')
    fireEvent.change(screen.getByLabelText('How much Mozzarella'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save amount' }))
    expect(updateAmount).toHaveBeenCalledWith({ id: 's1', amount: { value: 3, unit: 'serving', grams: 90, atScale: 1 }, itemId: null }, expect.anything())
    expect(setSwap).not.toHaveBeenCalled()
  })

  it('sets a swap back to the amount the recipe uses with one tap', async () => {
    inventory = [cheese, { id: 'moz', food_name: 'Mozzarella', quantity_remaining: 1, unit: 'units', unit_size: 340, serving_grams: 30, removed_at: null, is_leftover: false }]
    swaps = [{ id: 's1', plan_id: 'plan-1', recipe_id: 'r1', ingredient_name: 'Shredded Cheese', action: 'swap', with_name: 'Mozzarella', with_amount: 2, with_unit: 'serving', with_grams: 60, at_scale: 1, with_recipe_id: null, with_item_id: null, auto: false, rule_id: null }]
    updateAmount.mockClear()
    await renderPeek()
    fireEvent.click(screen.getByRole('button', { name: 'Change how much Mozzarella this week' }))
    fireEvent.click(screen.getByTestId('peek-same-amount'))
    fireEvent.click(screen.getByRole('button', { name: 'Save amount' }))
    expect(updateAmount).toHaveBeenCalledWith({ id: 's1', amount: { value: 100, unit: 'g', grams: 100, atScale: 1 }, itemId: null }, expect.anything())
  })

  it('leaves an ingredient out with one tap', async () => {
    await renderPeek()
    fireEvent.click(screen.getByRole('button', { name: 'Leave Shredded Cheese out this week' }))
    expect(setSwap).toHaveBeenCalledWith(expect.objectContaining({ ingredientName: 'Shredded Cheese', withName: null }), expect.anything())
  })

  it('shows each package of a food in the house with its brand, what is left and its label', async () => {
    inventory = [
      { id: 'nn', food_name: 'Spaghetti', brand: 'No Name', quantity_remaining: 0.75, unit: 'units', unit_size: 2000, removed_at: null, is_leftover: false, serving_grams: 85, serving_calories: 310, serving_protein_g: 10 },
      { id: 'aa', food_name: 'Spaghetti', brand: 'Antonio Amato', quantity_remaining: 1000, unit: 'g', removed_at: null, is_leftover: false, serving_grams: 85, serving_calories: 290, serving_protein_g: 10 },
    ]
    await renderPeek()
    fireEvent.click(screen.getByRole('button', { name: 'Change Shredded Cheese for this week' }))
    fireEvent.change(screen.getByLabelText('Use instead of Shredded Cheese'), { target: { value: 'spagh' } })
    expect(screen.getByRole('button', { name: /Spaghetti ?· No Name \/ Antonio Amato/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Spaghetti ?· No Name \/ Antonio Amato/ }))
    const packages = screen.getByTestId('peek-stock-packages')
    expect(packages).toHaveTextContent('No Name: 1.5 kg left · 310 kcal · P 10 g per 85 g')
    expect(packages).toHaveTextContent('Antonio Amato: 1 kg left · 290 kcal · P 10 g per 85 g')
  })

  it('saves the package picked when the house has two by the name, and shows its brand', async () => {
    inventory = [
      { id: 'nn', food_name: 'Spaghetti', brand: 'No Name', quantity_remaining: 0.75, unit: 'units', unit_size: 2000, removed_at: null, is_leftover: false },
      { id: 'aa', food_name: 'Spaghetti', brand: 'Antonio Amato', quantity_remaining: 1000, unit: 'g', removed_at: null, is_leftover: false },
    ]
    await renderPeek()
    fireEvent.click(screen.getByRole('button', { name: 'Change Shredded Cheese for this week' }))
    fireEvent.change(screen.getByLabelText('Use instead of Shredded Cheese'), { target: { value: 'Spaghetti' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use the Antonio Amato Spaghetti' }))
    expect(screen.getByRole('button', { name: 'Use the Antonio Amato Spaghetti' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    expect(setSwap).toHaveBeenCalledWith(expect.objectContaining({ withName: 'Spaghetti', itemId: 'aa' }), expect.anything())
  })

  it('shows the brand of the package a swap uses', async () => {
    inventory = [{ id: 'aa', food_name: 'Spaghetti', brand: 'Antonio Amato', quantity_remaining: 1000, unit: 'g', removed_at: null, is_leftover: false }]
    swaps = [{ id: 's1', plan_id: 'plan-1', recipe_id: 'r1', ingredient_name: 'Shredded Cheese', action: 'swap', with_name: 'Spaghetti', with_item_id: 'aa', with_amount: null, with_unit: null, with_grams: null, at_scale: 1, with_recipe_id: null, auto: false, rule_id: null }]
    await renderPeek()
    expect(screen.getByTestId('ingredient-swap')).toHaveTextContent('using Spaghetti (Antonio Amato)')
  })
})
