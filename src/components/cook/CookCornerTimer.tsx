import { useEffect, useRef, useState } from 'react'
import { readyTimerSound } from './timerSound'
import { armTimerAlarm, disarmTimerAlarm, timerAlarmsOnThisDevice } from './timerAlarms'
import { useScreenAwake } from '../../hooks/useScreenAwake'

const STORE_KEY = 'cook-timers'

interface RunningTimer {
  id: number
  endAt: number
  label: string
  /** Its backup on the server, which notifies this device if it cannot ring itself. */
  alarmId?: string
}

function readStored(): RunningTimer[] {
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORE_KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter(timer => timer && typeof timer.endAt === 'number') : []
  } catch {
    return []
  }
}

function store(timers: RunningTimer[]) {
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(timers))
  } catch {
    // Not kept over a reload
  }
}

interface CookCornerTimerProps {
  /** A timer asked for from a step: its minutes and what it is for. A new object starts a new timer. */
  request: { minutes: number; label: string } | null
  /** What is being cooked, for the notification. */
  title: string
  onDone: (label: string, alarmId?: string) => void
}

/**
 * Kitchen timers the cook sets themselves, in the corner of cook mode: as
 * many as there are things on the go. Each counts down on its own and rings
 * when it ends, until the cook stops it.
 */
export function CookCornerTimer({ request, title, onDone }: CookCornerTimerProps) {
  const [timers, setTimers] = useState<RunningTimer[]>(readStored)
  const [minutes, setMinutes] = useState('')
  const [name, setName] = useState('')
  const [open, setOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const rungRef = useRef(new Set<number>())

  function keep(next: RunningTimer[]) {
    setTimers(next)
    store(next)
  }

  function start(forMinutes: number, label: string) {
    if (!(forMinutes > 0)) return
    const timer = { id: Date.now(), endAt: Date.now() + forMinutes * 60000, label, alarmId: crypto.randomUUID() }
    keep([...timers, timer])
    void armTimerAlarm({ id: timer.alarmId, endAt: timer.endAt, label, title, url: window.location.pathname + window.location.search })
    setNow(Date.now())
    setOpen(false)
    setMinutes('')
    setName('')
  }

  useEffect(() => {
    if (request) start(request.minutes, request.label)
    // A new request object is a new timer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request])

  // Timers lost when the app was closed come back from their backups: one still
  // running counts on, one that ended meanwhile rings now
  useEffect(() => {
    let cancelled = false
    void timerAlarmsOnThisDevice().then(alarms => {
      if (cancelled) return
      const known = new Set(readStored().map(timer => timer.alarmId))
      const lost = alarms.filter(alarm => !known.has(alarm.id))
      const back = lost
        .filter(alarm => new Date(alarm.fire_at).getTime() > Date.now())
        .map((alarm, index) => ({ id: Date.now() + index, endAt: new Date(alarm.fire_at).getTime(), label: alarm.label, alarmId: alarm.id }))
      if (back.length > 0) {
        setTimers(current => {
          const next = [...current, ...back]
          store(next)
          return next
        })
      }
      for (const alarm of lost) {
        if (new Date(alarm.fire_at).getTime() <= Date.now()) onDone(alarm.label, alarm.id)
      }
    })
    return () => { cancelled = true }
    // Once, when cook mode opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const running = timers.length > 0
  // The screen stays on while a timer runs: a phone gone dark cannot ring
  useScreenAwake(running)
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [running])

  // Each rings once (L-094): it is noted as rung, then taken off the list
  useEffect(() => {
    const ended = timers.filter(timer => now >= timer.endAt && !rungRef.current.has(timer.id))
    if (ended.length === 0) return
    for (const timer of ended) rungRef.current.add(timer.id)
    keep(timers.filter(timer => now < timer.endAt))
    for (const timer of ended) onDone(timer.label, timer.alarmId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timers, now, onDone])

  const clock = (timer: RunningTimer) => {
    const left = Math.max(0, Math.ceil((timer.endAt - now) / 1000))
    return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
  }

  return (
    <div className="fixed right-3 z-40 font-sans flex flex-col items-end gap-2 bottom-[184px] md:bottom-[140px]" data-testid="cook-corner-timer">
      {timers.map(timer => (
        <div key={timer.id} className="bg-primary text-white rounded-[--radius-card] shadow-lg px-3 py-2 flex items-center gap-3" data-testid="cook-timer">
          <div className="min-w-0">
            <p className="text-lg font-semibold leading-tight tabular-nums">{clock(timer)}</p>
            {timer.label && <p className="text-xs opacity-80 truncate max-w-[40vw]">{timer.label}</p>}
          </div>
          <button type="button" onClick={() => { keep(timers.filter(other => other.id !== timer.id)); if (timer.alarmId) void disarmTimerAlarm(timer.alarmId) }} className="text-xs underline opacity-90" aria-label="Stop this timer">Stop</button>
        </div>
      ))}
      {open ? (
        <form
          className="bg-surface border border-accent/30 rounded-[--radius-card] shadow-lg px-3 py-2 flex items-center gap-2 flex-wrap max-w-[92vw]"
          onSubmit={event => { event.preventDefault(); readyTimerSound(); start(Number(minutes), name.trim()) }}
        >
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            autoFocus
            value={minutes}
            onChange={event => setMinutes(event.target.value)}
            aria-label="Timer minutes"
            className="w-16 border border-accent/30 rounded px-2 py-1 text-sm bg-background text-text"
          />
          <span className="text-xs text-text/60">min</span>
          <input
            type="text"
            value={name}
            onChange={event => setName(event.target.value)}
            placeholder="for (optional)"
            aria-label="What the timer is for"
            maxLength={40}
            className="w-36 border border-accent/30 rounded px-2 py-1 text-sm bg-background text-text"
          />
          <button type="submit" className="bg-primary text-white rounded-[--radius-btn] px-3 py-1 text-sm font-semibold">Start</button>
          <button type="button" onClick={() => setOpen(false)} className="text-xs text-text/50 underline">Cancel</button>
        </form>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="bg-surface border border-accent/30 text-text rounded-full shadow-lg px-3 py-2 text-sm font-semibold">
          {running ? '+ Timer' : 'Timer'}
        </button>
      )}
    </div>
  )
}
