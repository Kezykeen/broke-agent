import { useState } from 'react'
import { Button } from '../ui/Button'
import { useBook } from '../../providers/BookProvider'
import { useToast } from '../../providers/ToastProvider'
import { humanizeError } from '../../functions/humanizeError'

export function WalletAuthBanner() {
  const { walletAuthNeeded, confirmWalletAuth } = useBook()
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  if (!walletAuthNeeded) return null

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-border bg-surface px-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-fg">Confirm your wallet</p>
        <p className="mt-0.5 text-xs text-fg-soft">
          Your wallet is connected. Confirm once to load your plans.
        </p>
      </div>
      <Button
        size="sm"
        loading={busy}
        onClick={() => {
          setBusy(true)
          void confirmWalletAuth()
            .catch((err) => {
              toast.error(humanizeError(err, 'Could not confirm wallet'), 'Wallet')
            })
            .finally(() => setBusy(false))
        }}
      >
        Confirm wallet
      </Button>
    </div>
  )
}
