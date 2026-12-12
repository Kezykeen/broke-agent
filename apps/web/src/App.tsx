import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { RequireWallet } from './components/auth/RequireWallet'
import { AppLoader } from './components/shared/AppLoader'
import { ScrollToTop } from './components/shared/ScrollToTop'
import { ScrollToTopButton } from './components/shared/ScrollToTopButton'
import { LandingPage } from './pages/LandingPage'

const DashboardPage = lazy(async () => {
  const mod = await import('./pages/DashboardPage')
  return { default: mod.DashboardPage }
})

function AppShell() {
  return (
    <RequireWallet>
      <Suspense fallback={<AppLoader />}>
        <DashboardPage />
      </Suspense>
    </RequireWallet>
  )
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <ScrollToTopButton />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        {/* section + optional sub (plan id, or settings tab) */}
        <Route path="/app/:section/:sub?" element={<AppShell />} />
        <Route path="/app" element={<AppShell />} />
        <Route path="/application" element={<Navigate to="/app/overview" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}
