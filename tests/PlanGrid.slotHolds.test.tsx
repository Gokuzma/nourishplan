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

const holdSlotMock = vi.fn().mockResolvedValue(undefined)
const clearSlotMock = vi.fn()

// Week of Monday 2026-04-06. Monday lunch is planned; Monday snacks are left open.
const SLOTS = [
  {
    id: 'slot-lunch', plan_id: 'plan-1', day_index: 0, slot_name: 'Lunch', slot_order: 1, meal_id: 'meal-chili',
    is_override: false, is_locked: false, generation_rationale: null, fill_source: null, fill_note: null, extra_portions: 0,
    packed_source: null, packed_for: null, packed_note: null, is_placeholder: false, leftover_of_day: null, leftover_of_slot: null,
    created_at: '', meals: { id: 'meal-chili', name: 'Chili', meal_items: [] },
  },
  {
    id: 'slot-snacks', plan_id: 'plan-1', day_index: 0, slot_name: 'Snacks', slot_order: 3, meal_id: null,
    is_override: true, is_locked: true, generation_rationale: null, fill_source: null, fill_note: null, extra_portions: 0,
    packed_source: null, packed_for: null, packed_note: null, is_placeholder: true, leftover_of_day: null, leftover_of_slot: null,
    created_at: '', meals: null,
  },
]

vi.mock('../src/hooks/useMealPlan', () => ({
  useMealPlanSlots: vi.fn(() => ({ data: SLOTS, isPending: false, isError: false })),
  useSwapSlots: () => ({ mutate: () => {}, mutateAsync: () => Promise.resolve(), isPending: false }),
  useMoveSlot: () => ({ mutate: () => {}, mutateAsync: () => Promise.resolve(), isPending: false }),
  useAssignSlot: vi.fn(() => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false })),
  useClearSlot: vi.fn(() => ({ mutate: clearSlotMock, mutateAsync: clearSlotMock })),
  useToggleLock: vi.fn(() => ({ mutate: vi.fn() })),
  useLockWeek: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useHoldSlot: vi.fn(() => ({ mutateAsync: holdSlotMock })),
}))

vi.mock('../src/hooks/useLastWeekMeals', () => ({
  useLastWeekMeals: vi.fn((_household: string, _week: string, wanted: boolean) => ({
    data: wanted ? { weekStart: '2026-03-30', slots: [{
      day_index: 6, slot_name: 'Dinner', meal_id: 'meal-sliders', fill_source: null, is_placeholder: false, leftover_of_day: null, leftover_of_slot: null,
      meals: { name: 'Beef Sliders', meal_items: [{ item_type: 'recipe', item_id: 'r-sliders' }] },
    }] } : undefined,
  })),
}))

vi.mock('../src/hooks/useMeals', () => ({
  useMeals: vi.fn(() => ({ data: [], isPending: false, isError: false })),
  useGetOrCreateMealForRecipe: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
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
  useNutritionGaps: vi.fn(() => ({
    gaps: [],
    hasGeneration: false,
    latestGeneration: null,
    targetsBySlotId: new Map([['slot-snacks', [
      { memberId: 'user-1', memberName: 'Stacy', calories: 210, protein: 12, carbs: 25, fat: 7 },
      { memberId: 'kid-1', memberName: 'Kid', calories: 140, protein: 5, carbs: 18, fat: 5 },
    ]]]),
  })),
}))

vi.mock('../src/hooks/useSchedule', () => ({
  useHouseholdSchedules: vi.fn(() => ({ data: [], isPending: false, isError: false })),
  useScheduleExceptions: vi.fn(() => ({ data: [], isPending: false, isError: false })),
}))

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    functions: { invoke: vi.fn() },
  },
}))

vi.mock('../src/components/plan/SwapSuggestions', () => ({
  SwapSuggestions: ({ mealId, slotId }: { mealId: string; slotId?: string }) =>
    React.createElement('div', { 'data-testid': 'swap-suggestions' }, `${mealId}|${slotId}`),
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

async function renderGrid() {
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
          weekStartDay: 1,
          memberTarget: null,
          householdId: 'hh-1',
          currentUserId: 'user-1',
        }),
      ),
    ),
  )
}

