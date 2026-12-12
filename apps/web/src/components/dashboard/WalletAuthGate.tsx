import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Button } from '../ui/Button'
import { useBook } from '../../providers/BookProvider'
import { useToast } from '../../providers/ToastProvider'
import { humanizeError } from '../../functions/humanizeError'
import { formatWalletAddress } from '../../functions/formatWalletAddress'

export function WalletAuthGate() {
  const { confirmWalletAuth, walletAuthSigning, connectedAddress, userId } = useBook()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const address = connectedAddress ?? (userId !== 'anon' ? userId : '')
  const waiting = busy || walletAuthSigning

  return (
    <div className="flex min-h-[min(62vh,520px)] items-center justify-center py-8">
      <div className="w-full max-w-md rounded-[14px] border border-border bg-surface px-6 py-7 shadow-panel">
        <span className="grid size-10 place-items-center rounded-[10px] border border-border bg-surface-sunken text-brand">
          <ShieldCheck className="size-5" aria-hidden />
        </span>
        <h2 className="mt-4 text-xl font-semibold tracking-tight text-fg">
          {waiting ? 'Check your wallet' : 'Wallet sign-in was closed'}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-fg-soft">
          {waiting
            ? 'Approve the signature request in your wallet. This only signs you in.'
            : 'Your plans stay closed until this wallet signs in. The signature does not send a transaction or approve spending.'}
        </p>
        {address ? (
          <p className="mt-4 inline-flex rounded-full border border-border bg-bg px-2.5 py-1 font-mono text-[11px] text-fg-soft">
            {formatWalletAddress(address)}
          </p>
        ) : null}
        {dismissed && !waiting ? (
          <p className="mt-3 text-xs text-fg-warning">
            The wallet request was closed. Sign in when you are ready.
          </p>
        ) : null}
        <div className="mt-5">
          <Button
            size="md"
            loading={waiting}
            disabled={waiting}
            onClick={() => {
              setBusy(true)
              setDismissed(false)
              void confirmWalletAuth()
                .catch((err) => {
                  setDismissed(true)
                  toast.error(humanizeError(err, 'Could not sign in'), 'Wallet')
                })
                .finally(() => setBusy(false))
            }}
          >
            {waiting ? 'Waiting for wallet…' : 'Sign in'}
          </Button>
        </div>
      </div>
    </div>
  )
}

export function WalletAuthResume() {
  const { walletAuthNeeded, bookHydrating, confirmWalletAuth, walletAuthSigning } =
    useBook()
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  if (!walletAuthNeeded || bookHydrating) return null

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
