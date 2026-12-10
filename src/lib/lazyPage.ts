import { lazy, type ComponentType } from 'react'
import { CouldNotLoad } from '../components/layout/CouldNotLoad'

const RELOADED_AT_KEY = 'page-file-reloaded-at'

/**
 * A page loaded when it is first opened, so the app starts with less to
 * download. After a deploy, a tab still open asks for a page file that is no
 * longer there: the app is reloaded once to pick up the new one. If that does
 * not help (offline, say) the page says so, with a Reload button.
 */
export function lazyPage(load: () => Promise<ComponentType>) {
  return lazy(async () => {
    try {
      return { default: await load() }
    } catch {
      const reloadedAt = Number(sessionStorage.getItem(RELOADED_AT_KEY) ?? 0)
      if (navigator.onLine && Date.now() - reloadedAt > 30_000) {
        sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()))
        window.location.reload()
        // Never settles: the reload takes over
        return new Promise<{ default: ComponentType }>(() => {})
      }
      return { default: CouldNotLoad }
    }
  })
}
