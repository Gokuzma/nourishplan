import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { InAppTimerAlert } from '../src/components/cook/InAppTimerAlert'

describe('InAppTimerAlert', () => {
  it('keeps every ended timer up until it is stopped', () => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    render(
      <InAppTimerAlert
        alerts={[
          { id: 1, stepText: 'Simmer the sauce', mealName: 'Chili' },
          { id: 2, stepText: 'Rice', mealName: 'Chili' },
        ]}
        onDismiss={onDismiss}
      />,
    )
    act(() => { vi.advanceTimersByTime(60_000) })
    expect(screen.getAllByTestId('timer-alert')).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: 'Stop' })[1])
    expect(onDismiss).toHaveBeenCalledWith(2)
    vi.useRealTimers()
  })

  it('shows nothing when no timer has ended', () => {
    const { container } = render(<InAppTimerAlert alerts={[]} onDismiss={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })
})
