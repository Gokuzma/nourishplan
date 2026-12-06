import { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider, QueryCache, MutationCache } from '@tanstack/react-query'
import { reportError } from './lib/errorReporting'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { useHousehold } from './hooks/useHousehold'
import { AuthPage } from './pages/AuthPage'
import { HouseholdSetup } from './pages/HouseholdSetup'
import { HouseholdPage } from './pages/HouseholdPage'
import { HomePage } from './pages/HomePage'
import { RecipesPage } from './pages/RecipesPage'
import { RecipePage } from './pages/RecipePage'
import { SettingsPage } from './pages/SettingsPage'
import { MemberTargetsPage } from './pages/MemberTargetsPage'
import { PlanPage } from './pages/PlanPage'
import NotFoundPage from './pages/NotFoundPage'
import OfflinePage from './pages/OfflinePage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { GuidePage } from './pages/GuidePage'
import { InventoryPage } from './pages/InventoryPage'
import { StockCheckPage } from './pages/StockCheckPage'
import { GroceryPage } from './pages/GroceryPage'
import { InsightsPage } from './pages/InsightsPage'
import { CookModePage } from './pages/CookModePage'
import { StandaloneCookPickerPage } from './pages/StandaloneCookPickerPage'
import { AppShell } from './components/layout/AppShell'
import { JoinHousehold } from './components/household/JoinHousehold'
import { InstallPrompt } from './components/log/InstallPrompt'
import { IdeasAndBugs } from './components/feedback/IdeasAndBugs'

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => reportError('query', error, { queryKey: query.queryKey }),
  }),
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) =>
      reportError('mutation', error, { mutationKey: mutation.options.mutationKey }),
  }),
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      retry: 1,
    },
  },
})

/**
 * Guard: redirect unauthenticated users to /auth.
 * Guard: redirect authenticated users without a household to /setup,
 * unless they are already on /setup or /join.
 */
function AuthGuard({ children }: { children: React.ReactNode }) {
  const { session, loading: authLoading } = useAuth()
  const { data: membership, isPending: householdLoading } = useHousehold()
  const location = useLocation()

  if (authLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="serif-italic text-2xl text-text/60">Loading…</p>
      </div>
    )
  }

  if (!session) {
    return <Navigate to="/auth" state={{ from: location }} replace />
  }

  if (householdLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="serif-italic text-2xl text-text/60">Loading…</p>
      </div>
    )
  }

  const isSetupRoute = location.pathname === '/setup' || location.pathname === '/join'
  if (!membership && !isSetupRoute) {
    return <Navigate to="/setup" replace />
  }

  return <>{children}</>
}

/**
 * Redirect already-authenticated users away from /auth.
 */
function GuestGuard({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth()
  const location = useLocation()
  if (loading) return null
  if (session) {
    const from = (location.state as { from?: Location })?.from
    const redirectTo = from ? `${from.pathname}${from.search}` : '/'
    return <Navigate to={redirectTo} replace />
  }
  return <>{children}</>
}

function JoinPage() {
  const navigate = useNavigate()
  const token = new URLSearchParams(window.location.search).get('invite') ?? undefined
  return (
    <div className="min-h-screen bg-background px-4 py-12 font-sans">
      <div className="mx-auto max-w-lg">
        <h1 className="mb-6 text-3xl font-bold text-primary">Join a Household</h1>
        <div className="rounded-card border border-accent/30 bg-surface p-6 shadow-sm">
          <JoinHousehold initialToken={token} onSuccess={() => navigate('/')} />
        </div>
      </div>
    </div>
  )
}

function AppRoutes() {
  return (
    <Routes>
      {/* Guest-only */}
      <Route
        path="/auth"
        element={
          <GuestGuard>
            <AuthPage />
          </GuestGuard>
        }
      />

      {/* Auth required, household not required */}
      <Route
        path="/setup"
        element={
          <AuthGuard>
            <HouseholdSetup />
          </AuthGuard>
        }
      />
      <Route
        path="/join"
        element={
          <AuthGuard>
            <JoinPage />
          </AuthGuard>
        }
      />

      {/* Auth + household required — wrapped in AppShell */}
      <Route
        element={
          <AuthGuard>
            <AppShell />
          </AuthGuard>
        }
      >
        {/* The Today dashboard is the home page */}
        <Route path="/" element={<Navigate to="/today" replace />} />
        <Route path="/today" element={<HomePage />} />
        <Route path="/recipes" element={<RecipesPage />} />
        <Route path="/recipes/:id" element={<RecipePage />} />
        <Route path="/household" element={<HouseholdPage />} />
        <Route path="/plan" element={<PlanPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/guide" element={<GuidePage />} />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/inventory/check" element={<StockCheckPage />} />
        <Route path="/grocery" element={<GroceryPage />} />
        <Route path="/insights" element={<InsightsPage />} />
        <Route path="/members/:id/targets" element={<MemberTargetsPage />} />
      </Route>

      {/* Cook Mode routes — outside AppShell, full-page experience (D-18, D-20) */}
      <Route
        element={
          <AuthGuard>
            <Outlet />
          </AuthGuard>
        }
      >
        <Route path="/cook" element={<StandaloneCookPickerPage />} />
        <Route path="/cook/session/:sessionId" element={<CookModePage />} />
        <Route path="/cook/:mealId" element={<CookModePage />} />
      </Route>

      {/* Public utility routes */}
      <Route path="/offline" element={<OfflinePage />} />
      <Route path="/auth/reset-password" element={<ResetPasswordPage />} />

      {/* Catch-all */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

function App() {
  useEffect(() => {
    const splash = document.getElementById('splash')
    if (!splash) return
    splash.classList.add('hidden')
    const onTransitionEnd = () => splash.remove()
    splash.addEventListener('transitionend', onTransitionEnd, { once: true })
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
          <InstallPrompt />
          <IdeasAndBugs />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

export default App
