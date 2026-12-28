import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const { goneBefore, store, mutate, splitMutate, rack, setOnHand, addJars, addToList, removeStock, takeOff, groceries } = vi.hoisted(() => {
  const store = { items: [] as Record<string, unknown>[] }
  const mutate = vi.fn((...call: unknown[]) => {
    const [args, options] = call as [{ id: string; updates: Record<string, unknown> }, { onSuccess?: () => void } | undefined]
    // The save goes through and the list comes back with the new amount
    store.items = store.items.map(item => (item.id === args.id ? { ...item, ...args.updates } : item))
    options?.onSuccess?.()
  })
  const splitMutate = vi.fn()
  const rack = { jars: [] as { id: string; name: string; on_hand: boolean }[] }
  const setOnHand = vi.fn()
  const addJars = vi.fn()
  const addToList = vi.fn()
  const removeStock = vi.fn()
  const takeOff = vi.fn()
  const goneBefore = { items: [] as Record<string, unknown>[] }
  const groceries = { items: [] as { id: string; food_name: string; is_checked: boolean }[] }
  return { goneBefore, store, mutate, splitMutate, rack, setOnHand, addJars, addToList, removeStock, takeOff, groceries }
})
vi.mock('../src/hooks/useInventory', () => ({
  useInventoryItems: () => ({ data: store.items, isLoading: false }),
  useUpdateInventoryItem: () => ({ mutate, isPending: false }),
  useRemoveInventoryItem: () => ({ mutate: removeStock, isPending: false }),
  useGoneInCheck: () => ({ data: goneBefore.items }),
  useSplitInventoryItem: () => ({ mutate: splitMutate, isPending: false }),
}))
vi.mock('../src/hooks/useDoneMarks', () => ({ useDoneMarks: () => ({ keys: [], markDone: vi.fn(), loaded: true }) }))
vi.mock('../src/hooks/useAlwaysOnHand', () => ({
  useAlwaysOnHand: () => ({ data: rack.jars, isPending: false }),
  useAddAlwaysOnHand: () => ({ mutate: addJars, isPending: false }),
  useSetOnHand: () => ({ mutate: setOnHand, isPending: false }),
}))
vi.mock('../src/hooks/useAddManualGroceryItem', () => ({ useAddManualGroceryItem: () => ({ mutate: addToList, isPending: false }) }))
vi.mock('../src/hooks/useGroceryList', () => ({ useGroceryList: () => ({ data: { id: 'list-1' } }) }))
vi.mock('../src/hooks/useGroceryItems', () => ({ useGroceryItems: () => ({ data: groceries.items }) }))
vi.mock('../src/hooks/useUpdateGroceryItem', () => ({ useDeleteGroceryItem: () => ({ mutate: takeOff, isPending: false }) }))
vi.mock('../src/hooks/useMealPlan', () => ({ usePlanWeekStart: () => '2026-12-14' }))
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
  beforeEach(() => { mutate.mockClear(); rack.jars = [] })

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
  beforeEach(() => { mutate.mockClear(); splitMutate.mockClear(); rack.jars = [] })

  it('moves all of it', () => {
    store.items = [item({ food_name: 'Salsa', storage_location: 'pantry', quantity_remaining: 1 })]
    renderIt('pantry')
    fireEvent.change(screen.getByTestId('stock-check-move'), { target: { value: 'all:fridge' } })
    expect(mutate.mock.calls[0][0]).toEqual({ id: 'a', updates: { storage_location: 'fridge', quantity_remaining: 1, checked_at: expect.any(String) } })
    expect(screen.getByTestId('stock-check-moved').textContent).toContain('Salsa → Fridge')
  })

  it('moves only the opened one of several, leaving the full ones', () => {
    store.items = [item({ food_name: 'Salsa', storage_location: 'pantry', quantity_remaining: 1.95, is_opened: true })]
    renderIt('pantry')
    expect(screen.getByRole('option', { name: 'The opened one to Fridge' })).toBeTruthy()
    fireEvent.change(screen.getByTestId('stock-check-move'), { target: { value: 'opened:fridge' } })
    const { part, rest } = splitMutate.mock.calls[0][0]
    expect(part).toEqual({ storage_location: 'fridge', quantity_remaining: 0.95, is_opened: true, checked_at: expect.any(String) })
    expect(rest).toEqual({ quantity_remaining: 1, is_opened: false, checked_at: expect.any(String) })
  })

  it('offers no opened-one move when there is only one', () => {
    store.items = [item({ food_name: 'Salsa', quantity_remaining: 0.5 })]
    renderIt()
    expect(screen.queryByRole('option', { name: /opened one/ })).toBeNull()
  })
})

