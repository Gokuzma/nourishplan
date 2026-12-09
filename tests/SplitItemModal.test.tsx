import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SplitItemModal } from '../src/components/inventory/SplitItemModal'
import type { InventoryItem } from '../src/types/database'

const inserted: Record<string, unknown>[][] = []
const priceInserts: unknown[] = []
vi.mock('../src/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      insert: (rows: Record<string, unknown>[] | Record<string, unknown>) => {
        if (table === 'inventory_items') inserted.push(rows as Record<string, unknown>[])
        else priceInserts.push(rows)
        return Promise.resolve({ error: null })
      },
      update: () => ({ eq: () => Promise.resolve({ error: null }) }),
      select: () => ({ eq: () => ({ ilike: () => ({ limit: () => Promise.resolve({ data: [{ id: 'p1', food_name: 'Chicken Breast', store: 'Costco', created_at: '', updated_at: '' }] }) }) }) }),
    }),
  },
}))
vi.mock('../src/hooks/useAuth', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } } }) }))
vi.mock('../src/hooks/useHousehold', () => ({ useHousehold: () => ({ data: { household_id: 'h1' } }) }))

const chicken = {
  id: 'c1', food_name: 'Chicken Breast', quantity_remaining: 1.2, unit: 'kg', storage_location: 'fridge',
  purchase_price: 18, serving_grams: 113, serving_calories: 130, serving_protein_g: 26, is_opened: false,
} as unknown as InventoryItem

function renderSplit() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SplitItemModal item={chicken} onClose={() => {}} />
    </QueryClientProvider>,
  )
}

describe('SplitItemModal', () => {
  it('splits into two portions of the same food, each in its own place, keeping its nutrition and price', async () => {
    renderSplit()
    expect(screen.getByLabelText('Name of part 1')).toHaveValue('Chicken Breast')
    fireEvent.change(screen.getByLabelText('Where part 2 goes'), { target: { value: 'freezer' } })
    fireEvent.click(screen.getByRole('button', { name: 'Split into 2' }))

    await waitFor(() => expect(inserted).toHaveLength(1))
    const rows = inserted[0]
    expect(rows.map(row => row.storage_location)).toEqual(['fridge', 'freezer'])
    expect(rows.map(row => row.quantity_remaining)).toEqual([0.6, 0.6])
    expect(rows[1].serving_calories).toBe(130)
    // Same name: the pack's own price already covers it
    expect(priceInserts).toHaveLength(0)
  })

  it('skips a part left at 0', () => {
    renderSplit()
    fireEvent.click(screen.getByRole('button', { name: '+ another part' }))
    fireEvent.change(screen.getByLabelText('Amount of part 3'), { target: { value: '0' } })
    expect(screen.getByRole('button', { name: 'Split into 2' })).toBeEnabled()
  })
})
