import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { getPushStatus, subscribeToPush, unsubscribeFromPush, refreshPushHousehold, type PushStatus } from '../../lib/push'

interface NotificationsSectionProps {
  userId: string
  householdId: string
}

export function NotificationsSection({ userId, householdId }: NotificationsSectionProps) {
  const [status, setStatus] = useState<PushStatus | 'loading'>('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The hour (0-23, local) to be asked to close the day; null for no reminder
  const [closeDayHour, setCloseDayHour] = useState<number | null>(null)
  const [hourSaved, setHourSaved] = useState(false)

  useEffect(() => {
    let cancelled = false
    getPushStatus().then(s => {
      if (cancelled) return
      setStatus(s)
      // Keep the stored subscription pointed at the current household.
      if (s === 'subscribed') refreshPushHousehold(userId, householdId).catch(() => {})
    })
    return () => { cancelled = true }
  }, [userId, householdId])

  useEffect(() => {
    if (status !== 'subscribed') return
    let cancelled = false
    supabase.from('push_subscriptions').select('close_day_hour').eq('user_id', userId).not('close_day_hour', 'is', null).limit(1)
      .then(({ data }) => { if (!cancelled) setCloseDayHour(data?.[0]?.close_day_hour ?? null) })
    return () => { cancelled = true }
  }, [status, userId])

  // Kept on every device this person gets notifications on, with the time zone the hour is in
  async function handleCloseDayHour(hour: number | null) {
    setCloseDayHour(hour)
    setHourSaved(false)
    setError(null)
    const { error: saveError } = await supabase
      .from('push_subscriptions')
      .update({ close_day_hour: hour, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone })
      .eq('user_id', userId)
    if (saveError) setError('Could not save the reminder time.')
    else setHourSaved(true)
  }

  async function handleEnable() {
    setBusy(true)
    setError(null)
    try {
      await subscribeToPush(userId, householdId)
      setStatus('subscribed')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not enable notifications.')
      setStatus(await getPushStatus())
    } finally {
      setBusy(false)
    }
  }

  async function handleDisable() {
    setBusy(true)
    setError(null)
    try {
      await unsubscribeFromPush()
      setStatus('unsubscribed')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not disable notifications.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ padding: '14px 0' }}>
      <p className="serif-italic mb-3" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>
        Get a nudge when a draft plan is ready or leftovers are about to expire, and a reminder to close the day if you want one.
      </p>
      {status === 'loading' ? null : status === 'unsupported' ? (
        <p className="serif-italic" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>
          Notifications aren&apos;t supported in this browser. On iPhone, add NourishPlan to your Home Screen first.
        </p>
      ) : status === 'denied' ? (
        <p className="serif-italic" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>
          Notifications are blocked for this site — allow them in your browser settings to enable.
        </p>
      ) : status === 'subscribed' ? (
        <>
        <div className="flex items-center gap-3">
          <span className="mono" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--tomato)' }}>
            Enabled on this device
          </span>
          <button onClick={handleDisable} disabled={busy} className="btn btn-sm">
            {busy ? 'Disabling...' : 'Disable'}
          </button>
        </div>
        <label className="flex items-center gap-2 flex-wrap mt-3" style={{ fontSize: 13 }}>
          <span>Remind me to close the day at</span>
          <select
            value={closeDayHour ?? ''}
            onChange={event => handleCloseDayHour(event.target.value === '' ? null : Number(event.target.value))}
            aria-label="Time of the close the day reminder"
            style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '4px 6px', color: 'var(--ink)' }}
          >
            <option value="">no reminder</option>
            {Array.from({ length: 24 }, (_, hour) => (
              <option key={hour} value={hour}>{new Date(2000, 0, 1, hour).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })}</option>
            ))}
          </select>
          {hourSaved && <span className="mono" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>Saved</span>}
        </label>
        <p className="serif-italic mt-1" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>Sent on the hour, to your devices with notifications on, unless the day is already closed.</p>
        </>
      ) : (
        <button onClick={handleEnable} disabled={busy} className="btn btn-primary btn-sm">
          {busy ? 'Enabling...' : 'Enable on this device'}
        </button>
      )}
      {error && <p className="serif-italic mt-2" style={{ fontSize: 12, color: 'var(--tomato)' }}>{error}</p>}
    </div>
  )
}
