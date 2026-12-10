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

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // getSession() returns the session saved on this device without asking the
    // server. Start with it straight away, so the pages begin loading at once,
    // and check it with the server alongside (getUser). Only when the server
    // says the account is gone (a 4xx, not a network failure or a slow server)
    // sign out and clear what was loaded.
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setLoading(false)
      if (!session) return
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
    await queryPersister.removeClient()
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
