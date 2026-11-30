import { useState } from 'react'
import { checkForUpdate } from '../../lib/appUpdate'

type Status = 'idle' | 'checking' | 'updating' | 'current'

/**
 * "Check for update": asks for a newer version of the app now, instead of
 * waiting for the next time it is opened. A newer version loads by itself;
 * where that cannot be asked for (no offline support), the page is reloaded.
 */
export function AppUpdateSection() {
  const [status, setStatus] = useState<Status>('idle')
  const builtAt = new Date(__APP_BUILT_AT__)

  async function handleCheck() {
    setStatus('checking')
    const result = await checkForUpdate()
    if (result === 'unavailable') {
      window.location.reload()
      return
    }
    setStatus(result)
  }

  return (
    <div style={{ padding: '14px 0' }}>
      <button onClick={handleCheck} disabled={status === 'checking' || status === 'updating'} className="btn btn-sm">
        Check for update
      </button>
      <p className="mt-2 text-xs text-text/50" role="status">
        {status === 'checking' && 'Checking…'}
        {status === 'updating' && 'New version found. Loading it now…'}
        {status === 'current' && 'You have the latest version. '}
        {(status === 'idle' || status === 'current') &&
          `This version is from ${builtAt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.`}
      </p>
    </div>
  )
}