describe('StockCheckPage: the spice rack', () => {
  beforeEach(() => { [setOnHand, addJars, addToList, removeStock].forEach(fn => fn.mockClear()) })

  it('leaves jars on the rack out of the count', () => {
    rack.jars = [{ id: 'j1', name: 'Fennel Seed', on_hand: true }]
    store.items = [item({ id: 'f', food_name: 'Fennel Seed', storage_location: 'pantry', quantity_remaining: 1 }), item({ id: 'r', food_name: 'Rice', storage_location: 'pantry' })]
    renderIt('pantry')
    expect(screen.getAllByTestId('stock-check-row')).toHaveLength(1)
    expect(screen.getByTestId('stock-check-rack-note').textContent).toContain('1 jar is on the spice rack')
  })

  it('shows every jar; a used-up one goes empty and on the list, an empty one is refilled', () => {
    rack.jars = [{ id: 'j1', name: 'Fennel Seed', on_hand: true }, { id: 'j2', name: 'Saffron', on_hand: false }]
    store.items = [item({ id: 'f', food_name: 'Fennel Seed', storage_location: 'pantry', quantity_remaining: 1 })]
    renderIt('spices')
    const jars = screen.getAllByTestId('spice-jar')
    expect(jars.map(jar => jar.textContent)).toEqual(['Fennel Seedfull', 'Saffronempty'])
    fireEvent.click(screen.getByRole('button', { name: 'Fennel Seed: mark used up' }))
    expect(setOnHand).toHaveBeenCalledWith({ id: 'j1', onHand: false })
    expect(removeStock).toHaveBeenCalledWith({ id: 'f', reason: 'used' })
    expect(addToList.mock.calls[0][0]).toEqual({ weekStart: '2026-12-14', name: 'Fennel Seed' })
    fireEvent.click(screen.getByRole('button', { name: 'Saffron: empty, mark refilled' }))
    expect(setOnHand.mock.calls[1][0]).toEqual({ id: 'j2', onHand: true })
  })

  it('puts a jar from the stock check on the rack', () => {
    rack.jars = []
    store.items = [item({ food_name: 'Amchur', storage_location: 'pantry', quantity_remaining: 1 })]
    renderIt('pantry')
    fireEvent.change(screen.getByTestId('stock-check-move'), { target: { value: 'rack' } })
    expect(addJars.mock.calls[0][0]).toEqual({ names: ['Amchur'], existing: [] })
  })
})


