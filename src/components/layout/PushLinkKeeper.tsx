import { useEffect } from 'react'
import { useAuth } from '../../hooks/useAuth'
import { useHousehold } from '../../hooks/useHousehold'
import { keepPushLinked } from '../../lib/push'

/**
 * Each time the app opens: the server is given this device's current push
 * address, so notifications keep reaching a phone that was given a new one.
 */
export function PushLinkKeeper() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const userId = session?.user.id
  const householdId = membership?.household_id
  useEffect(() => {
    if (!userId || !householdId) return
    keepPushLinked(userId, householdId).catch(() => {
      // Tried again the next time the app opens
    })
  }, [userId, householdId])
  return null
}
