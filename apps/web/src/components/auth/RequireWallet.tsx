import { type ReactNode, useEffect, useRef } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAccount } from 'wagmi'
import { AppLoader } from '../shared/AppLoader'

/**
 * /app requires a connected wallet.
 * Not connected → landing (no interstitial connect page).
 * Disconnect while in-app → landing.
 * While the wallet reconnects (e.g. after a refresh) show the same AppLoader
 * the dashboard uses, so a refresh shows one loader, not two.
 */
export function RequireWallet({ children }: { children: ReactNode }) {
  const { isConnected, isConnecting, isReconnecting } = useAccount()
  const navigate = useNavigate()
  const seenConnected = useRef(false)
  if (isConnected) seenConnected.current = true

  useEffect(() => {
    if (isConnecting || isReconnecting) return
    if (isConnected) return
    // Reconnect can report disconnected for a moment. Keep the session open
    // through that gap instead of sending the user back to connect again.
    const wait = seenConnected.current ? 2000 : 0
    const timer = window.setTimeout(() => {
      navigate('/', { replace: true })
    }, wait)
    return () => window.clearTimeout(timer)
  }, [isConnected, isConnecting, isReconnecting, navigate])

  if (isConnecting || isReconnecting || (!isConnected && seenConnected.current)) {
    return <AppLoader />
  }

  if (!isConnected) {
    return <Navigate to="/" replace />
  }

  return children
}
