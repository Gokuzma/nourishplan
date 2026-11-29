import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ScheduleConfirmModal } from '../src/components/plan/ScheduleConfirmModal'

describe('ScheduleConfirmModal', () => {
  // 2026-11-29 is a Sunday; day_of_week 3 is the Wednesday (day index 3)
  const tooltipsByDay = new Map([[3, new Map([['Lunch', 'Packed: Greg.'], ['Dinner', 'Away: Greg.']])]])

  function renderModal() {
    const handlers = { onEditDay: vi.fn(), onGenerate: vi.fn(), onClose: vi.fn() }
    render(<ScheduleConfirmModal weekStart="2026-11-29" tooltipsByDay={tooltipsByDay} {...handlers} />)
    return handlers
  }

  it('lists all seven days with who is doing something other than cooking at home', () => {
    renderModal()
    expect(screen.getAllByRole('listitem')).toHaveLength(7)
    const wednesday = screen.getByText('Wed, Dec 2').closest('li')!
    expect(wednesday.textContent).toContain('Lunch — Packed: Greg.')
    expect(wednesday.textContent).toContain('Dinner — Away: Greg.')
    expect(screen.getAllByText('Everyone home, cooking as usual')).toHaveLength(6)
  })

  it('opens the day editor for the chosen day, and generates only when confirmed', () => {
    const handlers = renderModal()
    fireEvent.click(screen.getByLabelText('Change schedule for Wed, Dec 2'))
    expect(handlers.onEditDay).toHaveBeenCalledWith(3)
    expect(handlers.onGenerate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Looks right — generate plan'))
    expect(handlers.onGenerate).toHaveBeenCalledTimes(1)
    // Untouched: balanced, no ideas
    expect(handlers.onGenerate).toHaveBeenCalledWith({ inventoryFocus: 1, weekIdeas: '' })
  })

  it('passes the new-recipes / what-we-have choice and the week ideas to the generator', () => {
    const handlers = renderModal()
    expect(screen.getByText(/Budget is always taken into account/)).toBeInTheDocument()
    fireEvent.click(screen.getByText('New recipes'))
    expect(screen.getByText(/recipes you have not cooked yet/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('New recipes or what we have'), { target: { value: '2' } })
    expect(screen.getByText(/Using up what is in the house comes first/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Anything you'd like to eat this week/), { target: { value: '  tacos one night  ' } })
    fireEvent.click(screen.getByText('Looks right — generate plan'))
    expect(handlers.onGenerate).toHaveBeenCalledWith({ inventoryFocus: 2, weekIdeas: 'tacos one night' })
  })
})
