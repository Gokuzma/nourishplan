import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('../src/contexts/AuthContext', () => ({
  useAuth: vi.fn().mockReturnValue({ session: { user: { id: 'user-1' } }, loading: false, signOut: vi.fn() }),
}))

// Two adults and a child; one adult is away for Monday's snack
vi.mock('../src/hooks/useHousehold', () => ({
  useHousehold: vi.fn(() => ({ data: { household_id: 'hh-1', role: 'admin' } })),
  useHouseholdMembers: vi.fn(() => ({ data: [{ user_id: 'user-1' }, { user_id: 'user-2' }] })),
  useMemberProfiles: vi.fn(() => ({ data: [{ id: 'kid-1', is_child: true }] })),
}))

vi.mock('../src/hooks/useSchedule', () => ({
  useHouseholdSchedules: vi.fn(() => ({
    data: [{ member_user_id: 'user-2', member_profile_id: null, day_of_week: 1, slot_name: 'Snack', status: 'away' }],
  })),
  useScheduleExceptions: vi.fn(() => ({ data: [] })),
}))

interface Call { table: string; op: string; payload?: unknown; options?: unknown; filters: unknown[][] }
const calls: Call[] = []
let inventoryRow: Record<string, unknown> | null = null
let existingMealItems: { meal_id: string }[] = []

function resultOf(call: Call) {
  if (call.table === 'inventory_items') return { data: inventoryRow, error: null }
  if (call.table === 'meal_items' && call.op === 'select') return { data: existingMealItems, error: null }
  if (call.table === 'meals' && call.op === 'insert') return { data: { id: 'meal-new' }, error: null }
  return { data: null, error: null }
}

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const call: Call = { table, op: '', filters: [] }
      calls.push(call)
      const start = (op: string) => (payload?: unknown, options?: unknown) => {
        if (!call.op) Object.assign(call, { op, payload, options })
        return builder
      }
      const filter = (name: string) => (...args: unknown[]) => {
        call.filters.push([name, ...args])
        return builder
      }
      const builder: Record<string, unknown> = {
        select: start('select'),
        insert: start('insert'),
        upsert: start('upsert'),
        delete: start('delete'),
        eq: filter('eq'),
        is: filter('is'),
        limit: filter('limit'),
        single: () => Promise.resolve(resultOf(call)),
        maybeSingle: () => Promise.resolve(resultOf(call)),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(resultOf(call)).then(resolve),
      }
      return builder
    },
  },
}))

const CRACKERS = {
  id: 'inv-crackers', food_name: 'Rice Crackers', quantity_remaining: 12, unit: 'units', storage_location: 'pantry',
  is_leftover: false, expires_at: null, removed_at: null, eat_as_is: true, is_ready_meal: false, ready_meal_slots: null,
  serving_grams: null, servings_per_unit: null, serving_calories: 120, serving_protein_g: 2, serving_carbs_g: 24, serving_fat_g: 1.5,
}

// Week of Monday 2026-04-06
async function assign() {
  const { useAssignInventoryItem } = await import('../src/hooks/useAssignInventoryItem')
  const queryClient = new QueryClient()
  const { result } = renderHook(() => useAssignInventoryItem('2026-04-06'), {
    wrapper: ({ children }: { children: React.ReactNode }) => React.createElement(QueryClientProvider, { client: queryClient }, children),
  })
  return result.current.mutateAsync({
    planId: 'plan-1', dayIndex: 0, slotName: 'Snacks', slotOrder: 3, inventoryItemId: 'inv-crackers', isOverride: true,
  })
}

describe('useAssignInventoryItem', () => {
  beforeEach(() => {
    calls.length = 0
    inventoryRow = CRACKERS
    existingMealItems = []
  })

  it('writes what the planner writes for a ready meal: the meal, its one item, and the slot', async () => {
    await assign()

    const mealInsert = calls.find(call => call.table === 'meals' && call.op === 'insert')
    expect(mealInsert?.payload).toEqual({ household_id: 'hh-1', name: 'Rice Crackers', created_by: 'user-1' })

    const itemCalls = calls.filter(call => call.table === 'meal_items')
    expect(itemCalls.map(call => call.op)).toEqual(['select', 'delete', 'insert'])
    expect(itemCalls[0].filters).toContainEqual(['eq', 'item_id', 'ready:inv-crackers'])
    expect(itemCalls[0].filters).toContainEqual(['eq', 'meals.household_id', 'hh-1'])
    expect(itemCalls[1].filters).toEqual([['eq', 'meal_id', 'meal-new']])
    expect(itemCalls[2].payload).toEqual({
      meal_id: 'meal-new', item_type: 'food', item_id: 'ready:inv-crackers', item_name: 'Rice Crackers', quantity_grams: 100,
      calories_per_100g: 120, protein_per_100g: 2, carbs_per_100g: 24, fat_per_100g: 1.5, sort_order: 0,
    })

    const slotUpsert = calls.find(call => call.table === 'meal_plan_slots')
    expect(slotUpsert?.op).toBe('upsert')
    expect(slotUpsert?.options).toEqual({ onConflict: 'plan_id,day_index,slot_name' })
    // One adult and the child are home for Monday's snack: 2 of the 12 in the pantry
    expect(slotUpsert?.payload).toEqual({
      plan_id: 'plan-1', day_index: 0, slot_name: 'Snacks', slot_order: 3, meal_id: 'meal-new', is_override: true,
      generation_rationale: null, fill_source: 'ready_meal', fill_note: 'Pantry · uses 2 of 12',
      extra_portions: 0, freezer_portions: 0, packed_source: null, packed_for: null, packed_note: null,
      is_placeholder: false, leftover_of_day: null, leftover_of_slot: null,
    })
  })

  it('uses the meal the item already has, and does not change the inventory', async () => {
    existingMealItems = [{ meal_id: 'meal-old' }]
    await assign()

    expect(calls.some(call => call.table === 'meals')).toBe(false)
    expect((calls.find(call => call.table === 'meal_items' && call.op === 'insert')?.payload as { meal_id: string }).meal_id).toBe('meal-old')
    expect((calls.find(call => call.table === 'meal_plan_slots')?.payload as { meal_id: string }).meal_id).toBe('meal-old')
    expect(calls.filter(call => call.table === 'inventory_items').map(call => call.op)).toEqual(['select'])
  })

  it('fails without touching the plan when the item is gone or used up', async () => {
    inventoryRow = null
    await expect(assign()).rejects.toThrow('That is no longer in the house')
    inventoryRow = { ...CRACKERS, quantity_remaining: 0 }
    await expect(assign()).rejects.toThrow('That is no longer in the house')

    expect(calls.some(call => call.table === 'meals' || call.table === 'meal_items' || call.table === 'meal_plan_slots')).toBe(false)
  })
})
