import { supabase } from './supabase'
import type { Json } from '../types/database.gen'

/**
 * Session-scoped gate: caps total reports and drops repeats of the same
 * message, so an error loop (e.g. expired session failing every query)
 * can't flood the table.
 */
export function createReportGate(maxReports: number) {
  const seen = new Set<string>()
  let count = 0
  return (message: string): boolean => {
    if (count >= maxReports) return false
    if (seen.has(message)) return false
    seen.add(message)
    count++
    return true
  }
}

const gate = createReportGate(20)

/**
 * Records a runtime error in client_errors. Fire-and-forget: never throws,
 * never blocks. Unauthenticated errors are dropped (RLS requires a user).
 */
export function reportError(source: string, error: unknown, context: Record<string, unknown> = {}) {
  void (async () => {
    try {
      // A Supabase error is a plain object, not an Error: keep its message and code
      const plain = error && typeof error === 'object' && !(error instanceof Error) ? error as { message?: unknown; code?: unknown; details?: unknown; hint?: unknown } : null
      const message = error instanceof Error
        ? error.message
        : plain && typeof plain.message === 'string'
          ? [plain.code, plain.message, plain.details, plain.hint].filter(part => typeof part === 'string' && part).join(' · ')
          // Any other object says nothing as a string ("[object Object]"): keep what it holds
          : plain
            ? JSON.stringify(plain).slice(0, 500)
            : String(error ?? '')
      if (!message || message === '{}') return
      // Two tabs of the app taking turns at the sign-in lock: harmless, and it filled the log
      if (message.includes("Lock broken by another request with the 'steal' option")) return
      // Check auth BEFORE spending a gate slot — unauthenticated errors can't be
      // reported (RLS), so counting them would burn the session budget on drops.
      const { data } = await supabase.auth.getSession()
      const userId = data.session?.user.id
      if (!userId) return
      if (!gate(message)) return
      await supabase.from('client_errors').insert({
        user_id: userId,
        source,
        message: message.slice(0, 1000),
        stack: error instanceof Error && error.stack ? error.stack.slice(0, 4000) : null,
        // Round-trip guarantees the payload is valid Json (drops undefined etc.)
        context: (JSON.parse(JSON.stringify(context)) ?? {}) as NonNullable<Json>,
        url: window.location.href,
        user_agent: navigator.userAgent,
      })
    } catch {
      // Error reporting must never become an error source itself
    }
  })()
}

/**
 * Installs window-level handlers for uncaught errors and unhandled
 * promise rejections. Call once at app startup.
 */
export function installGlobalErrorReporting() {
  window.addEventListener('error', e => {
    reportError('window.onerror', e.error ?? e.message)
  })
  window.addEventListener('unhandledrejection', e => {
    reportError('unhandledrejection', e.reason)
  })
}
