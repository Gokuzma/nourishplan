import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import React from 'react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('../src/contexts/AuthContext', () => ({
  useAuth: vi.fn().mockReturnValue({
    session: { user: { id: 'user-1', email: 'test@example.com' } },
    loading: false,
    signOut: vi.fn(),
  }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
}))

vi.mock('../src/hooks/useHousehold', () => ({
  useHousehold: vi.fn().mockReturnValue({
    data: { household_id: 'hh-1', role: 'admin', households: { name: 'Test' } },
    isPending: false,
    isError: false,
  }),
  useHouseholdMembers: vi.fn().mockReturnValue({ data: [], isPending: false, isError: false }),
  useMemberProfiles: vi.fn().mockReturnValue({ data: [], isPending: false, isError: false }),
}))

const assignSlotMock = vi.fn().mockResolvedValue(undefined)
const mealForRecipeMock = vi.fn().mockResolvedValue('meal-new')
const invokeMock = vi.fn()

vi.mock('../src/hooks/useMealPlan', () => ({
  useMealPlanSlots: vi.fn(() => ({ data: [], isPending: false, isError: false })),
  useSwapSlots: () => ({ mutate: () => {}, mutateAsync: () => Promise.resolve(), isPending: false }),
  useMoveSlot: () => ({ mutate: () => {}, mutateAsync: () => Promise.resolve(), isPending: false }),
  useAssignSlot: vi.fn(() => ({ mutate: assignSlotMock, mutateAsync: assignSlotMock, isPending: false })),
  useClearSlot: vi.fn(() => ({ mutate: vi.fn(), mutateAsync: vi.fn() })),
  useToggleLock: vi.fn(() => ({ mutate: vi.fn() })),
  useLockWeek: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useHoldSlot: vi.fn(() => ({ mutateAsync: vi.fn() })),
}))

vi.mock('../src/hooks/useMeals', () => ({
  useMeals: vi.fn(() => ({ data: [], isPending: false, isError: false })),
  useGetOrCreateMealForRecipe: vi.fn(() => ({ mutateAsync: mealForRecipeMock, isPending: false })),
}))

vi.mock('../src/hooks/useRecipes', () => ({
  useRecipes: vi.fn(() => ({
    data: [{ id: 'r-toast', name: 'Avocado Toast', servings: 2, meal_types: ['Breakfast'] }],
    isPending: false,
    isError: false,
  })),
  useRecipeMacros: vi.fn(() => ({ data: new Map(), isPending: false, isError: false })),
}))

vi.mock('../src/hooks/useFoodLogs', () => ({
  useHouseholdDayLogs: vi.fn(() => ({ data: [], isPending: false, isError: false })),
}))

vi.mock('../src/hooks/useNutritionTargets', () => ({
  useNutritionTargets: vi.fn(() => ({ data: [], isPending: false, isError: false })),
}))

vi.mock('../src/hooks/usePlanGeneration', () => ({
  useGeneratePlan: vi.fn(() => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false })),
  useGenerationJob: vi.fn(() => ({ data: null, isPending: false, isError: false })),
  useLatestGeneration: vi.fn(() => ({ data: null, isPending: false, isError: false })),
  useTypicalGenerationSeconds: vi.fn(() => 45),
}))

vi.mock('../src/hooks/useNutritionGaps', () => ({
  useNutritionGaps: vi.fn(() => ({ gaps: [], hasGeneration: false, latestGeneration: null })),
}))

vi.mock('../src/hooks/useSchedule', () => ({
  useHouseholdSchedules: vi.fn(() => ({ data: [], isPending: false, isError: false })),
  useScheduleExceptions: vi.fn(() => ({ data: [], isPending: false, isError: false })),
}))

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    functions: { invoke: (...args: unknown[]) => invokeMock(...args) },
  },
}))

vi.mock('../src/components/plan/DayCarousel', () => ({
  DayCarousel: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
}))

vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
  DragOverlay: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
  PointerSensor: vi.fn(),
  TouchSensor: vi.fn(),
  useSensor: vi.fn(),
  useSensors: vi.fn().mockReturnValue([]),
  useDraggable: vi.fn().mockReturnValue({ attributes: {}, listeners: {}, setNodeRef: vi.fn(), isDragging: false, transform: null }),
  useDroppable: vi.fn().mockReturnValue({ setNodeRef: vi.fn(), isOver: false }),
}))

async function openBreakfastPicker() {
  const { PlanGrid } = await import('../src/components/plan/PlanGrid')
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    React.createElement(
      QueryClientProvider,
      { client: queryClient },
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PlanGrid, {
          planId: 'plan-1',
          weekStart: '2026-04-06',
          weekStartDay: 0,
          memberTarget: null,
          householdId: 'hh-1',
          currentUserId: 'user-1',
        }),
      ),
    ),
  )
  fireEvent.click(screen.getAllByLabelText('Add meal to Breakfast')[0])
  return screen.getByPlaceholderText(/type a new meal/i)
}

describe('PlanGrid meal picker: a typed meal', () => {
  beforeEach(() => {
    assignSlotMock.mockClear()
    mealForRecipeMock.mockClear()
    invokeMock.mockReset()
  })

  it('makes a recipe from the typed name, tagged for the slot, and puts it in the slot', async () => {
    invokeMock.mockResolvedValue({ data: { success: true, recipeId: 'r-ham' }, error: null })
    const search = await openBreakfastPicker()

    fireEvent.change(search, { target: { value: 'ham sandwich' } })
    fireEvent.click(screen.getByRole('button', { name: /Make “Ham Sandwich”/ }))

    await waitFor(() => expect(assignSlotMock).toHaveBeenCalledTimes(1))
    expect(invokeMock).toHaveBeenCalledWith('create-recipe-from-suggestion', {
      body: { name: 'Ham Sandwich', mealTypes: ['Breakfast'] },
    })
    expect(mealForRecipeMock).toHaveBeenCalledWith('r-ham')
    expect(assignSlotMock).toHaveBeenCalledWith(
      expect.objectContaining({ planId: 'plan-1', dayIndex: 0, slotName: 'Breakfast', mealId: 'meal-new' }),
    )
  })

  it('does not offer to make a meal that is already a recipe', async () => {
    const search = await openBreakfastPicker()

    fireEvent.change(search, { target: { value: 'avocado toast' } })

    expect(screen.queryByRole('button', { name: /^Make “/ })).toBeNull()
  })

  it('says so and leaves the slot alone when the meal could not be made', async () => {
    invokeMock.mockResolvedValue({ data: { success: false, error: 'AI generation failed' }, error: null })
    const search = await openBreakfastPicker()

    fireEvent.change(search, { target: { value: 'ham sandwich' } })
    fireEvent.click(screen.getByRole('button', { name: /Make “Ham Sandwich”/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('could not be made')
    expect(assignSlotMock).not.toHaveBeenCalled()
  })
})
