import { useSyncExternalStore } from 'react'

// Whether micronutrients (fibre, iron, calcium and the rest) are shown. Off
// unless turned on in Settings: most foods in the house carry no figures for
// them, so the totals say little. Kept on the device.

const KEY = 'show-micros'
const listeners = new Set<() => void>()

export function microsShown(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function setMicrosShown(shown: boolean) {
  try {
    if (shown) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // no storage: stays off
  }
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** True when this device is set to show micronutrients. */
export function useMicrosShown(): boolean {
  return useSyncExternalStore(subscribe, microsShown, () => false)
}
