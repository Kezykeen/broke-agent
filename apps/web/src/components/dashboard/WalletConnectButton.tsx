import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAccount, useConnect, useDisconnect } from 'wagmi'
import { Button } from '../ui/Button'
import { humanizeError } from '../../functions/humanizeError'
import { useToast } from '../../providers/ToastProvider'
import { markWalletLoginIntent, clearWalletAuth } from '../../lib/walletAuth'
import { closeWalletSession } from '../../lib/bookApi'

export function WalletConnectButton() {
  const { address, isConnected, isConnecting } = useAccount()
  const { connect, connectors, isPending, error, reset } = useConnect()
  const { disconnect } = useDisconnect()
  const navigate = useNavigate()
  const toast = useToast()
  const toastedError = useRef<string | null>(null)
  const connecting = useRef(false)

  useEffect(() => {
    if (!connecting.current || !error) return
    const key = error.message
    if (toastedError.current === key) return
    toastedError.current = key
    connecting.current = false
    toast.error(humanizeError(error, 'Could not connect wallet'), 'Wallet')
    reset()
  }, [error, toast, reset])

  if (isConnected && address) {
    return (
      <Button
        variant="ghost"
        size="sm"
        className="border border-border bg-transparent text-fg-soft hover:border-border-strong hover:bg-surface hover:text-fg"
        onClick={() => {
          clearWalletAuth()
          void closeWalletSession()
          disconnect()
          navigate('/', { replace: true })
        }}
      >
        Disconnect
      </Button>
    )
  }

  const connector = connectors[0]
  const busy = isConnecting || isPending

  return (
    <Button
      size="sm"
      disabled={!connector || busy}
      onClick={() => {
        if (!connector) return
        connecting.current = true
        toastedError.current = null
        reset()
        markWalletLoginIntent()
        connect({ connector })
      }}
    >
      {busy ? 'Connecting…' : 'Connect Base'}
    </Button>
  )
}
