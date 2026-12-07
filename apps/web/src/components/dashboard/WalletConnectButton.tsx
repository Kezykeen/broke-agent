import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAccount, useConnect, useDisconnect } from 'wagmi'
import { Button } from '../ui/Button'
import { useBook } from '../../providers/BookProvider'

export function WalletConnectButton() {
  const { address, isConnected, isConnecting } = useAccount()
  const { connect, connectors, isPending } = useConnect()
  const { disconnect } = useDisconnect()
  const navigate = useNavigate()
  const { setConnectedAddress } = useBook()

  useEffect(() => {
    setConnectedAddress(address)
  }, [address, setConnectedAddress])

  if (isConnected && address) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          disconnect()
          navigate('/', { replace: true })
        }}
        className="font-mono text-[11px] normal-case tracking-normal"
      >
        {address.slice(0, 6)}…{address.slice(-4)}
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
        if (connector) connect({ connector })
      }}
    >
      {busy ? 'Connecting…' : 'Connect Base'}
    </Button>
  )
}
