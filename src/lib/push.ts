import { supabase } from './supabase'

export type PushStatus = 'subscribed' | 'unsubscribed' | 'denied' | 'unsupported'

// Notifications turned off on this device in Settings: not turned back on when the app opens
const TURNED_OFF_KEY = 'push-turned-off'

export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

/** Converts a base64url VAPID public key to the Uint8Array subscribe() expects. */
export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = window.atob(normalized)
  const output = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i)
  return output
}

export async function getPushStatus(): Promise<PushStatus> {
  if (!pushSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.getSubscription()
  return subscription ? 'subscribed' : 'unsubscribed'
}

/**
 * Asks for notification permission, subscribes this browser, and stores the
 * subscription for the household's senders. Throws with a readable message
 * when permission is refused or push is unavailable.
 */
export async function subscribeToPush(userId: string, householdId: string): Promise<void> {
  if (!pushSupported()) throw new Error('Notifications are not supported on this device/browser.')
  const vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined
  if (!vapidKey) throw new Error('Notifications are not configured.')

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Notification permission was not granted.')

  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidKey) as BufferSource,
  })

  await saveSubscription(subscription, userId, householdId, true)
  try {
    localStorage.removeItem(TURNED_OFF_KEY)
  } catch {
    // Storage refused: the link is still kept up while notifications are allowed
  }
}

/**
 * Stores this browser's subscription for the household's senders, with the
 * reminder times and choices this person already made on another device.
 */
async function saveSubscription(subscription: PushSubscription, userId: string, householdId: string, undoOnError: boolean): Promise<void> {
  const json = subscription.toJSON()
  if (!json.keys?.p256dh || !json.keys?.auth) throw new Error('Subscription is missing keys.')

  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: userId,
      household_id: householdId,
      endpoint: subscription.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
    },
    { onConflict: 'endpoint' }
  )
  if (error) {
    // Turning them on in Settings: roll back the browser subscription so the UI doesn't
    // show "Enabled" with no server row. Opening the app never turns notifications off;
    // it tries again the next time
    if (undoOnError) await subscription.unsubscribe().catch(() => {})
    throw error
  }

  // A device added later takes the reminder times and choices this person already made
  // on another (L-096): they are chosen once, for all of a person's devices
  const { data: rows } = await supabase
    .from('push_subscriptions')
    .select('morning_hour, evening_hour, close_day_hour, time_zone, notes_on' as 'morning_hour, evening_hour, close_day_hour, time_zone')
    .eq('user_id', userId)
  const all = (rows ?? []) as unknown as Record<string, unknown>[]
  const chosen = (field: string) => all.map(row => row[field]).find(value => value != null) ?? null
  if (all.length > 1) {
    await supabase
      .from('push_subscriptions')
      .update({
        morning_hour: chosen('morning_hour'),
        evening_hour: chosen('evening_hour'),
        close_day_hour: chosen('close_day_hour'),
        time_zone: chosen('time_zone'),
        notes_on: all.some(row => row.notes_on === true),
      } as never)
      .eq('user_id', userId)
  }
}

/**
 * Opening the app: when notifications are allowed here, makes sure the server
 * sends to this device's current push address. A phone can be given a new
 * address (the app added to the Home Screen again, the browser renewing it);
 * the old one then goes nowhere while Apple still accepts what is sent to it
 * (L-163). Nothing happens when notifications were turned off in Settings.
 */
export async function keepPushLinked(userId: string, householdId: string): Promise<void> {
  if (!pushSupported() || Notification.permission !== 'granted') return
  const vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined
  if (!vapidKey) return
  try {
    if (localStorage.getItem(TURNED_OFF_KEY)) return
  } catch {
    // Storage refused: go on
  }
  const registration = await navigator.serviceWorker.ready
  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    // Allowed, with no address on this device: only made again for someone who has notifications on
    const { count } = await supabase.from('push_subscriptions').select('id', { count: 'exact', head: true }).eq('user_id', userId)
    if (!count) return
    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey) as BufferSource,
      })
    } catch {
      return
    }
  }
  const keys = subscription.toJSON().keys
  const { data: known } = await supabase
    .from('push_subscriptions')
    .select('p256dh, household_id')
    .eq('endpoint', subscription.endpoint)
    .maybeSingle()
  if (known && known.household_id === householdId && known.p256dh === keys?.p256dh) return
  await saveSubscription(subscription, userId, householdId, false)
}

/**
 * If this browser is already subscribed, re-point the stored subscription at
 * the current household (households can change; sends are scoped by household).
 * Safe no-op when unsubscribed or unsupported.
 */
export async function refreshPushHousehold(userId: string, householdId: string): Promise<void> {
  if (!pushSupported()) return
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.getSubscription()
  if (!subscription) return
  await supabase
    .from('push_subscriptions')
    .update({ user_id: userId, household_id: householdId })
    .eq('endpoint', subscription.endpoint)
}

/** Removes this browser's subscription both locally and from the table. */
export async function unsubscribeFromPush(): Promise<void> {
  if (!pushSupported()) return
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.getSubscription()
  if (!subscription) return
  // Unsubscribe the browser first; if the DB delete then failed, the endpoint
  // is already dead and gets pruned server-side on the next send (404/410).
  const endpoint = subscription.endpoint
  try {
    localStorage.setItem(TURNED_OFF_KEY, '1')
  } catch {
    // Storage refused: the device may be linked again when the app opens
  }
  await subscription.unsubscribe()
  await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint)
}
