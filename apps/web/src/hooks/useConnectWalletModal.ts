import { useCallback, useEffect, useState } from 'react'
import { useAccount, useConnect, useConnectors } from 'wagmi'
import { dedupeWalletConnectors } from '../functions/walletConnectors'

export function useConnectWalletModal() {
  const [open, setOpen] = useState(false)
  const { isConnected, isConnecting } = useAccount()
  const { connect, isPending, error, reset, variables } = useConnect()
  const connectors = useConnectors()
  const options = dedupeWalletConnectors(connectors)

  const close = useCallback(() => {
    setOpen(false)
    reset()
  }, [reset])

  const openModal = useCallback(() => {
    reset()
    setOpen(true)
  }, [reset])

  useEffect(() => {
    if (open && isConnected) close()
  }, [open, isConnected, close])

  const pendingConnector = variables?.connector
  const pendingConnectorId =
    pendingConnector &&
    typeof pendingConnector === 'object' &&
    'id' in pendingConnector &&
    typeof pendingConnector.id === 'string'
      ? pendingConnector.id
      : null

  return {
    open,
    openModal,
    close,
    options,
    connect,
    busy: isConnecting || isPending,
    pendingConnectorId,
    error,
  }
}
