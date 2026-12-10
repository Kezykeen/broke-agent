import { useNavigate } from 'react-router-dom'
import { useAccount, useDisconnect } from 'wagmi'
import { ConnectWalletModal } from '../shared/ConnectWalletModal'
import { Button } from '../ui/Button'
import { useConnectWalletModal } from '../../hooks/useConnectWalletModal'

export function WalletConnectButton() {
  const { address, isConnected } = useAccount()
  const { disconnect } = useDisconnect()
  const navigate = useNavigate()
  const {
    open,
    openModal,
    close,
    options,
    connect,
    busy,
    pendingConnectorId,
    error,
  } = useConnectWalletModal()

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

  return (
    <>
      <Button size="sm" disabled={busy} onClick={openModal}>
        {busy ? 'Connecting…' : 'Connect wallet'}
      </Button>
      <ConnectWalletModal
        open={open}
        onClose={close}
        options={options}
        busy={busy}
        pendingConnectorId={pendingConnectorId}
        error={error}
        onConnect={(connector) => connect({ connector })}
      />
    </>
  )
}
