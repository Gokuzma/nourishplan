import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import React from 'react'
import { usePlanChatMessages } from '../src/hooks/usePlanChat'

const sendMock = vi.fn().mockResolvedValue({ success: true, reply: 'Done', changes: [] })
const mealForRecipeMock = vi.fn().mockResolvedValue('meal-soup')
const assignSlotMock = vi.fn().mockResolvedValue(undefined)
const assignInventoryItemMock = vi.fn().mockResolvedValue(undefined)

// Week of Monday 2026-04-06
const MESSAGES = [
  { id: 'm-1', role: 'user', content: 'Something lighter on Tuesday please', changes: [], created_at: '2026-04-06T10:00:00Z' },
  {
    id: 'm-2',
    role: 'assistant',
    content: 'I would put the lentil soup on Tuesday.',
    changes: [
      {
        day_index: 1, slot_name: 'Dinner', recipe_id: 'r-soup', recipe_name: 'Lentil Soup',
        current_meal: 'Beef Curry', calories: 320, protein: 18, reason: 'Lighter than the curry.',
      },
    ],
    created_at: '2026-04-06T10:00:01Z',
  },
]

vi.mock('../src/hooks/usePlanChat', () => ({
  usePlanChatMessages: vi.fn(() => ({ data: MESSAGES, isPending: false, isError: false })),
  useSendPlanChat: vi.fn(() => ({ mutateAsync: sendMock, isPending: false })),
}))

vi.mock('../src/hooks/useMealPlan', () => ({
  useSwapSlots: () => ({ mutate: () => {}, mutateAsync: () => Promise.resolve(), isPending: false }),
  useMoveSlot: () => ({ mutate: () => {}, mutateAsync: () => Promise.resolve(), isPending: false }),
  useAssignSlot: vi.fn(() => ({ mutateAsync: assignSlotMock, isPending: false })),
}))

vi.mock('../src/hooks/useAssignInventoryItem', () => ({
  useAssignInventoryItem: vi.fn(() => ({ mutateAsync: assignInventoryItemMock, isPending: false })),
}))

vi.mock('../src/hooks/useMeals', () => ({
  useGetOrCreateMealForRecipe: vi.fn(() => ({ mutateAsync: mealForRecipeMock, isPending: false })),
}))

async function renderPanel() {
  const { PlanChatPanel } = await import('../src/components/plan/PlanChatPanel')
  render(React.createElement(PlanChatPanel, { planId: 'plan-1', weekStart: '2026-04-06', onClose: vi.fn() }))
}

describe('PlanChatPanel', () => {
  beforeEach(() => {
    sendMock.mockClear()
    mealForRecipeMock.mockClear()
    assignSlotMock.mockClear()
    assignInventoryItemMock.mockClear()
    vi.mocked(usePlanChatMessages).mockImplementation(() => ({ data: MESSAGES, isPending: false, isError: false }) as unknown as ReturnType<typeof usePlanChatMessages>)
  })

  it('shows the stored conversation', async () => {
    await renderPanel()

    expect(screen.getByRole('dialog', { name: 'Talk the week through' })).toBeInTheDocument()
    expect(screen.getByText('Something lighter on Tuesday please')).toBeInTheDocument()
    expect(screen.getByText('I would put the lentil soup on Tuesday.')).toBeInTheDocument()
    expect(screen.getByTestId('plan-chat-change')).toHaveTextContent('Tue dinner: Beef Curry → Lentil Soup')
    expect(screen.getByTestId('plan-chat-change')).toHaveTextContent('320 kcal · P 18g')
  })

  it('changes the plan only when a suggestion is accepted', async () => {
    await renderPanel()

    expect(assignSlotMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))

    await waitFor(() => expect(assignSlotMock).toHaveBeenCalledTimes(1))
    expect(mealForRecipeMock).toHaveBeenCalledWith('r-soup')
    expect(mealForRecipeMock.mock.invocationCallOrder[0]).toBeLessThan(assignSlotMock.mock.invocationCallOrder[0])
    expect(assignSlotMock).toHaveBeenCalledWith({
      planId: 'plan-1', dayIndex: 1, slotName: 'Dinner', slotOrder: 2, mealId: 'meal-soup', isOverride: true,
    })
    expect(await screen.findByText('Added to the plan')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull()
  })

  it('puts a food from the house on the plan when that suggestion is accepted', async () => {
    // Week of Monday 2026-04-06: Monday snacks hold a ready-made snack
    vi.mocked(usePlanChatMessages).mockImplementation(() => ({
      data: [{
        id: 'm-3',
        role: 'assistant',
        content: 'I would put the rice crackers there instead.',
        changes: [
          {
            day_index: 0, slot_name: 'Snacks', inventory_item_id: 'inv-crackers', item_name: 'Rice Crackers',
            current_meal: 'Mini Hummus', calories: null, protein: null, reason: 'They are in the pantry.',
          },
        ],
        created_at: '2026-04-06T10:05:01Z',
      }],
      isPending: false,
      isError: false,
    }) as unknown as ReturnType<typeof usePlanChatMessages>)
    await renderPanel()

    expect(screen.getByTestId('plan-chat-change')).toHaveTextContent('Mon snacks: Mini Hummus → Rice Crackers')
    expect(screen.getByTestId('plan-chat-change')).not.toHaveTextContent('kcal')
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))

    await waitFor(() => expect(assignInventoryItemMock).toHaveBeenCalledTimes(1))
    expect(assignInventoryItemMock).toHaveBeenCalledWith({
      planId: 'plan-1', dayIndex: 0, slotName: 'Snacks', slotOrder: 3, inventoryItemId: 'inv-crackers', isOverride: true,
    })
    expect(mealForRecipeMock).not.toHaveBeenCalled()
    expect(assignSlotMock).not.toHaveBeenCalled()
    expect(await screen.findByText('Added to the plan')).toBeInTheDocument()
  })

  it('sends the typed message', async () => {
    await renderPanel()

    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Move the curry to Friday' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => expect(sendMock).toHaveBeenCalledWith({ planId: 'plan-1', message: 'Move the curry to Friday' }))
  })
})
