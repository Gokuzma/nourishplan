import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import React from 'react'

const insert = vi.fn(async () => ({}))
let dayLogs: Record<string, unknown>[] = []
vi.mock('../src/hooks/useFoodLogs', () => ({
  useInsertFoodLog: () => ({ mutateAsync: insert, isPending: false, isError: false }),
  useFoodLogs: () => ({ data: dayLogs }),
}))
vi.mock('../src/hooks/useHousehold', () => ({ useHousehold: () => ({ data: { household_id: 'h1' } }) }))
vi.mock('../src/hooks/useLoggedRecipe', () => ({ useLoggedRecipe: () => undefined, changedTotals: () => null }))

const meal = {
  id: 'meal-1', name: 'Nuggets', meal_items: [{ id: 'mi-1', meal_id: 'meal-1', item_type: 'food', item_id: 'ready:n', item_name: 'Nuggets', quantity_grams: 100, calories_per_100g: 300, protein_per_100g: 15, fat_per_100g: 15, carbs_per_100g: 20 }],
} as never
const fries = { id: 'side-1', plan_id: 'p', day_index: 0, slot_name: 'Dinner', description: 'Straight Cut Fries', calories: 240, protein_g: 3, carbs_g: 30, fat_g: 12, recipe_id: null, inventory_item_id: 'fries', servings_each: 2, not_for: [] }
const salad = { ...fries, id: 'side-2', description: 'Side salad', calories: 50, protein_g: 1, carbs_g: 5, fat_g: 3, inventory_item_id: null, servings_each: null, not_for: ['me'] }

async function renderModal() {
  const { LogMealModal } = await import('../src/components/log/LogMealModal')
  render(React.createElement(LogMealModal, { isOpen: true, onClose: () => {}, meal, slotName: 'Dinner', logDate: '2026-12-13', memberId: 'me', memberType: 'user', suggestedServings: 1, sides: [fries, salad] }))
}

describe('logging a meal with the sides added to it', () => {
  beforeEach(() => { insert.mockClear(); dayLogs = [] })

  it('leaves out a side already logged today with its own +', async () => {
    dayLogs = [{ item_type: 'side', slot_name: 'Dinner', item_name: 'Straight Cut Fries' }]
    await renderModal()
    expect(screen.queryByTestId('log-meal-sides')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Log Meal' }))
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1))
  })

  it('lists the sides this person has, ticked, and counts them in the totals', async () => {
    await renderModal()
    const list = screen.getByTestId('log-meal-sides')
    expect(list).toHaveTextContent('Straight Cut Fries')
    expect(list).toHaveTextContent('2 servings · 240 kcal')
    expect(list).not.toHaveTextContent('Side salad')
    expect(screen.getByText('540')).toBeInTheDocument()
  })

  it('logs each side as its own line, in the amount chosen', async () => {
    await renderModal()
    fireEvent.click(screen.getByRole('button', { name: 'More Straight Cut Fries' }))
    expect(screen.getByTestId('log-meal-sides')).toHaveTextContent('3 servings · 360 kcal')
    fireEvent.click(screen.getByRole('button', { name: 'Log Meal' }))
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(2))
    expect(insert).toHaveBeenLastCalledWith(expect.objectContaining({
      item_type: 'side', item_name: 'Straight Cut Fries', item_id: 'fries', meal_id: null, servings_logged: 1.5, calories_per_serving: 240, slot_name: 'Dinner',
    }))
  })

  it('leaves out a side that is unticked', async () => {
    await renderModal()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Log Straight Cut Fries too' }))
    expect(screen.getByText('300')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Log Meal' }))
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1))
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ item_type: 'meal' }))
  })
})
