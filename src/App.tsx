import { Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { QueryClient, QueryCache, MutationCache } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { PERSIST_BUSTER, PERSIST_MAX_AGE_MS, queryPersister, shouldPersistQuery } from './lib/queryPersist'
import { reportError } from './lib/errorReporting'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { useHousehold } from './hooks/useHousehold'
import { AuthPage } from './pages/AuthPage'
import { HomePage } from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'
import { lazyPage } from './lib/lazyPage'
import OfflinePage from './pages/OfflinePage'
import { AppShell } from './components/layout/AppShell'
import { JoinHousehold } from './components/household/JoinHousehold'
import { InstallPrompt } from './components/log/InstallPrompt'
import { IdeasAndBugs } from './components/feedback/IdeasAndBugs'

// Pages other than sign-in and Today are fetched the first time they are opened
const HouseholdSetup = lazyPage(() => import('./pages/HouseholdSetup').then(module => module.HouseholdSetup))
const HouseholdPage = lazyPage(() => import('./pages/HouseholdPage').then(module => module.HouseholdPage))
const RecipesPage = lazyPage(() => import('./pages/RecipesPage').then(module => module.RecipesPage))
const RecipePage = lazyPage(() => import('./pages/RecipePage').then(module => module.RecipePage))
const SideNeedsPage = lazyPage(() => import('./pages/SideNeedsPage').then(module => module.SideNeedsPage))
const SettingsPage = lazyPage(() => import('./pages/SettingsPage').then(module => module.SettingsPage))
const MemberTargetsPage = lazyPage(() => import('./pages/MemberTargetsPage').then(module => module.MemberTargetsPage))
const PlanPage = lazyPage(() => import('./pages/PlanPage').then(module => module.PlanPage))
const ResetPasswordPage = lazyPage(() => import('./pages/ResetPasswordPage').then(module => module.ResetPasswordPage))
const GuidePage = lazyPage(() => import('./pages/GuidePage').then(module => module.GuidePage))
const InventoryPage = lazyPage(() => import('./pages/InventoryPage').then(module => module.InventoryPage))
const StockCheckPage = lazyPage(() => import('./pages/StockCheckPage').then(module => module.StockCheckPage))
const GroceryPage = lazyPage(() => import('./pages/GroceryPage').then(module => module.GroceryPage))
const InsightsPage = lazyPage(() => import('./pages/InsightsPage').then(module => module.InsightsPage))
const CookModePage = lazyPage(() => import('./pages/CookModePage').then(module => module.CookModePage))
const StandaloneCookPickerPage = lazyPage(() => import('./pages/StandaloneCookPickerPage').then(module => module.StandaloneCookPickerPage))

function PageLoading() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <p className="serif-italic text-2xl text-text/60">Loading…</p>
    </div>
  )
}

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
      // Kept in memory as long as the copy on the device is, so a restored page stays
      gcTime: PERSIST_MAX_AGE_MS,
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
  const { data: membership, isPending: householdLoading, isError: householdFailed, refetch: retryHousehold } = useHousehold()
  const location = useLocation()

  // While the household can't be read (no connection, or the database is
  // restarting), keep trying every 15 seconds
  useEffect(() => {
    if (!householdFailed || membership) return
    const timer = setInterval(() => { void retryHousehold() }, 15_000)
    return () => clearInterval(timer)
  }, [householdFailed, membership, retryHousehold])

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

  // A failed read is not "no household": sending them to /setup here could
  // lead to a second household being made while the database is unreachable
  if (householdFailed && !membership) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 px-6 text-center font-sans">
        <p className="serif-italic text-2xl text-text/70">Can't reach NourishPlan right now</p>
        <p className="text-sm text-text/60 max-w-sm">Your household and plans are safe. This page will keep trying, or you can try again now.</p>
        <button
          type="button"
          onClick={() => { void retryHousehold() }}
          className="px-4 py-2 rounded-[var(--radius-btn)] border border-accent/40 text-sm text-text hover:bg-primary/10"
        >
          Try again
        </button>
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
    <Suspense fallback={<PageLoading />}>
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
        <Route path="/recipes/sides" element={<SideNeedsPage />} />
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
    </Suspense>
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
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister: queryPersister,
        maxAge: PERSIST_MAX_AGE_MS,
        buster: PERSIST_BUSTER,
        dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
      }}
      // The copy on the device shows at once, but it may be out of date (a change
      // made on another device, or since the page was last open): read everything
      // afresh behind it, so a reload always ends on what is saved
      onSuccess={() => queryClient.invalidateQueries()}
    >
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
          <InstallPrompt />
          <IdeasAndBugs />
        </AuthProvider>
      </BrowserRouter>
    </PersistQueryClientProvider>
  )
}

export default App
