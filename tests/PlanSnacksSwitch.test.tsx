import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { PlanSnacksSwitch } from '../src/components/settings/PlanSnacksSwitch'

const mutate = vi.fn()
let planSnacks = true

vi.mock('../src/hooks/usePlanSnacks', () => ({
  usePlanSnacks: () => ({ planSnacks, slotNames: [] }),
  useSetPlanSnacks: () => ({ mutate, isPending: false, isError: false, error: null }),
}))

describe('PlanSnacksSwitch (Settings → Planning)', () => {
  beforeEach(() => {
    mutate.mockClear()
    planSnacks = true
  })
  afterEach(() => vi.restoreAllMocks())

  it('asks before turning snacks off, and does nothing when declined', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<PlanSnacksSwitch />)
    const button = screen.getByRole('switch', { name: 'Snacks on the Plan' })
    expect(button).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(button)
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(mutate).not.toHaveBeenCalled()
  })

  it('turns snacks off once confirmed', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<PlanSnacksSwitch />)
    fireEvent.click(screen.getByRole('switch', { name: 'Snacks on the Plan' }))
    expect(mutate).toHaveBeenCalledWith(false)
  })

  it('turns snacks back on without asking', () => {
    planSnacks = false
    const confirm = vi.spyOn(window, 'confirm')
    render(<PlanSnacksSwitch />)
    const button = screen.getByRole('switch', { name: 'Snacks on the Plan' })
    expect(button).toHaveTextContent('Off')
    fireEvent.click(button)
    expect(confirm).not.toHaveBeenCalled()
    expect(mutate).toHaveBeenCalledWith(true)
  })
})
