import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Button } from '../ui/Button'
import { useBook } from '../../providers/BookProvider'
import { useToast } from '../../providers/ToastProvider'
import { humanizeError } from '../../functions/humanizeError'
import { formatWalletAddress } from '../../functions/formatWalletAddress'

/**
 * Shown only when the wallet is connected and this browser has no session.
 * Continue opens the wallet's own confirmation request.
 */
export function WalletSignInPanel() {
  const {
    confirmWalletAuth,
    walletAuthSigning,
    connectedAddress,
    userId,
  } = useBook()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const waiting = busy || walletAuthSigning
  const address = connectedAddress ?? (userId !== 'anon' ? userId : '')

  return (
    <div className="flex min-h-[min(64vh,560px)] items-center justify-center px-2 py-10">
      <div className="w-full max-w-lg text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-fg-soft">
          {address ? formatWalletAddress(address) : 'Wallet connected'}
        </p>
        <h2 className="mt-3 text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
          {waiting ? 'Check your wallet' : 'Confirm access to continue'}
        </h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-fg-soft">
          {waiting
            ? 'Approve the request in your wallet. It only confirms this session.'
            : 'Your wallet is connected. Confirm access once, and this browser stays signed in afterwards.'}
        </p>
        <div className="mt-6 flex justify-center">
          <Button
            size="lg"
            loading={waiting}
            disabled={waiting}
            onClick={() => {
              setBusy(true)
              void confirmWalletAuth()
                .catch((err) => {
                  toast.error(humanizeError(err, 'Could not confirm access'), 'Wallet')
                })
                .finally(() => setBusy(false))
            }}
          >
            {waiting ? 'Waiting for wallet…' : 'Continue'}
            {waiting ? null : <ArrowRight className="size-4" aria-hidden />}
          </Button>
        </div>
      </div>
    </div>
  )
}
