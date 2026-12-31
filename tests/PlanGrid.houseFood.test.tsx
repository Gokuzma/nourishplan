import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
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

const assignInventoryItemMock = vi.fn().mockResolvedValue(undefined)

// What is in the house on 2026-04-06: two snacks, a frozen dinner, and things that cannot go on a slot
function item(id: string, food_name: string, overrides: Record<string, unknown>) {
  return {
    id, food_name, quantity_remaining: 1, unit: 'units', storage_location: 'pantry', is_leftover: false, expires_at: null,
    removed_at: null, eat_as_is: false, is_ready_meal: false, ready_meal_slots: null, serving_grams: null, servings_per_unit: null,
    serving_calories: null, serving_protein_g: null, serving_carbs_g: null, serving_fat_g: null, ...overrides,
  }
}
const INVENTORY = [
  item('inv-pizza', 'Frozen Pizza', { is_ready_meal: true, ready_meal_slots: ['Lunch', 'Dinner'], quantity_remaining: 2, storage_location: 'freezer' }),
  item('inv-crackers', 'Rice Crackers', { eat_as_is: true, quantity_remaining: 12 }),
  item('inv-bar', 'Protein Bar', { eat_as_is: true, quantity_remaining: 5 }),
  item('inv-flour', 'Flour', { quantity_remaining: 2, unit: 'kg' }),
  item('inv-old', 'Old Granola Bar', { eat_as_is: true, expires_at: '2020-01-01' }),
]

vi.mock('../src/hooks/useInventory', () => ({
  useInventoryItems: vi.fn(() => ({ data: INVENTORY, isPending: false, isError: false })),
}))

vi.mock('../src/hooks/useAssignInventoryItem', () => ({
  useAssignInventoryItem: vi.fn(() => ({ mutateAsync: assignInventoryItemMock, isPending: false })),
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

describe('PlanGrid meal picker: food from the house', () => {
  beforeEach(() => {
    assignInventoryItemMock.mockClear()
  })

  function houseRows(): string[] {
    return within(screen.getByTestId('house-foods')).getAllByRole('button').map(button => button.textContent ?? '')
  }

  it('lists snacks first for a Snacks slot, each with what is left', async () => {
    await renderGrid()
    fireEvent.click(screen.getAllByLabelText('Add meal to Snacks')[0])

    expect(screen.getByTestId('house-foods')).toHaveTextContent('From the house')
    expect(houseRows()).toEqual(['Rice Crackers12 left', 'Protein Bar5 left', 'Frozen Pizza2 left'])
  })

  it('lists ready meals for the slot first for another slot, and still shows the recipes', async () => {
    await renderGrid()
    fireEvent.click(screen.getAllByLabelText('Add meal to Dinner')[0])

    expect(houseRows()).toEqual(['Frozen Pizza2 left', 'Rice Crackers12 left', 'Protein Bar5 left'])
    expect(screen.getByRole('button', { name: /Avocado Toast/ })).toBeInTheDocument()
  })

  it('is searched with the recipes, and stays when no recipe matches', async () => {
    await renderGrid()
    fireEvent.click(screen.getAllByLabelText('Add meal to Dinner')[0])
    fireEvent.change(screen.getByPlaceholderText('Search recipes, or type a new meal…'), { target: { value: 'protein' } })

    expect(houseRows()).toEqual(['Protein Bar5 left'])
    expect(screen.getByText(/No recipes match/)).toBeInTheDocument()
  })

  it('takes last week’s meal from its pack in the inventory when there is one', async () => {
    INVENTORY.push(item('inv-patties', 'Beef Slider Patties', { is_leftover: true, leftover_from_recipe_id: 'r-sliders', quantity_remaining: 14, storage_location: 'freezer' }))
    await renderGrid()
    fireEvent.click(screen.getAllByLabelText('Add meal to Dinner')[0])
    fireEvent.click(screen.getByRole('button', { name: /^Leftovers from an earlier meal/ }))
    fireEvent.click(screen.getByRole('button', { name: /Sun dinner, last week.*Beef Slider Patties · 14 left, comes out of the inventory/ }))
    INVENTORY.pop()

    await waitFor(() => expect(assignInventoryItemMock).toHaveBeenCalledTimes(1))
    expect(assignInventoryItemMock).toHaveBeenCalledWith(expect.objectContaining({ slotName: 'Dinner', inventoryItemId: 'inv-patties' }))
    expect(holdSlotMock).not.toHaveBeenCalled()
  })

  it('puts the chosen food on the slot', async () => {
    await renderGrid()
    fireEvent.click(screen.getAllByLabelText('Add meal to Dinner')[0])
    fireEvent.click(screen.getByRole('button', { name: /Rice Crackers/ }))

    await waitFor(() => expect(assignInventoryItemMock).toHaveBeenCalledTimes(1))
    expect(assignInventoryItemMock).toHaveBeenCalledWith({
      planId: 'plan-1', dayIndex: 0, slotName: 'Dinner', slotOrder: 2, inventoryItemId: 'inv-crackers', isOverride: false,
    })
    await waitFor(() => expect(screen.queryByTestId('house-foods')).toBeNull())
  })
})
