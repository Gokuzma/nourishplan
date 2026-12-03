import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { getPushStatus, subscribeToPush, unsubscribeFromPush, refreshPushHousehold, type PushStatus } from '../../lib/push'

type ReminderField = 'morning_hour' | 'evening_hour' | 'close_day_hour'

const REMINDERS: { field: ReminderField; label: string; aria: string }[] = [
  { field: 'morning_hour', label: 'Send me the day\'s plan at', aria: 'Time of the morning plan notification' },
  { field: 'evening_hour', label: 'Tell me what to prep and thaw at', aria: 'Time of the prep and thaw notification' },
  { field: 'close_day_hour', label: 'Remind me to close the day at', aria: 'Time of the close the day reminder' },
]

interface NotificationsSectionProps {
  userId: string
  householdId: string
}

export function NotificationsSection({ userId, householdId }: NotificationsSectionProps) {
  const [status, setStatus] = useState<PushStatus | 'loading'>('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The hours (0-23, local) of the reminders this person chose; null for none
  const [hours, setHours] = useState<Record<ReminderField, number | null>>({ morning_hour: null, evening_hour: null, close_day_hour: null })
  const [hourSaved, setHourSaved] = useState(false)
  // Told when someone else, or the app, leaves a note on the board
  const [notesOn, setNotesOn] = useState(false)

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
    supabase.from('push_subscriptions').select('morning_hour, evening_hour, close_day_hour, notes_on' as 'morning_hour, evening_hour, close_day_hour').eq('user_id', userId)
      .then(({ data }) => {
        if (cancelled) return
        // Any device's choice stands for all of them
        const chosen = (field: ReminderField) => (data ?? []).map(row => row[field]).find(hour => hour != null) ?? null
        setHours({ morning_hour: chosen('morning_hour'), evening_hour: chosen('evening_hour'), close_day_hour: chosen('close_day_hour') })
        setNotesOn((data ?? []).some(row => (row as { notes_on?: boolean }).notes_on === true))
      })
    return () => { cancelled = true }
  }, [status, userId])

  // Kept on every device this person gets notifications on, with the time zone the hour is in
  async function handleHour(field: ReminderField, hour: number | null) {
    setHours(current => ({ ...current, [field]: hour }))
    setHourSaved(false)
    setError(null)
    const { error: saveError } = await supabase
      .from('push_subscriptions')
      .update({ [field]: hour, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone })
      .eq('user_id', userId)
    if (saveError) setError('Could not save the reminder time.')
    else setHourSaved(true)
  }

  async function handleNotes(on: boolean) {
    setNotesOn(on)
    setHourSaved(false)
    setError(null)
    const { error: saveError } = await supabase.from('push_subscriptions').update({ notes_on: on } as never).eq('user_id', userId)
    if (saveError) setError('Could not save that choice.')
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
        Get a nudge when a draft plan is ready or leftovers are about to expire, and, if you choose a time below, the day's plan in the morning, what to prep and thaw in the evening, and a reminder to close the day.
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
        {REMINDERS.map(reminder => (
          <label key={reminder.field} className="flex items-center gap-2 flex-wrap mt-3" style={{ fontSize: 13 }}>
            <span>{reminder.label}</span>
            <select
              value={hours[reminder.field] ?? ''}
              onChange={event => handleHour(reminder.field, event.target.value === '' ? null : Number(event.target.value))}
              aria-label={reminder.aria}
              style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '4px 6px', color: 'var(--ink)' }}
            >
              <option value="">no reminder</option>
              {Array.from({ length: 24 }, (_, hour) => (
                <option key={hour} value={hour}>{new Date(2000, 0, 1, hour).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })}</option>
              ))}
            </select>
          </label>
        ))}
        <label className="flex items-center gap-2 mt-3" style={{ fontSize: 13 }}>
          <input type="checkbox" checked={notesOn} onChange={event => handleNotes(event.target.checked)} />
          <span>Tell me when someone leaves a note, or the app does (a thaw or prep ticked off, a recipe deleted)</span>
        </label>
        {hourSaved && <p className="mono mt-2" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>Saved</p>}
        <p className="serif-italic mt-1" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>
          Sent on the hour, to your devices with notifications on. The morning one is skipped on a day with nothing planned, the evening one when there is nothing to prep or thaw, and closing the day once it is closed. A note reaches you within a couple of minutes; your own notes are not sent to you.
        </p>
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
