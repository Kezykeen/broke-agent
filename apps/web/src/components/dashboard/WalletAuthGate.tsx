import { useState } from 'react'
import { Button } from '../ui/Button'
import { useBook } from '../../providers/BookProvider'
import { useToast } from '../../providers/ToastProvider'
import { humanizeError } from '../../functions/humanizeError'

/** Shown only after the wallet popup was closed, so sign-in can be opened again. */
export function WalletAuthResume() {
  const { walletAuthNeeded, confirmWalletAuth, walletAuthSigning } = useBook()
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  if (!walletAuthNeeded) return null

  return (
    <Button
      size="sm"
      variant="outline"
      loading={busy || walletAuthSigning}
      onClick={() => {
        setBusy(true)
        void confirmWalletAuth()
          .catch((err) => {
            toast.error(humanizeError(err, 'Could not sign in'), 'Wallet')
          })
          .finally(() => setBusy(false))
      }}
    >
      Sign in
    </Button>
  )
}
