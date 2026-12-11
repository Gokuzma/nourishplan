import { createContext, useContext, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryPersister } from '../lib/queryPersist'

interface AuthContextValue {
  session: Session | null
  loading: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  loading: true,
  signOut: async () => {},
})

/** Where supabase-js keeps the sign-in on this device (its default key). */
const SAVED_SESSION_KEY = `sb-${new URL(import.meta.env.VITE_SUPABASE_URL as string).hostname.split('.')[0]}-auth-token`

/**
 * The sign-in saved on this device, read straight from storage. getSession()
 * renews an expired one with the server first (the token lasts an hour), which
 * held every page back for seconds when the app was opened after a while. The
 * pages only need to know who it is to show what was kept on the device;
 * their requests still wait for the renewed token.
 */
function savedSession(): Session | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(SAVED_SESSION_KEY) ?? 'null')
    return parsed?.user?.id && parsed?.refresh_token ? (parsed as Session) : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(savedSession)
  const [loading, setLoading] = useState(() => savedSession() === null)

  useEffect(() => {
    // getSession() returns the session saved on this device without asking the
    // server. Start with it straight away, so the pages begin loading at once,
    // and check it with the server alongside (getUser). Only when the server
    // says the account is gone (a 4xx, not a network failure or a slow server)
    // sign out and clear what was loaded.
    const startedSignedIn = savedSession() !== null
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      setSession(session)
      setLoading(false)
      if (!session) {
        // The saved sign-in could not be renewed: drop what was shown from it
        if (startedSignedIn) {
          queryClient.clear()
          await queryPersister.removeClient()
        }
        return
      }
      supabase.auth.getUser().then(async ({ error }) => {
        const status = (error as { status?: number } | null)?.status ?? 0
        if (error && status >= 400 && status < 500) {
          await supabase.auth.signOut()
          queryClient.clear()
          await queryPersister.removeClient()
          setSession(null)
        }
      })
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })

    return () => subscription.unsubscribe()
  }, [queryClient])

  async function signOut() {
    await supabase.auth.signOut()
    queryClient.clear()
    // The copy kept on this device goes too, so the next person to sign in starts clean
    // A browser without device storage (some private windows) still signs out
    try {
      await queryPersister.removeClient()
    } catch {
      // nothing kept to remove
    }
    setSession(null)
  }

  return (
    <AuthContext.Provider value={{ session, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components -- tests mock useAuth through this module; moving it would bypass those mocks
export function useAuth() {
  return useContext(AuthContext)
}
