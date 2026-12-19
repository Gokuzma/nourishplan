import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AlsoMaking } from '../src/components/plan/AlsoMaking'
import type { PlanExtraWithRecipe } from '../src/hooks/usePlanExtras'

const mutate = vi.fn()
vi.mock('../src/hooks/usePlanExtras', () => ({
  useAddPlanExtra: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isError: false }),
  useUpdatePlanExtra: () => ({ mutate, mutateAsync: vi.fn(), isPending: false }),
  useRemovePlanExtra: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('../src/hooks/useRecipes', () => ({ useRecipes: () => ({ data: [] }) }))

const bread: PlanExtraWithRecipe = {
  id: 'x1', plan_id: 'p1', day_index: 2, recipe_id: 'r1', title: null, batches: 1, note: null, made_at: null,
  recipes: { name: 'Sandwich Bread', servings: 12 },
}

function show(weekStart?: string) {
  return render(
    <MemoryRouter>
      <AlsoMaking planId="p1" dayIndex={2} entries={[bread]} adding={false} onAddingChange={() => {}} weekStart={weekStart} />
    </MemoryRouter>,
  )
}

describe('AlsoMaking, moved to another day', () => {
  beforeEach(() => mutate.mockClear())

  it('moves an entry to the day picked', () => {
    show('2026-12-21')
    const picker = screen.getByLabelText('Move Sandwich Bread to another day') as HTMLSelectElement
    expect(picker.value).toBe('2')
    expect(screen.getByRole('option', { name: 'Move to Fri, Dec 25' })).toBeTruthy()
    fireEvent.change(picker, { target: { value: '4' } })
    expect(mutate).toHaveBeenCalledWith({ id: 'x1', updates: { day_index: 4 } })
  })

  it('has a handle to drag it on the week grid', () => {
    show('2026-12-21')
    expect(screen.getByLabelText('Drag Sandwich Bread to another day')).toBeTruthy()
  })

  it('offers no move without the week', () => {
    show()
    expect(screen.queryByLabelText('Move Sandwich Bread to another day')).toBeNull()
    expect(screen.queryByTestId('also-making-drag')).toBeNull()
  })
})
