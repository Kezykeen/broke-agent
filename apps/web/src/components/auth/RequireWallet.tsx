import { type ReactNode, useEffect } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAccount } from 'wagmi'

/**
 * /app requires a connected wallet.
 * Not connected → landing (no interstitial connect page).
 * Disconnect while in-app → landing.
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
    return (
      <div className="grid min-h-dvh place-items-center bg-bg text-fg">
        <p className="font-mono text-sm text-fg-soft">Checking wallet…</p>
      </div>
    )
  }

  if (!isConnected) {
    return <Navigate to="/" replace />
  }

  return children
}