describe('StockCheckPage: something that is gone', () => {
  beforeEach(() => {
    [mutate, addToList, takeOff, removeStock].forEach(fn => fn.mockReset())
    rack.jars = []
    groceries.items = []
    removeStock.mockImplementation(({ id }: { id: string }, options?: { onSuccess?: () => void }) => {
      store.items = store.items.filter(each => each.id !== id)
      options?.onSuccess?.()
    })
    mutate.mockImplementation((_: unknown, options?: { onSuccess?: () => void }) => options?.onSuccess?.())
    addToList.mockImplementation((_: unknown, options?: { onSuccess?: (row: unknown) => void; onSettled?: () => void }) => {
      options?.onSuccess?.({ id: 'row-1', list_id: 'list-1' })
      options?.onSettled?.()
    })
  })

  it('stays in its place with the choice to put it on the list, and comes off again when put back', () => {
    store.items = [item({}), item({ id: 'b', food_name: 'Milk' })]
    renderIt()
    fireEvent.click(screen.getAllByTestId('stock-check-gone-button')[0])
    expect(screen.getByTestId('stock-check-gone-row').textContent).toContain('Jam')
    expect(addToList).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Add Jam to the grocery list' }))
    expect(addToList.mock.calls[0][0]).toEqual({ listId: 'list-1', weekStart: '2026-12-14', name: 'Jam' })
    expect(screen.getByText('ON THE LIST ✓')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Put Jam back in the stock' }))
    expect(takeOff).toHaveBeenCalledWith({ id: 'row-1', list_id: 'list-1' })
    expect(screen.queryByTestId('stock-check-gone-row')).toBeNull()
  })

  it('goes on the list of the week being planned', () => {
    store.items = [item({})]
    render(<MemoryRouter initialEntries={['/inventory/check?where=fridge&for=2026-12-21']}><StockCheckPage /></MemoryRouter>)
    fireEvent.click(screen.getByTestId('stock-check-gone-button'))
    fireEvent.click(screen.getByRole('button', { name: 'Add Jam to the grocery list' }))
    expect(addToList.mock.calls[0][0].weekStart).toBe('2026-12-21')
  })

  it('says so when it is on the list already, and does not offer it for leftovers', () => {
    groceries.items = [{ id: 'g', food_name: 'jam', is_checked: false }]
    store.items = [item({}), item({ id: 'b', food_name: 'Soup', is_leftover: true })]
    renderIt()
    fireEvent.click(screen.getAllByTestId('stock-check-gone-button')[0])
    fireEvent.click(screen.getByTestId('stock-check-gone-button'))
    expect(screen.getByText('ON THE LIST ✓')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /to the grocery list/ })).toBeNull()
  })
})

describe('StockCheckPage: carrying on after the app reloaded', () => {
  beforeEach(() => { mutate.mockReset(); rack.jars = []; groceries.items = []; goneBefore.items = [] })

  it('keeps what was looked at, and what was gone, from earlier in the check', () => {
    store.items = [
      item({ checked_at: new Date(Date.now() - 3_600_000).toISOString() }),
      item({ id: 'b', food_name: 'Milk', checked_at: new Date(Date.now() - 7 * 86_400_000).toISOString() }),
    ]
    goneBefore.items = [item({ id: 'c', food_name: 'Bacon' })]
    renderIt()
    expect(screen.getByTestId('stock-check-progress').textContent).toContain('1 of 3 still to look at')
    expect(screen.getByText('LOOKED AT ✓')).toBeTruthy()
    const scrolledTo: string[] = []
    Element.prototype.scrollIntoView = function () { scrolledTo.push(this.id) }
    fireEvent.click(screen.getByRole('button', { name: 'Go to the next one' }))
    expect(scrolledTo).toEqual(['check-b'])
    expect(screen.getByRole('button', { name: 'Add Bacon to the grocery list' })).toBeTruthy()
    goneBefore.items = []
  })

  it('saves that something is as recorded', () => {
    store.items = [item({})]
    renderIt()
    fireEvent.click(screen.getByTestId('stock-check-kept'))
    expect(mutate.mock.calls[0][0]).toEqual({ id: 'a', updates: { checked_at: expect.any(String) } })
    expect(screen.getByText('AS RECORDED ✓')).toBeTruthy()
  })

  it('marks something to use up, and not household supplies', () => {
    store.items = [item({})]
    const view = renderIt()
    fireEvent.click(screen.getByRole('button', { name: 'Use up Jam soon' }))
    expect(mutate.mock.calls[0][0]).toEqual({ id: 'a', updates: { use_up: true } })
    view.unmount()
    store.items = [item({ storage_location: 'household' })]
    renderIt('household')
    expect(screen.queryByTestId('stock-check-use-up')).toBeNull()
  })
})