describe('PlanGrid meal picker: slots held by hand', () => {
  beforeEach(() => {
    holdSlotMock.mockClear()
    clearSlotMock.mockClear()
  })

  it('leaves a slot open to decide on the day', async () => {
    await renderGrid()
    fireEvent.click(screen.getAllByLabelText('Add meal to Dinner')[0])
    fireEvent.click(screen.getByRole('button', { name: /^Decide on the day/ }))

    await waitFor(() => expect(holdSlotMock).toHaveBeenCalledTimes(1))
    expect(holdSlotMock).toHaveBeenCalledWith({
      planId: 'plan-1', dayIndex: 0, slotName: 'Dinner', slotOrder: 2, hold: { kind: 'open' },
    })
  })

  it('makes a dinner the leftovers of that day’s lunch', async () => {
    await renderGrid()
    fireEvent.click(screen.getAllByLabelText('Add meal to Dinner')[0])
    fireEvent.click(screen.getByRole('button', { name: /^Leftovers from an earlier meal/ }))
    fireEvent.click(screen.getByRole('button', { name: /Mon lunch.*Chili/ }))

    await waitFor(() => expect(holdSlotMock).toHaveBeenCalledTimes(1))
    expect(holdSlotMock).toHaveBeenCalledWith({
      planId: 'plan-1',
      dayIndex: 0,
      slotName: 'Dinner',
      slotOrder: 2,
      hold: { kind: 'leftover', sourceDayIndex: 0, sourceSlotName: 'Lunch', sourceMealId: 'meal-chili', note: 'from Mon lunch' },
    })
  })

  it('makes a lunch the leftovers of last week’s Sunday dinner', async () => {
    await renderGrid()
    fireEvent.click(screen.getAllByLabelText('Add meal to Dinner')[0])
    fireEvent.click(screen.getByRole('button', { name: /^Leftovers from an earlier meal/ }))
    fireEvent.click(screen.getByRole('button', { name: /Sun dinner, last week.*Beef Sliders · already cooked, nothing to buy/ }))

    await waitFor(() => expect(holdSlotMock).toHaveBeenCalledTimes(1))
    expect(holdSlotMock).toHaveBeenCalledWith({
      planId: 'plan-1', dayIndex: 0, slotName: 'Dinner', slotOrder: 2,
      hold: { kind: 'last_week', cookedOn: '2026-04-05', mealId: 'meal-sliders', note: "from last week's Sun dinner" },
    })
  })

  it('offers no leftovers where no earlier meal could provide them', async () => {
    await renderGrid()
    fireEvent.click(screen.getAllByLabelText('Add meal to Breakfast')[0])

    expect(screen.getByRole('button', { name: /^Decide on the day/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Leftovers from an earlier meal/ })).toBeNull()
  })

  it('shows an open slot with what the meal should provide, and clears it', async () => {
    await renderGrid()
    const card = screen.getAllByTestId('open-slot')[0]

    expect(card).toHaveTextContent('Snacks · Decide on the day')
    expect(card).toHaveTextContent('Aim for about 210 kcal · 12 g protein · 25 g carbs · 7 g fat (you)')
    expect(card).not.toHaveTextContent('Kid:')
    fireEvent.click(screen.getAllByRole('button', { name: 'Show everyone' })[0])
    expect(card).toHaveTextContent('Kid: 140 kcal')

    fireEvent.click(screen.getAllByLabelText('Clear Snacks')[0])
    expect(clearSlotMock).toHaveBeenCalledWith({ slotId: 'slot-snacks', planId: 'plan-1' })
  })

  it('suggests alternatives when changing a planned meal', async () => {
    await renderGrid()
    fireEvent.click(screen.getAllByLabelText('More actions for Lunch')[0])
    fireEvent.click(screen.getAllByRole('menuitem', { name: 'Change meal' })[0])
    const suggest = screen.getByTestId('suggest-alternatives')
    expect(suggest).toHaveTextContent('close to Chili')
    expect(screen.queryByTestId('swap-suggestions')).toBeNull()
    fireEvent.click(suggest)
    expect(screen.getByTestId('swap-suggestions')).toHaveTextContent('meal-chili|slot-lunch')
  })

  it('suggests for an empty snack', async () => {
    await renderGrid()
    fireEvent.click(screen.getAllByLabelText('Add meal to Snacks')[0])
    fireEvent.click(screen.getByTestId('suggest-alternatives'))
    expect(screen.getByTestId('swap-suggestions')).toBeInTheDocument()
  })

  it('offers no alternatives for an empty meal', async () => {
    await renderGrid()
    fireEvent.click(screen.getAllByLabelText('Add meal to Dinner')[0])
    expect(screen.queryByTestId('suggest-alternatives')).toBeNull()
  })
})

describe('PlanGrid meal picker: a save that is slow or fails', () => {
  beforeEach(() => {
    holdSlotMock.mockReset().mockResolvedValue(undefined)
  })

  async function openPickerAndHold() {
    await renderGrid()
    fireEvent.click(screen.getAllByLabelText('Add meal to Dinner')[0])
    fireEvent.click(screen.getByRole('button', { name: /^Decide on the day/ }))
  }

  it('says it is saving, then says so when it could not be saved, and can be tapped again', async () => {
    let fail: (error: Error) => void = () => {}
    holdSlotMock.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
    await openPickerAndHold()
    expect(await screen.findByText('Saving…')).toBeInTheDocument()
    fail(new Error('canceling statement due to statement timeout'))
    expect(await screen.findByText(/could not be saved/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Decide on the day/ }))
    await waitFor(() => expect(screen.queryByText(/Choose a Meal/)).not.toBeInTheDocument())
    expect(holdSlotMock).toHaveBeenCalledTimes(2)
  })
})
