import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DiscoverRecipesModal } from '../src/components/recipe/DiscoverRecipesModal'

const discoverMutate = vi.fn(async () => [])
vi.mock('../src/hooks/useRecipeSupply', () => ({
  useDiscoverRecipes: () => ({ mutateAsync: discoverMutate, isPending: false }),
  useCommitGapRecipes: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

function open(initialFocus: 0 | 1 | 2) {
  render(<MemoryRouter><DiscoverRecipesModal onClose={() => {}} initialFocus={initialFocus} /></MemoryRouter>)
}

describe('DiscoverRecipesModal: use soon first', () => {
  beforeEach(() => {
    localStorage.clear()
    discoverMutate.mockClear()
  })

  it('shows the switch only for What we have, on by default', async () => {
    open(1)
    expect(screen.queryByTestId('discover-use-soon')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByText('Suggest recipes')) })
    expect(discoverMutate).toHaveBeenLastCalledWith(expect.objectContaining({ inventoryFocus: 1 }))
  })

  it('sends the choice and remembers it', async () => {
    open(2)
    const box = screen.getByTestId('discover-use-soon') as HTMLInputElement
    expect(box.checked).toBe(true)
    expect(screen.getByTestId('discover-use-soon-help').textContent).toMatch(/^On:/)
    fireEvent.click(box)
    expect(screen.getByTestId('discover-use-soon-help').textContent).toMatch(/^Off:/)
    await act(async () => { fireEvent.click(screen.getByText('Suggest recipes')) })
    expect(discoverMutate).toHaveBeenLastCalledWith(expect.objectContaining({ inventoryFocus: 2, useSoonFirst: false }))
    expect(localStorage.getItem('discover-use-soon-first')).toBe('off')
  })
})
