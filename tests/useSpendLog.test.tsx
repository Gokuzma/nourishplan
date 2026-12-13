import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useCreateSpendLog } from '../src/hooks/useSpendLog'

const inserted: Record<string, unknown>[] = []
vi.mock('../src/lib/supabase', () => ({
  supabase: {
    from: () => ({
      insert: (row: Record<string, unknown>) => {
        inserted.push(row)
        return { select: () => ({ single: async () => ({ data: row, error: null }) }) }
      },
    }),
  },
}))
vi.mock('../src/hooks/useAuth', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } } }) }))
// Weeks start on Monday (1): Dec 7 2026 is a Monday, Dec 13 the Sunday that ends it
vi.mock('../src/hooks/useHousehold', () => ({ useHousehold: () => ({ data: { household_id: 'h1', households: { week_start_day: 1 } } }) }))

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
}

describe('useCreateSpendLog', () => {
  beforeEach(() => { inserted.length = 0 })

  it('counts a shop on the last day of a week against the week ahead', async () => {
    const { result } = renderHook(() => useCreateSpendLog(), { wrapper })
    await act(async () => { await result.current.mutateAsync({ amount: 169.52, is_partial: false, source: 'grocery', log_date: '2026-12-13' }) })
    expect(inserted[0]).toMatchObject({ log_date: '2026-12-13', week_start: '2026-12-14' })
  })

  it('counts a shop for the week chosen, whatever the day', async () => {
    const { result } = renderHook(() => useCreateSpendLog(), { wrapper })
    await act(async () => { await result.current.mutateAsync({ amount: 80, is_partial: false, source: 'grocery', log_date: '2026-12-12', for_week: 'next' }) })
    await act(async () => { await result.current.mutateAsync({ amount: 20, is_partial: false, source: 'grocery', log_date: '2026-12-13', for_week: 'this' }) })
    expect(inserted.map(row => row.week_start)).toEqual(['2026-12-14', '2026-12-07'])
  })

  it('keeps a shop earlier in the week, and cooking on the last day, in that week', async () => {
    const { result } = renderHook(() => useCreateSpendLog(), { wrapper })
    await act(async () => { await result.current.mutateAsync({ amount: 99.93, is_partial: false, source: 'grocery', log_date: '2026-12-08' }) })
    await act(async () => { await result.current.mutateAsync({ amount: 5, is_partial: true, log_date: '2026-12-13' }) })
    expect(inserted.map(row => row.week_start)).toEqual(['2026-12-07', '2026-12-07'])
  })
})
