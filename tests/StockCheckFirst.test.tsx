import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const marks = { keys: [] as string[], markDone: vi.fn(async () => true), loaded: true }
vi.mock('../src/hooks/useDoneMarks', () => ({ useDoneMarks: () => marks }))

import { StockCheckFirst } from '../src/components/plan/StockCheckFirst'

function renderIt() {
  return render(
    <MemoryRouter>
      <StockCheckFirst weekStart="2026-12-14"><p>the plan options</p></StockCheckFirst>
    </MemoryRouter>,
  )
}

describe('StockCheckFirst', () => {
  beforeEach(() => { marks.keys = []; marks.markDone.mockClear() })

  it('asks for the stock check before the week is planned', () => {
    renderIt()
    expect(screen.getByTestId('stock-check-first')).toBeTruthy()
    expect(screen.queryByText('the plan options')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Skip it this week' }))
    expect(marks.markDone).toHaveBeenCalledWith('stock-check:2026-12-14:skipped')
  })

  it('shows the plan once the check is done or skipped for that week', () => {
    marks.keys = ['stock-check:2026-12-14']
    renderIt()
    expect(screen.getByText('the plan options')).toBeTruthy()
    marks.keys = ['stock-check:2026-12-07']
    renderIt()
    expect(screen.getAllByTestId('stock-check-first')).toHaveLength(1)
  })
})
