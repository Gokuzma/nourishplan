import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const { store, mutate, splitMutate } = vi.hoisted(() => {
  const store = { items: [] as Record<string, unknown>[] }
  const mutate = vi.fn((...call: unknown[]) => {
    const [args, options] = call as [{ id: string; updates: Record<string, unknown> }, { onSuccess?: () => void } | undefined]
    // The save goes through and the list comes back with the new amount
    store.items = store.items.map(item => (item.id === args.id ? { ...item, ...args.updates } : item))
    options?.onSuccess?.()
  })
  const splitMutate = vi.fn()
  return { store, mutate, splitMutate }
})
vi.mock('../src/hooks/useInventory', () => ({
  useInventoryItems: () => ({ data: store.items, isLoading: false }),
  useUpdateInventoryItem: () => ({ mutate, isPending: false }),
  useRemoveInventoryItem: () => ({ mutate: vi.fn(), isPending: false }),
  useSplitInventoryItem: () => ({ mutate: splitMutate, isPending: false }),
}))
vi.mock('../src/hooks/useDoneMarks', () => ({ useDoneMarks: () => ({ keys: [], markDone: vi.fn(), loaded: true }) }))
vi.mock('../src/components/inventory/AddInventoryItemModal', () => ({ AddInventoryItemModal: () => null }))

import { StockCheckPage } from '../src/pages/StockCheckPage'

const item = (over: Record<string, unknown>) => ({
  id: 'a', food_name: 'Jam', brand: null, unit: 'units', unit_size: null, unit_size_unit: null,
  quantity_remaining: 2, storage_location: 'fridge', ...over,
})

function renderIt(where = 'fridge') {
  return render(<MemoryRouter initialEntries={[`/inventory/check?where=${where}`]}><StockCheckPage /></MemoryRouter>)
}

describe('StockCheckPage: changing a row again after saving it', () => {
  beforeEach(() => { mutate.mockClear() })

  it('saves the second change too, and does not call it saved until then', () => {
    store.items = [item({})]
    const view = renderIt()
    fireEvent.click(screen.getByRole('button', { name: 'One fewer unopened Jam' }))
    fireEvent.click(screen.getByTestId('stock-check-save'))
    expect(mutate.mock.calls[0][0].updates.quantity_remaining).toBe(1)
    view.rerender(<MemoryRouter initialEntries={['/inventory/check?where=fridge']}><StockCheckPage /></MemoryRouter>)
    expect(screen.getByText('SAVED ✓')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'One more unopened Jam' }))
    expect(screen.queryByText('SAVED ✓')).toBeNull()
    fireEvent.click(screen.getByTestId('stock-check-save'))
    expect(mutate.mock.calls[1][0].updates.quantity_remaining).toBe(2)
  })

  it('keeps the share buttons as shares of what was there at the start', () => {
    store.items = [item({ food_name: 'Rice', unit: 'g', quantity_remaining: 500 })]
    const view = renderIt()
    fireEvent.click(screen.getByRole('button', { name: '1/2' }))
    fireEvent.click(screen.getByTestId('stock-check-save'))
    expect(mutate.mock.calls[0][0].updates.quantity_remaining).toBe(250)
    view.rerender(<MemoryRouter initialEntries={['/inventory/check?where=fridge']}><StockCheckPage /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: '3/4' }))
    fireEvent.click(screen.getByTestId('stock-check-save'))
    expect(mutate.mock.calls[1][0].updates.quantity_remaining).toBe(375)
  })
})

describe('StockCheckPage: moving something to another place', () => {
  beforeEach(() => { mutate.mockClear(); splitMutate.mockClear() })

  it('moves all of it', () => {
    store.items = [item({ food_name: 'Salsa', storage_location: 'pantry', quantity_remaining: 1 })]
    renderIt('pantry')
    fireEvent.change(screen.getByTestId('stock-check-move'), { target: { value: 'all:fridge' } })
    expect(mutate.mock.calls[0][0]).toEqual({ id: 'a', updates: { storage_location: 'fridge', quantity_remaining: 1 } })
    expect(screen.getByTestId('stock-check-moved').textContent).toContain('Salsa → Fridge')
  })

  it('moves only the opened one of several, leaving the full ones', () => {
    store.items = [item({ food_name: 'Salsa', storage_location: 'pantry', quantity_remaining: 1.95, is_opened: true })]
    renderIt('pantry')
    expect(screen.getByRole('option', { name: 'The opened one to Fridge' })).toBeTruthy()
    fireEvent.change(screen.getByTestId('stock-check-move'), { target: { value: 'opened:fridge' } })
    const { part, rest } = splitMutate.mock.calls[0][0]
    expect(part).toEqual({ storage_location: 'fridge', quantity_remaining: 0.95, is_opened: true })
    expect(rest).toEqual({ quantity_remaining: 1, is_opened: false })
  })

  it('offers no opened-one move when there is only one', () => {
    store.items = [item({ food_name: 'Salsa', quantity_remaining: 0.5 })]
    renderIt()
    expect(screen.queryByRole('option', { name: /opened one/ })).toBeNull()
  })
})

