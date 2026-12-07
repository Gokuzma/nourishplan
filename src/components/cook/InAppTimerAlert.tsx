export interface TimerAlert {
  id: number
  stepText: string
  mealName: string
  /** Its backup notifications, stopped with it. */
  alarmId?: string
}

interface InAppTimerAlertProps {
  alerts: TimerAlert[]
  onDismiss: (id: number) => void
}

// Timers that have ended: each stays, ringing, until the cook stops it
export function InAppTimerAlert({ alerts, onDismiss }: InAppTimerAlertProps) {
  if (alerts.length === 0) return null

  return (
    <div className="fixed top-0 inset-x-0 z-50 p-4 flex flex-col items-center gap-2 pointer-events-none">
      {alerts.map(alert => (
        <div
          key={alert.id}
          role="alert"
          className="bg-primary text-white rounded-[--radius-card] shadow-xl px-4 py-3 flex items-center gap-3 w-full max-w-sm pointer-events-auto"
          data-testid="timer-alert"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 01-3.46 0"/>
          </svg>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold">Timer done</p>
            <p className="text-xs opacity-80 truncate">{alert.mealName}: {alert.stepText}</p>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(alert.id)}
            className="bg-white text-primary rounded-[--radius-btn] px-4 py-2 text-sm font-semibold flex-shrink-0"
          >
            Stop
          </button>
        </div>
      ))}
    </div>
  )
}
