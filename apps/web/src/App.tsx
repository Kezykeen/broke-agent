import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { RequireWallet } from './components/auth/RequireWallet'
import { AppLoader } from './components/shared/AppLoader'
import { LandingPage } from './pages/LandingPage'

const DashboardPage = lazy(async () => {
  const mod = await import('./pages/DashboardPage')
  return { default: mod.DashboardPage }
})

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route
        path="/app/:section?"
        element={
          <RequireWallet>
            <Suspense fallback={<AppLoader />}>
              <DashboardPage />
            </Suspense>
          </RequireWallet>
        }
      />
      <Route path="/application" element={<Navigate to="/app/overview" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
