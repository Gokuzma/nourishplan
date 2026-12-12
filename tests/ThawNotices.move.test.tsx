import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const calls: { op: string; table: string; payload?: unknown; id?: string }[] = []

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({ in: () => Promise.resolve({ data: [
        { recipe_id: 'r-salmon', ingredient_type: 'food', ingredient_id: null, ingredient_name: 'salmon fillets', quantity_grams: 350 },
      ], error: null }) }),
      update: (payload: unknown) => ({ eq: (_col: string, id: string) => { calls.push({ op: 'update', table, payload, id }); return Promise.resolve({ error: null }) } }),
      insert: (payload: unknown) => { calls.push({ op: 'insert', table, payload }); return Promise.resolve({ error: null }) },
    }),
  },
}))

const salmon = {
  id: 'inv-salmon', household_id: 'h1', added_by: 'u1', food_id: null, food_name: 'Salmon Fillets', brand: 'SeaQuest',
  quantity_remaining: 700, unit: 'g', unit_size: null, unit_size_unit: null, storage_location: 'freezer',
  removed_at: null, is_leftover: false, purchase_price: 14, serving_micronutrients: {},
  created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
}

vi.mock('../src/hooks/useInventory', () => ({ useInventoryItems: () => ({ data: [salmon] }) }))
vi.mock('../src/hooks/useIngredientSwaps', () => ({ useIngredientSwaps: () => ({ data: [] }) }))
vi.mock('../src/hooks/useAuth', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } } }) }))
vi.mock('../src/hooks/useHousehold', () => ({ useHousehold: () => ({ data: { household_id: 'h1' } }) }))
vi.mock('../src/hooks/useDoneMarks', () => ({ useDoneMarks: () => ({ keys: [], markDone: () => Promise.resolve(false) }) }))
vi.mock('../src/utils/systemNote', () => ({ postSystemNote: () => Promise.resolve() }))

import { ThawNotices } from '../src/components/plan/ThawNotices'

const slots = [{
  id: 's1', day_index: 1, slot_name: 'Dinner', meal_id: 'm1', fill_source: null, leftover_of_day: null,
  meals: { name: 'Maple Salmon', meal_items: [{ item_type: 'recipe', item_id: 'r-salmon' }] },
}] as never

function renderNotices() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ThawNotices slots={slots} planId="p1" weekStart="2026-12-07" dayIndex={0} isToday />
    </QueryClientProvider>,
  )
}

describe('ThawNotices: moving what was taken out to the fridge', () => {
  beforeEach(() => { calls.length = 0; localStorage.clear() })

  it('asks after Done, and moving the amount needed splits the bag', async () => {
    renderNotices()
    fireEvent.click(await screen.findByRole('button', { name: /is taken out/ }))
    expect(screen.getByTestId('thaw-move-ask')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Move 350 g' }))
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[0]).toMatchObject({ op: 'insert', payload: { food_name: 'Salmon Fillets', quantity_remaining: 350, storage_location: 'fridge', purchase_price: 7 } })
    expect(calls[0].payload).not.toHaveProperty('id')
    expect(calls[1]).toMatchObject({ op: 'update', id: 'inv-salmon', payload: { quantity_remaining: 350, purchase_price: 7 } })
    await waitFor(() => expect(screen.queryByTestId('thaw-notices')).not.toBeInTheDocument())
  })

  it('moves the whole item, or leaves the stock alone', async () => {
    renderNotices()
    fireEvent.click(await screen.findByRole('button', { name: /is taken out/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Move all of it' }))
    await waitFor(() => expect(calls).toEqual([{ op: 'update', table: 'inventory_items', payload: { storage_location: 'fridge' }, id: 'inv-salmon' }]))
  })

  it('"Leave it" changes nothing in the stock', async () => {
    renderNotices()
    fireEvent.click(await screen.findByRole('button', { name: /is taken out/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Leave it' }))
    await waitFor(() => expect(screen.queryByTestId('thaw-notices')).not.toBeInTheDocument())
    expect(calls).toEqual([])
  })
})
