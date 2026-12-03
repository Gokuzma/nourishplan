import { useEffect, useRef, useState } from 'react'

const STORE_KEY = 'cook-timer'

interface RunningTimer {
  endAt: number
  label: string
}

function readStored(): RunningTimer | null {
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORE_KEY) ?? 'null')
    return stored && typeof stored.endAt === 'number' ? stored : null
  } catch {
    return null
  }
}

function store(timer: RunningTimer | null) {
  try {
    if (timer) sessionStorage.setItem(STORE_KEY, JSON.stringify(timer))
    else sessionStorage.removeItem(STORE_KEY)
  } catch {
    // Not kept over a reload
  }
}

interface CookCornerTimerProps {
  /** A timer asked for from a step: its minutes and what it is for. A new object starts a new timer. */
  request: { minutes: number; label: string } | null
  onDone: (label: string) => void
}

/**
 * A kitchen timer the cook sets themselves, in the corner of cook mode. It
 * counts down whatever step is being worked on, and rings once when it ends.
 */
export function CookCornerTimer({ request, onDone }: CookCornerTimerProps) {
  const [timer, setTimer] = useState<RunningTimer | null>(readStored)
  const [minutes, setMinutes] = useState('')
  const [open, setOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const rungRef = useRef(0)

  function start(forMinutes: number, label: string) {
    if (!(forMinutes > 0)) return
    const next = { endAt: Date.now() + forMinutes * 60000, label }
    setTimer(next)
    store(next)
    setNow(Date.now())
    setOpen(false)
    setMinutes('')
  }

  function clear() {
    setTimer(null)
    store(null)
  }

  useEffect(() => {
    if (request) start(request.minutes, request.label)
    // A new request object is a new timer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request])

  const endAt = timer?.endAt
  useEffect(() => {
    if (!endAt) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [endAt])

  // Rings once: the timer is cleared as it ends
  useEffect(() => {
    if (!timer || now < timer.endAt || rungRef.current === timer.endAt) return
    rungRef.current = timer.endAt
    const label = timer.label
    clear()
    onDone(label)
  }, [timer, now, onDone])

  const left = timer ? Math.max(0, Math.ceil((timer.endAt - now) / 1000)) : 0
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`

  return (
    <div className="fixed left-3 z-40 font-sans" style={{ bottom: 84 }} data-testid="cook-corner-timer">
      {timer ? (
        <div className="bg-primary text-white rounded-[--radius-card] shadow-lg px-3 py-2 flex items-center gap-3">
          <div className="min-w-0">
            <p className="text-lg font-semibold leading-tight tabular-nums">{clock}</p>
            {timer.label && <p className="text-xs opacity-80 truncate max-w-[40vw]">{timer.label}</p>}
          </div>
          <button type="button" onClick={clear} className="text-xs underline opacity-90" aria-label="Stop the timer">Stop</button>
        </div>
      ) : open ? (
        <form
          className="bg-surface border border-accent/30 rounded-[--radius-card] shadow-lg px-3 py-2 flex items-center gap-2"
          onSubmit={event => { event.preventDefault(); start(Number(minutes), '') }}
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
          <button type="submit" className="bg-primary text-white rounded-[--radius-btn] px-3 py-1 text-sm font-semibold">Start</button>
          <button type="button" onClick={() => setOpen(false)} className="text-xs text-text/50 underline">Cancel</button>
        </form>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="bg-surface border border-accent/30 text-text rounded-full shadow-lg px-3 py-2 text-sm font-semibold">
          Timer
        </button>
      )}
    </div>
  )
}
