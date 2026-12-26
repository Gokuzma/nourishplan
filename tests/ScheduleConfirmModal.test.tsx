import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ScheduleConfirmModal } from '../src/components/plan/ScheduleConfirmModal'
import type React from 'react'

vi.mock('../src/components/plan/StockCheckFirst', () => ({
  StockCheckFirst: ({ children }: { children: React.ReactNode }) => children,
  stockCheckKey: (week: string) => `stock-check:${week}`,
}))

describe('ScheduleConfirmModal', () => {
  // 2026-11-29 is a Sunday; day_of_week 3 is the Wednesday (day index 3)
  const tooltipsByDay = new Map([[3, new Map([['Lunch', 'Packed: Greg.'], ['Dinner', 'Away: Greg.']])]])

  function renderModal() {
    const handlers = { onEditDay: vi.fn(), onGenerate: vi.fn(), onClose: vi.fn() }
    render(<ScheduleConfirmModal weekStart="2026-11-29" weeklyBudget={220} tooltipsByDay={tooltipsByDay} {...handlers} />)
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

  it('says which meals have guests', () => {
    render(<ScheduleConfirmModal weekStart="2026-11-29" weeklyBudget={220} tooltipsByDay={tooltipsByDay} guestsByMeal={new Map([['6:Lunch', { adults: 3, children: 1 }]])} onEditDay={vi.fn()} onGenerate={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('Sat, Dec 5').closest('li')!.textContent).toContain('Lunch — Guests: 3 adults, 1 child.')
  })

  it('opens the day editor for the chosen day, and generates only when confirmed', () => {
    const handlers = renderModal()
    fireEvent.click(screen.getByLabelText('Change schedule for Wed, Dec 2'))
    expect(handlers.onEditDay).toHaveBeenCalledWith(3)
    expect(handlers.onGenerate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Looks right — generate plan'))
    expect(handlers.onGenerate).toHaveBeenCalledTimes(1)
    // Untouched: balanced, no ideas, and no budget change to save
    expect(handlers.onGenerate).toHaveBeenCalledWith({ inventoryFocus: 1, weekIdeas: '', weeklyBudget: null, includeShoppingList: true, cheaperSwaps: false })
  })

  it('shows the saved budget to confirm; only a different valid amount is passed on to be saved', () => {
    const handlers = renderModal()
    const budget = screen.getByLabelText('Grocery budget for the week') as HTMLInputElement
    const generate = () => fireEvent.click(screen.getByText('Looks right — generate plan'))
    expect(budget.value).toBe('220')
    fireEvent.change(budget, { target: { value: '180' } })
    expect(screen.getByText(/new amount is saved as your weekly budget/)).toBeInTheDocument()
    generate()
    expect(handlers.onGenerate).toHaveBeenLastCalledWith({ inventoryFocus: 1, weekIdeas: '', weeklyBudget: 180, includeShoppingList: true, cheaperSwaps: false })
    // Clearing the field, typing 0, or retyping the saved amount changes nothing
    for (const value of ['', '0', '220']) {
      fireEvent.change(budget, { target: { value } })
      generate()
      expect(handlers.onGenerate).toHaveBeenLastCalledWith({ inventoryFocus: 1, weekIdeas: '', weeklyBudget: null, includeShoppingList: true, cheaperSwaps: false })
    }
    fireEvent.change(budget, { target: { value: '' } })
    expect(screen.getByText('Enter an amount to change it. Your saved budget of $220 stays as it is.')).toBeInTheDocument()
  })

  it('a saved budget with cents is not rounded and rewritten by a plain confirm', () => {
    const handlers = { onEditDay: vi.fn(), onGenerate: vi.fn(), onClose: vi.fn() }
    render(<ScheduleConfirmModal weekStart="2026-11-29" weeklyBudget={187.5} {...handlers} />)
    expect((screen.getByLabelText('Grocery budget for the week') as HTMLInputElement).value).toBe('187.5')
    fireEvent.click(screen.getByText('Looks right — generate plan'))
    expect(handlers.onGenerate).toHaveBeenCalledWith({ inventoryFocus: 1, weekIdeas: '', weeklyBudget: null, includeShoppingList: true, cheaperSwaps: false })
  })

  it('counts the shopping list unless it is unticked', () => {
    const handlers = renderModal()
    fireEvent.click(screen.getByLabelText(/Count my shopping list as food we'll have/))
    fireEvent.click(screen.getByText('Looks right — generate plan'))
    expect(handlers.onGenerate).toHaveBeenCalledWith(expect.objectContaining({ includeShoppingList: false }))
  })

  it('looks for cheaper swaps only when asked, and never on "New recipes"', () => {
    const handlers = renderModal()
    fireEvent.click(screen.getByLabelText(/Look for cheaper swaps/))
    fireEvent.click(screen.getByText('Looks right — generate plan'))
    expect(handlers.onGenerate).toHaveBeenLastCalledWith(expect.objectContaining({ cheaperSwaps: true }))
    fireEvent.change(screen.getByLabelText('New recipes or what we have'), { target: { value: '0' } })
    expect(screen.getByLabelText(/Look for cheaper swaps/)).toBeDisabled()
    fireEvent.click(screen.getByText('Looks right — generate plan'))
    expect(handlers.onGenerate).toHaveBeenLastCalledWith(expect.objectContaining({ cheaperSwaps: false }))
  })

  it('does not count the shopping list on "New recipes"', () => {
    const handlers = renderModal()
    fireEvent.change(screen.getByLabelText('New recipes or what we have'), { target: { value: '0' } })
    expect(screen.getByLabelText(/Count my shopping list as food we'll have/)).toBeDisabled()
    fireEvent.click(screen.getByText('Looks right — generate plan'))
    expect(handlers.onGenerate).toHaveBeenCalledWith(expect.objectContaining({ inventoryFocus: 0, includeShoppingList: false }))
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
    expect(handlers.onGenerate).toHaveBeenCalledWith({ inventoryFocus: 2, weekIdeas: 'tacos one night', weeklyBudget: null, includeShoppingList: true, cheaperSwaps: false })
  })
})
