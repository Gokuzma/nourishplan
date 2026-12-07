import { useEffect } from 'react'

/**
 * Keeps the screen on while `active`, so a running kitchen timer can still
 * ring: a phone that goes dark stops the page. The phone lets go of the hold
 * when the app is put away, so it is taken again when the app comes back.
 */
export function useScreenAwake(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let stopped = false
    const take = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
      try {
        const taken = await navigator.wakeLock.request('screen')
        if (stopped) void taken.release()
        else lock = taken
      } catch {
        // Not allowed just now (battery saver): the timer still rings while the screen is on
      }
    }
    void take()
    document.addEventListener('visibilitychange', take)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', take)
      if (lock) void lock.release()
    }
  }, [active])
}
