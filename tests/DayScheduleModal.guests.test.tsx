import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { DayScheduleModal } from '../src/components/plan/DayScheduleModal'

const saveGuests = vi.fn()
const saveDay = vi.fn()

vi.mock('../src/hooks/useAuth', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } } }) }))
vi.mock('../src/contexts/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } } }) }))
vi.mock('../src/hooks/useHousehold', () => ({
  useHousehold: () => ({ data: { household_id: 'hh', role: 'admin' } }),
  useHouseholdMembers: () => ({ data: [{ user_id: 'u1', role: 'admin', profiles: { display_name: 'Pat' } }] }),
  useMemberProfiles: () => ({ data: [] }),
}))
vi.mock('../src/hooks/useSchedule', () => ({
  useHouseholdSchedules: () => ({ data: [] }),
  useScheduleExceptions: () => ({ data: [] }),
  useSaveDayScheduleExceptions: () => ({ mutateAsync: saveDay, isPending: false }),
}))
vi.mock('../src/hooks/useMealGuests', () => ({
  useMealGuests: () => ({ data: [{ day_of_week: 0, slot_name: 'Dinner', adults: 2, children: 0 }], isSuccess: true }),
  useSaveDayGuests: () => ({ mutateAsync: saveGuests, isPending: false }),
}))

describe('DayScheduleModal guests', () => {
  beforeEach(() => {
    saveGuests.mockReset().mockResolvedValue(undefined)
    saveDay.mockReset().mockResolvedValue(undefined)
  })

  // Week starting Monday 2026-12-21: day 6 is the Sunday
  const open = () => {
    const onClose = vi.fn()
    render(<DayScheduleModal householdId="hh" weekStart="2026-12-21" dayIndex={6} onClose={onClose} />)
    return onClose
  }

  it('shows one small link per meal, and the guests already set', () => {
    open()
    expect(screen.getAllByText('+ guests')).toHaveLength(3)
    expect(screen.getByText('+2 guests')).toBeInTheDocument()
    expect(screen.queryByTestId('guest-editor')).toBeNull()
  })

  it('saves only the meals changed, for that day', async () => {
    const onClose = open()
    fireEvent.click(screen.getByLabelText('Add guests to Lunch'))
    fireEvent.click(screen.getByLabelText('One more: adults'))
    fireEvent.click(screen.getByLabelText('One more: adults'))
    fireEvent.click(screen.getByLabelText('One more: children'))
    expect(screen.getByText('+3 guests')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /save/i }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const params = saveGuests.mock.calls[0][0]
    expect(params).toMatchObject({ householdId: 'hh', weekStart: '2026-12-21', dayOfWeek: 0 })
    expect([...params.changes]).toEqual([['Lunch', { adults: 2, children: 1 }]])
  })

  it('leaves guests alone when none were changed, and stays open when saving fails', async () => {
    const onClose = open()
    fireEvent.click(screen.getByRole('button', { name: /save/i }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(saveGuests).not.toHaveBeenCalled()

    saveGuests.mockRejectedValue(new Error('offline'))
    fireEvent.click(screen.getByLabelText(/Dinner guests: 2 adults/))
    fireEvent.click(screen.getByLabelText('One fewer: adults'))
    fireEvent.click(screen.getByRole('button', { name: /save/i }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
