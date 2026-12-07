import { supabase } from '../../lib/supabase'
import { pushSupported } from '../../lib/push'

// A kitchen timer's backup: the server is told when it ends, and sends this
// device a notification then, again every half minute, until the timer is
// stopped (or for five minutes). A phone that is locked or has put the app
// away cannot ring on its own; this way it still sounds.

export interface TimerAlarm {
  id: string
  label: string
  fire_at: string
}

async function thisDevicesEndpoint(): Promise<string | null> {
  if (!pushSupported() || Notification.permission !== 'granted') return null
  try {
    const registration = await navigator.serviceWorker.ready
    const subscription = await registration.pushManager.getSubscription()
    return subscription?.endpoint ?? null
  } catch {
    return null
  }
}

/** Sets the backup for a timer; false when this device does not take notifications. */
export async function armTimerAlarm(alarm: { id: string; endAt: number; label: string; title: string; url: string }): Promise<boolean> {
  const endpoint = await thisDevicesEndpoint()
  if (!endpoint) return false
  const { error } = await supabase.from('cook_timer_alarms').insert({
    id: alarm.id,
    endpoint,
    label: alarm.label.slice(0, 200),
    title: alarm.title.slice(0, 120),
    url: alarm.url.slice(0, 500),
    fire_at: new Date(alarm.endAt).toISOString(),
  })
  return !error
}

/** The timer was stopped or seen: no more notifications for it. */
export async function disarmTimerAlarm(id: string): Promise<void> {
  await supabase.from('cook_timer_alarms').delete().eq('id', id)
}

/** This device's timers the server still holds: ones lost when the app was closed come back from here. */
export async function timerAlarmsOnThisDevice(): Promise<TimerAlarm[]> {
  const endpoint = await thisDevicesEndpoint()
  if (!endpoint) return []
  const { data } = await supabase
    .from('cook_timer_alarms')
    .select('id, label, fire_at')
    .eq('endpoint', endpoint)
  return data ?? []
}
