import { type ReactNode, useEffect } from 'react'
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

  useEffect(() => {
    if (isConnecting || isReconnecting) return
    if (!isConnected) {
      navigate('/', { replace: true })
    }
  }, [isConnected, isConnecting, isReconnecting, navigate])

  if (isConnecting || isReconnecting) {
    return <AppLoader />
  }

  if (!isConnected) {
    return <Navigate to="/" replace />
  }

  return children
}
