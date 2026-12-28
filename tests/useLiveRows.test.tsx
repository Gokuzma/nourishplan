import { act, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { channel, removeChannel } = vi.hoisted(() => ({ channel: vi.fn(), removeChannel: vi.fn() }))
vi.mock('../src/lib/supabase', () => ({ supabase: { channel, removeChannel } }))

import { HIDDEN_GRACE_MS, useLiveRows } from '../src/hooks/useLiveRows'

let visibility: DocumentVisibilityState = 'visible'
function show(state: DocumentVisibilityState) {
  visibility = state
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
}

function start(enabled = true) {
  const client = new QueryClient()
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const view = renderHook(() => useLiveRows({
    channel: 'grocery-items-1', table: 'grocery_items', filter: 'list_id=eq.1', queryKey: ['grocery', '1'], enabled,
  }), { wrapper })
  return { ...view, invalidate }
}

describe('useLiveRows', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    visibility = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
    channel.mockReset().mockImplementation(() => {
      const live = { on: () => live, subscribe: () => live }
      return live
    })
    removeChannel.mockReset()
  })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

  it('keeps one channel open across a rerender and closes it on leaving', () => {
    const { rerender, unmount } = start()
    rerender()
    expect(channel).toHaveBeenCalledTimes(1)
    expect(removeChannel).not.toHaveBeenCalled()
    unmount()
    expect(removeChannel).toHaveBeenCalledTimes(1)
  })

  it('stays open through a quick look at another app', () => {
    start()
    show('hidden')
    act(() => { vi.advanceTimersByTime(HIDDEN_GRACE_MS - 1000) })
    show('visible')
    act(() => { vi.advanceTimersByTime(HIDDEN_GRACE_MS * 2) })
    expect(removeChannel).not.toHaveBeenCalled()
  })

  it('closes after a minute out of sight, then reopens and catches up', () => {
    const { invalidate } = start()
    show('hidden')
    act(() => { vi.advanceTimersByTime(HIDDEN_GRACE_MS) })
    expect(removeChannel).toHaveBeenCalledTimes(1)
    expect(invalidate).not.toHaveBeenCalled()
    show('visible')
    expect(channel).toHaveBeenCalledTimes(2)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['grocery', '1'] })
  })

  it('opens nothing when it is not wanted', () => {
    start(false)
    expect(channel).not.toHaveBeenCalled()
  })
})
