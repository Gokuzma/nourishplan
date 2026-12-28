import { useEffect, useRef, useState } from 'react'
import { useQueryClient, type QueryKey } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

/** How long a page can be out of sight before its live channel is closed */
export const HIDDEN_GRACE_MS = 60_000

/** True while the page is on screen, and for a minute after it is hidden */
export function usePageInUse(): boolean {
  const [inUse, setInUse] = useState(() => document.visibilityState !== 'hidden')

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    function onChange() {
      clearTimeout(timer)
      if (document.visibilityState === 'hidden') timer = setTimeout(() => setInUse(false), HIDDEN_GRACE_MS)
      else setInUse(true)
    }
    onChange()
    document.addEventListener('visibilitychange', onChange)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onChange)
    }
  }, [])

  return inUse
}

/**
 * Refetches a query as soon as matching rows change on another device. While a
 * channel is open anywhere, the database reads its change log about once a
 * second, so it is closed when the page is out of sight and opened again, with
 * a refetch for anything missed, when the page comes back.
 */
export function useLiveRows({ channel, table, filter, queryKey, enabled }: {
  channel: string
  table: string
  filter: string
  queryKey: QueryKey
  enabled: boolean
}) {
  const queryClient = useQueryClient()
  const inUse = usePageInUse()
  const missedSome = useRef(false)
  const keyText = JSON.stringify(queryKey)

  useEffect(() => {
    if (!enabled) return
    if (!inUse) {
      missedSome.current = true
      return
    }
    const refetch = () => { void queryClient.invalidateQueries({ queryKey: JSON.parse(keyText) as QueryKey }) }
    if (missedSome.current) {
      missedSome.current = false
      refetch()
    }
    const live = supabase
      .channel(channel)
      .on('postgres_changes', { event: '*', schema: 'public', table, filter }, refetch)
      .subscribe()
    return () => {
      void supabase.removeChannel(live)
    }
  }, [channel, table, filter, keyText, enabled, inUse, queryClient])
}
