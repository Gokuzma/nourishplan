import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

const rows = [
  { id: '1', member_user_id: 'mom', member_profile_id: null, item_name: 'Sriracha', item_brand: null },
  { id: '2', member_user_id: null, member_profile_id: 'kid', item_name: 'Cheese Strings', item_brand: 'Black Diamond' },
  { id: '3', member_user_id: 'mom', member_profile_id: null, item_name: 'Cheese Strings', item_brand: 'Black Diamond' },
  { id: '4', member_user_id: 'mom', member_profile_id: null, item_name: 'Mayo', item_brand: null },
]
const chain: Record<string, unknown> = {}
for (const step of ['select', 'eq', 'in', 'gte', 'order']) chain[step] = () => chain
chain.limit = () => Promise.resolve({ data: rows, error: null })
vi.mock('../src/lib/supabase', () => ({ supabase: { from: () => chain } }))
vi.mock('../src/hooks/useAuth', () => ({ useAuth: () => ({ session: null }) }))
vi.mock('../src/hooks/useHousehold', () => ({ useHousehold: () => ({ data: null }) }))

import { useRecentFoods } from '../src/hooks/useFoodLogs'

const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>

describe('useRecentFoods', () => {
  it("puts the member's own foods first, then the rest of the household's, one of each", async () => {
    const { result } = renderHook(() => useRecentFoods('h1', 'kid', 'profile'), { wrapper })
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data!.map(row => row.id)).toEqual(['2', '1', '4'])
  })
})
