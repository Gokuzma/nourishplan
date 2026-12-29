import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HouseSwapsNote } from '../src/components/plan/HouseSwapsNote'

vi.mock('../src/hooks/useIngredientSwaps', () => ({
  useIngredientSwaps: () => ({ data: [] }),
  useSetIngredientSwap: () => ({ mutateAsync: vi.fn() }),
}))
vi.mock('../src/hooks/useSwapRules', () => ({ useAddSwapRule: () => ({ mutate: vi.fn(), isPending: false }) }))

const snapshot = {
  houseSwaps: [
    { from: 'Vegetable Oil', to: 'Canola Oil', recipes: ['MSS Wings'] },
    { from: 'jasmine rice', to: 'Basmati Rice', recipes: ['Beef with Rice'] },
  ],
  suggestedSwaps: [
    { from: 'cherry tomatoes', to: ['Diced Tomatoes'], recipeIds: ['ribs', 'bowls'], recipes: ['Ribs', 'Noodle Bowls'] },
    { from: 'Ground Turkey', to: ['Ground Beef'], recipeIds: ['meatballs'], recipes: ['Turkey Meatballs'] },
  ],
  basicsUsed: [
    { name: 'Chili Powder', recipes: ['Vegetarian Chili'] },
    { name: 'Black Pepper', recipes: ['Ribs', 'Noodle Bowls'] },
  ],
}

describe('HouseSwapsNote', () => {
  it('shows only what belongs to recipes still on the week', () => {
    render(<HouseSwapsNote planId="p" snapshot={snapshot} plannedRecipes={[
      { id: 'beef', name: 'Beef with  Rice' }, { id: 'bowls', name: 'Noodle Bowls' },
    ]} />)
    const note = screen.getByTestId('house-swaps-note').textContent
    expect(note).toContain('Basmati Rice for jasmine rice (Beef with Rice)')
    expect(note).toContain('cherry tomatoes (Noodle Bowls)')
    expect(note).toContain('Black Pepper')
    for (const gone of ['MSS Wings', 'Canola Oil', 'Ribs', 'Turkey', 'Chili Powder']) expect(note).not.toContain(gone)
  })

  it('goes away when none of its recipes are left', () => {
    render(<HouseSwapsNote planId="p" snapshot={snapshot} plannedRecipes={[{ id: 'soup', name: 'Soup' }]} />)
    expect(screen.queryByTestId('house-swaps-note')).toBeNull()
  })
})
