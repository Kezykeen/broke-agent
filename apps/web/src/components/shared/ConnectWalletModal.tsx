import type { Connector } from 'wagmi'
import { Badge } from '../ui/Badge'
import { Dialog } from '../ui/Dialog'
import {
  isBaseAccountConnector,
  walletConnectorHint,
} from '../../functions/walletConnectors'
import { cn } from '../../lib/cn'

type ConnectWalletModalProps = {
  open: boolean
  onClose: () => void
  options: Connector[]
  busy: boolean
  pendingConnectorId: string | null
  error: Error | null
  onConnect: (connector: Connector) => void
}

export function ConnectWalletModal({
  open,
  onClose,
  options,
  busy,
  pendingConnectorId,
  error,
  onConnect,
}: ConnectWalletModalProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Connect wallet"
      description="Pick a wallet on this device. Spend limits only work with Base Account — other wallets can browse the book."
    >
      {options.length === 0 ? (
        <p className="text-sm text-fg-soft">
          No wallets detected. Install a browser wallet or use Base Account.
        </p>
      ) : (
        <ul className="space-y-2">
          {options.map((connector) => {
            const recommended = isBaseAccountConnector(connector)
            const pending = busy && pendingConnectorId === connector.id
            return (
              <li key={connector.uid}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onConnect(connector)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-[10px] border border-border bg-surface-sunken/40 px-3 py-3 text-left transition-colors',
                    'hover:border-border-strong hover:bg-surface-raised',
                    'disabled:pointer-events-none disabled:opacity-50',
                    pending && 'border-brand/40',
                  )}
                >
                  <WalletIcon connector={connector} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-fg">
                        {connector.name}
                      </span>
                      {recommended ? (
                        <Badge
                          tone="brand"
                          className="normal-case tracking-normal"
                        >
                          Recommended
                        </Badge>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-fg-soft">
                      {pending
                        ? 'Connecting…'
                        : walletConnectorHint(connector)}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {error ? (
        <p className="mt-3 font-mono text-[11px] text-danger">{error.message}</p>
      ) : null}
    </Dialog>
  )
}

function WalletIcon({ connector }: { connector: Connector }) {
  if (connector.icon) {
    return (
      <img
        src={connector.icon}
        alt=""
        className="size-9 shrink-0 rounded-[8px] border border-border bg-surface object-contain p-1"
      />
    )
  }

  const initials = connector.name.slice(0, 2).toUpperCase()
  return (
    <span
      className="grid size-9 shrink-0 place-items-center rounded-[8px] border border-border bg-surface font-mono text-[11px] text-fg-soft"
      aria-hidden
    >
      {initials}
    </span>
  )
}
