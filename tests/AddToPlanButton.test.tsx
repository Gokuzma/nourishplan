import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

const mealForRecipeMock = vi.fn().mockResolvedValue('meal-tacos')
const assignSlotMock = vi.fn().mockResolvedValue(undefined)

// Week of Monday 2026-04-06
let plan: { id: string } | null = { id: 'plan-1' }
const SLOTS = [
  {
    id: 's-1', day_index: 2, slot_name: 'Lunch', meal_id: 'meal-soup', is_locked: false,
    is_placeholder: false, leftover_of_day: null, leftover_of_slot: null, meals: { name: 'Lentil Soup', meal_items: [] },
  },
  {
    id: 's-2', day_index: 3, slot_name: 'Dinner', meal_id: 'meal-curry', is_locked: true,
    is_placeholder: false, leftover_of_day: null, leftover_of_slot: null, meals: { name: 'Beef Curry', meal_items: [] },
  },
]

vi.mock('../src/hooks/useMealPlan', () => ({
  usePlanWeekStart: vi.fn(() => '2026-04-06'),
  useMealPlan: vi.fn(() => ({ data: plan, isPending: false })),
  useMealPlanSlots: vi.fn(() => ({ data: SLOTS })),
  useSwapSlots: () => ({ mutate: () => {}, mutateAsync: () => Promise.resolve(), isPending: false }),
  useMoveSlot: () => ({ mutate: () => {}, mutateAsync: () => Promise.resolve(), isPending: false }),
  useAssignSlot: vi.fn(() => ({ mutateAsync: assignSlotMock, isPending: false })),
}))

let snackSlotNames = ['Breakfast', 'Lunch', 'Dinner', 'Snacks']
vi.mock('../src/hooks/usePlanSnacks', () => ({
  usePlanSnacks: vi.fn(() => ({ planSnacks: snackSlotNames.includes('Snacks'), slotNames: snackSlotNames })),
}))

vi.mock('../src/hooks/useMeals', () => ({
  useGetOrCreateMealForRecipe: vi.fn(() => ({ mutateAsync: mealForRecipeMock, isPending: false })),
}))

async function openDialog() {
  const { AddToPlanButton } = await import('../src/components/recipe/AddToPlanButton')
  render(
    React.createElement(MemoryRouter, null,
      React.createElement(AddToPlanButton, { recipeId: 'r-tacos', recipeName: 'Tacos' })),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Add Tacos to the plan' }))
  return screen.getByRole('dialog', { name: 'Add Tacos to the plan' })
}

describe('AddToPlanButton', () => {
  beforeEach(() => {
    plan = { id: 'plan-1' }
    snackSlotNames = ['Breakfast', 'Lunch', 'Dinner', 'Snacks']
    mealForRecipeMock.mockClear()
    assignSlotMock.mockClear()
  })

  it('puts the recipe on the chosen day and meal', async () => {
    await openDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Wed 8' }))
    fireEvent.click(screen.getByRole('button', { name: 'Lunch' }))
    expect(screen.getByTestId('add-to-plan-current')).toHaveTextContent('Replaces Lentil Soup')
    fireEvent.click(screen.getByRole('button', { name: 'Add to Wed lunch' }))

    await waitFor(() => expect(assignSlotMock).toHaveBeenCalledTimes(1))
    expect(mealForRecipeMock).toHaveBeenCalledWith('r-tacos')
    expect(mealForRecipeMock.mock.invocationCallOrder[0]).toBeLessThan(assignSlotMock.mock.invocationCallOrder[0])
    expect(assignSlotMock).toHaveBeenCalledWith({
      planId: 'plan-1', dayIndex: 2, slotName: 'Lunch', slotOrder: 1, mealId: 'meal-tacos', isOverride: true,
    })
    expect(await screen.findByText(/Added to Wed lunch\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the plan' })).toHaveAttribute('href', '/plan')
  })

  it('offers Snacks while the household plans them', async () => {
    await openDialog()
    expect(screen.getByRole('button', { name: 'Snacks' })).toBeInTheDocument()
  })

  it('offers no Snacks when snacks are off', async () => {
    snackSlotNames = ['Breakfast', 'Lunch', 'Dinner']
    await openDialog()
    expect(screen.queryByRole('button', { name: 'Snacks' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Dinner' })).toBeInTheDocument()
  })

  it('does not replace a locked meal', async () => {
    await openDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Thu 9' }))
    expect(screen.getByTestId('add-to-plan-current')).toHaveTextContent('That meal is locked, leftovers or left open. Pick another.')
    expect(screen.getByRole('button', { name: 'Add to Thu dinner' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Fri 10' }))
    expect(screen.getByTestId('add-to-plan-current')).toHaveTextContent('Empty')
    expect(screen.getByRole('button', { name: 'Add to Fri dinner' })).toBeEnabled()
  })

  it('asks for a plan to be started when the week has none', async () => {
    plan = null
    await openDialog()

    expect(screen.getByText(/Start this week's plan on the Plan page first\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dinner' })).toBeNull()
  })
})
