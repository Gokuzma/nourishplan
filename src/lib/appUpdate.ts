// Looking for a newer version of the app. The service worker replaces itself
// and the page reloads as soon as a new one is found (vite-plugin-pwa,
// autoUpdate), but the browser only looks when the app is opened afresh. An
// installed app that stays open would never look, so we ask: whenever the app
// comes back to the foreground, and when someone taps "Check for update".

export type UpdateCheck = 'updating' | 'current' | 'unavailable'

export async function checkForUpdate(): Promise<UpdateCheck> {
  if (!('serviceWorker' in navigator)) return 'unavailable'
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration) return 'unavailable'
  try {
    await registration.update()
  } catch {
    return 'unavailable'
  }
  return registration.installing || registration.waiting ? 'updating' : 'current'
}

// A new version reloads the page, which would throw away an amount being typed
// in the stock check: there it waits until the app is next opened elsewhere
const BUSY_PAGES = ['/inventory/check']

// Nor while a window is open over the page: Discover's suggestions, a recipe
// being imported or an edit half typed would be lost
const windowOpen = () => document.querySelector('[aria-modal="true"]') !== null

export function checkForUpdateOnReturn(): void {
  document.addEventListener('visibilitychange', () => {
    if (BUSY_PAGES.includes(window.location.pathname) || windowOpen()) return
    if (document.visibilityState === 'visible') void checkForUpdate()
  })
}
