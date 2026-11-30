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

export function checkForUpdateOnReturn(): void {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkForUpdate()
  })
}
