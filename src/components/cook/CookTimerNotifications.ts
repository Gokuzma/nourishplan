/**
 * Fire a notification when a passive cook step timer completes.
 * Uses ServiceWorkerRegistration.showNotification for cross-tab persistence (D-25).
 * Falls back to foreground Notification constructor if SW unavailable.
 * Returns true if notification was dispatched, false otherwise.
 */
export async function fireStepDoneNotification(
  mealName: string,
  stepText: string,
): Promise<boolean> {
  // Guard: Notification API must exist and be granted
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return false
  }

  try {
    // Prefer service worker so notification fires even if tab is hidden/closed
    const reg = await navigator.serviceWorker.ready
    await reg.showNotification(`${mealName} — step done`, {
      body: stepText,
      tag: `cook-step-${mealName}-${Date.now()}`,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      requireInteraction: false,
    })
    return true
  } catch {
    // Fallback: foreground Notification (will fail silently if tab is closed)
    try {
      new Notification(`${mealName} — step done`, {
        body: stepText,
        tag: `cook-step-${mealName}`,
      })
      return true
    } catch {
      return false
    }
  }
}
