import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { SlotSide } from '../src/hooks/useSlotSides'
import type { SlotWithMeal } from '../src/hooks/useMealPlan'

const db = vi.hoisted(() => ({ sides: [] as Record<string, unknown>[], inserted: [] as Record<string, unknown>[], updated: [] as [string, Record<string, unknown>][] }))

vi.mock('../src/lib/supabase', () => ({
  supabase: { from: () => ({
    insert: async (row: Record<string, unknown>) => { db.inserted.push(row); return { error: null } },
    update: (row: Record<string, unknown>) => ({ eq: async (_: string, id: string) => { db.updated.push([id, row]); return { error: null } } }),
  }) },
}))
vi.mock('../src/hooks/useAuth', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }))
vi.mock('../src/hooks/useHousehold', () => ({ useHousehold: () => ({ data: { household_id: 'h1' } }) }))
vi.mock('../src/hooks/useInventory', () => ({ useInventoryItems: () => ({ data: [] }) }))
vi.mock('../src/hooks/useSlotSides', () => ({
  useSlotSides: () => ({ data: db.sides }),
  usePortionShares: () => new Map(),
  sidePeople: (side: { not_for?: string[] }, ids: string[]) => ids.filter(id => !(side.not_for ?? []).includes(id)).length,
}))

import { SideName } from '../src/components/plan/SideAmount'
import { WeekSidesContext } from '../src/components/plan/weekSides'

const tue = { id: 'tue', plan_id: 'p1', day_index: 1, slot_name: 'Dinner', description: 'Perogies', calories: 200, protein_g: 5, carbs_g: 30, fat_g: 4, recipe_id: null, inventory_item_id: 'perogies', servings_each: 1, not_for: [], by_share: false, make_on_day: null } as SlotSide
const slot = (id: string, day_index: number, extra = {}) => ({ id, plan_id: 'p1', day_index, slot_name: 'Dinner', meal_id: 'borscht', leftover_of_day: null, leftover_of_slot: null, meals: { name: 'Borscht', meal_items: [] }, ...extra }) as unknown as SlotWithMeal
const slots = [slot('s1', 1), slot('s2', 2, { leftover_of_day: 1, leftover_of_slot: 'Dinner' })]

function show(side: SlotSide) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <WeekSidesContext.Provider value={{ planId: 'p1', weekStart: '2026-12-21', slots, eaterIdsBySlotId: new Map([['s1', ['a', 'b', 'c']], ['s2', ['a', 'b']]]) }}>
        <SideName side={side} eaterIds={side.id === 'tue' ? ['a', 'b', 'c'] : ['a', 'b']} />
      </WeekSidesContext.Provider>
    </QueryClientProvider>,
  )
}
const open = () => fireEvent.click(screen.getByRole('button', { name: 'View Perogies' }))

describe('cooking a side with tonight’s', () => {
  beforeEach(() => { db.sides = [tue]; db.inserted = []; db.updated = [] })

  it('puts tonight’s side on tomorrow’s leftovers, cooked tonight', async () => {
    show(tue); open()
    fireEvent.click(screen.getByRole('checkbox', { name: /Cook Wednesday dinner's too, to have with the Borscht/ }))
    await waitFor(() => expect(db.inserted).toHaveLength(1))
    expect(db.inserted[0]).toMatchObject({ household_id: 'h1', plan_id: 'p1', day_index: 2, slot_name: 'Dinner', inventory_item_id: 'perogies', servings_each: 1, make_on_day: 1 })
  })

  it('says how much to cook in all, and unticks to cook tomorrow’s fresh', async () => {
    const wed = { ...tue, id: 'wed', day_index: 2, make_on_day: 1 }
    db.sides = [tue, wed]
    show(tue)
    expect(screen.getByTestId('side-together').textContent).toBe(" · cook 5 servings, Wednesday's too")
    open()
    const tick = screen.getByRole('checkbox', { name: /Cook Wednesday dinner's too/ })
    expect((tick as HTMLInputElement).checked).toBe(true)
    fireEvent.click(tick)
    await waitFor(() => expect(db.updated).toEqual([['wed', { make_on_day: null }]]))
  })

  it('says tomorrow’s are leftovers, and offers a fresh one to be cooked with tonight’s', async () => {
    const wed = { ...tue, id: 'wed', day_index: 2, make_on_day: 1 }
    db.sides = [tue, wed]
    show(wed)
    expect(screen.getByTestId('side-together').textContent).toBe(' · leftovers from Tuesday')
  })

  it('ticks tomorrow’s own side to be cooked with tonight’s', async () => {
    const wed = { ...tue, id: 'wed', day_index: 2 }
    db.sides = [tue, wed]
    show(wed); open()
    fireEvent.click(screen.getByRole('checkbox', { name: /Cooked with Tuesday dinner's/ }))
    await waitFor(() => expect(db.updated).toEqual([['wed', { make_on_day: 1 }]]))
  })
})
