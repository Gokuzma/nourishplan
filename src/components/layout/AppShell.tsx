import { Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import { TabBar } from './TabBar'
import { Sidebar } from './Sidebar'
import { OfflineBanner } from '../log/OfflineBanner'
import { MemberNotices } from './MemberNotices'
import { PushLinkKeeper } from './PushLinkKeeper'

export function AppShell() {
  return (
    <div className="flex min-h-screen bg-background">
      {/* Sidebar — hidden on mobile, visible on md+ */}
      <Sidebar />

      {/* Main content area — min-w-0 prevents flex child from expanding past viewport when nested overflow-x-scroll content (e.g. DayCarousel) has wide intrinsic size */}
      <main className="flex-1 min-w-0 pb-16 md:pb-0">
        <OfflineBanner />
        <MemberNotices />
        <PushLinkKeeper />
        {/* A page being fetched for the first time: the menu stays put */}
        <Suspense fallback={<p className="serif-italic px-4 md:px-8 pt-6" style={{ fontSize: 16, color: 'var(--ink-soft)' }}>Loading…</p>}>
          <Outlet />
        </Suspense>
      </main>

      {/* TabBar — visible on mobile only */}
      <TabBar />
    </div>
  )
}
