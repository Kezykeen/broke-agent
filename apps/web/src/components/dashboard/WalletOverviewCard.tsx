import type { ReactNode } from 'react'
import { Copy, RefreshCw, Wallet } from 'lucide-react'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { CountUpValue } from '../shared/CountUpValue'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { formatNetworkLabel } from '../../functions/formatNetworkLabel'
import { useToast } from '../../providers/ToastProvider'
import { cn } from '../../lib/cn'

export function WalletOverviewCard({
  connectedAddress,
  network,
  chainUsdcBalance,
  allowanceLeft,
  periodCap,
  spendOnChain,
  bookValue,
  onRefresh,
}: {
  connectedAddress?: string
  network?: string
  chainUsdcBalance: bigint | null
  allowanceLeft: bigint
  periodCap: bigint
  spendOnChain: boolean
  bookValue: bigint
  onRefresh: () => void
}) {
  const toast = useToast()
  const networkLabel = formatNetworkLabel(network)
  const usdc =
    chainUsdcBalance != null ? Number(chainUsdcBalance) / 1e6 : null
  const capLeft = Number(allowanceLeft) / 1e6
  const book = Number(bookValue) / 1e6

  async function copyAddress() {
    if (!connectedAddress) return
    try {
      await navigator.clipboard.writeText(connectedAddress)
      toast.success('Address copied', 'Wallet')
    } catch {
      toast.error('Could not copy address', 'Wallet')
    }
  }

  return (
    <Card elevated className="h-full">
      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-border bg-brand-soft text-brand">
            <Wallet className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <CardTitle>Your wallet</CardTitle>
            <p className="mt-0.5 text-sm text-fg-soft">
              Connected on {networkLabel}
            </p>
          </div>
        </div>
        <Badge tone={connectedAddress ? 'success' : 'warning'}>
          {connectedAddress ? 'Linked' : 'Guest'}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 rounded-[8px] border border-border bg-surface-sunken px-3 py-2">
          <p className="min-w-0 flex-1 truncate font-mono text-xs text-fg">
            {connectedAddress ??
              'Connect a wallet in the header to link this book'}
          </p>
          {connectedAddress && (
            <Button
              size="sm"
              variant="ghost"
              aria-label="Copy address"
              onClick={() => void copyAddress()}
            >
              <Copy className="size-3.5" />
            </Button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          <Metric
            label="USDC"
            value={
              usdc != null ? (
                <CountUpValue target={usdc} decimals={2} prefix="" />
              ) : (
                '—'
              )
            }
            hint={connectedAddress ? 'In wallet' : 'Connect'}
            emphasize
          />
          <Metric
            label="Spend left"
            value={<CountUpValue target={capLeft} decimals={2} />}
            hint={
              spendOnChain
                ? 'This period'
                : `Of ${formatUsdc(periodCap)}`
            }
          />
          <Metric
            label="Book"
            value={<CountUpValue target={book} decimals={2} prefix="$" />}
            hint="Live marks"
          />
        </div>

        <Button
          size="sm"
          variant="outline"
          className="gap-2"
          onClick={onRefresh}
        >
          <RefreshCw className="size-3.5" aria-hidden />
          Refresh balances
        </Button>
      </CardContent>
    </Card>
  )
}

function Metric({
  label,
  value,
  hint,
  emphasize,
}: {
  label: string
  value: ReactNode
  hint: string
  emphasize?: boolean
}) {
  return (
    <div
      className={cn(
        'rounded-[8px] border border-border px-2.5 py-2',
        emphasize && 'border-brand/25 bg-brand-soft/30',
      )}
    >
      <p className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">
        {label}
      </p>
      <p className="mt-0.5 font-mono text-lg font-semibold tracking-tight tabular-nums sm:text-xl">
        {value}
      </p>
      <p className="mt-0.5 text-[10px] text-fg-disabled">{hint}</p>
    </div>
  )
}
