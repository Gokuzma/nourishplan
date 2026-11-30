import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const useAuthMock = vi.fn()
const insertMock = vi.fn()

vi.mock('../src/contexts/AuthContext', () => ({
  useAuth: () => useAuthMock(),
}))

vi.mock('../src/hooks/useHousehold', () => ({
  useHousehold: vi.fn().mockReturnValue({ data: { household_id: 'hh-1' }, isPending: false, isError: false }),
}))

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({ insert: (row: unknown) => insertMock(table, row) }),
  },
}))

async function renderWidget() {
  const { IdeasAndBugs } = await import('../src/components/feedback/IdeasAndBugs')
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return render(
    React.createElement(QueryClientProvider, { client: queryClient }, React.createElement(IdeasAndBugs)),
  )
}

describe('IdeasAndBugs', () => {
  beforeEach(() => {
    insertMock.mockReset()
    useAuthMock.mockReturnValue({ session: { user: { id: 'user-1', email: 'me@example.com' } }, loading: false })
    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia
    window.history.pushState({}, '', '/plan?week=2026-11-29')
  })

  it('shows nothing when nobody is signed in', async () => {
    useAuthMock.mockReturnValue({ session: null, loading: false })
    await renderWidget()
    expect(screen.queryByLabelText('Log a bug or idea')).toBeNull()
  })

  it('saves an idea with its author, household and screen, then is ready for another', async () => {
    insertMock.mockResolvedValue({ error: null })
    await renderWidget()

    fireEvent.click(screen.getByLabelText('Log a bug or idea'))
    fireEvent.click(screen.getByLabelText('Idea'))
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: '  Show the cost of each meal  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Note saved')
    expect(insertMock).toHaveBeenCalledWith(
      'feedback_notes',
      expect.objectContaining({
        author_email: 'me@example.com',
        household_id: 'hh-1',
        kind: 'idea',
        body: 'Show the cost of each meal',
        route: '/plan?week=2026-11-29',
      }),
    )
    expect(screen.getByLabelText('Note')).toHaveValue('')
  })

  it('keeps the text and says so when the note is not saved', async () => {
    insertMock.mockResolvedValue({ error: new Error('offline') })
    await renderWidget()

    fireEvent.click(screen.getByLabelText('Log a bug or idea'))
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'The list is empty' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('not saved')
    expect(screen.getByLabelText('Note')).toHaveValue('The list is empty')
  })
})
