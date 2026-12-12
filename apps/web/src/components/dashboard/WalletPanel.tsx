import { useMemo, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowDownRight,
  ArrowUpRight,
  Copy,
  RefreshCw,
  Wallet,
} from 'lucide-react'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { CountUpValue } from '../shared/CountUpValue'
import { useBook } from '../../providers/BookProvider'
import { computeWalletMetrics } from '../../functions/walletMetrics'
import { overviewSpend } from '../../functions/overviewWallet'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { formatNetworkLabel } from '../../functions/formatNetworkLabel'
import { useWalletConfig } from '../../hooks/useWalletConfig'
import { planPath, appPath } from '../../data/dashboardNav'
import { useToast } from '../../providers/ToastProvider'
import { cn } from '../../lib/cn'

export function WalletPanel() {
  const navigate = useNavigate()
  const toast = useToast()
  const walletConfig = useWalletConfig()
  const {
    buckets,
    activeBucketId,
    trades,
    receipts,
    budget,
    snapshot,
    connectedAddress,
    chainUsdcBalance,
    refreshSnapshot,
    bookHydrating,
    capSpendOffsetByBucket,
  } = useBook()

  const walletSpend = useMemo(
    () =>
      overviewSpend({
        buckets,
        trades,
        offsets: capSpendOffsetByBucket,
        activeId: activeBucketId,
        snapshot,
      }),
    [buckets, trades, capSpendOffsetByBucket, activeBucketId, snapshot],
  )

  const metrics = useMemo(
    () =>
      computeWalletMetrics({
        buckets,
        trades,
        receipts,
        budget,
        chainUsdc: chainUsdcBalance,
        spendLeft: walletSpend.allowanceLeft,
        periodCap: walletSpend.periodCap,
        spendAuthorized: walletSpend.authorized,
      }),
    [
      buckets,
      trades,
      receipts,
      budget,
      chainUsdcBalance,
      walletSpend.allowanceLeft,
      walletSpend.authorized,
      walletSpend.periodCap,
    ],
  )

  const spendLeftUsdc = Number(metrics.spendLeft) / 1e6
  const usdc =
    metrics.usdcInWallet != null ? Number(metrics.usdcInWallet) / 1e6 : null
  const bookNav = Number(metrics.bookNav) / 1e6
  const deployed = Number(metrics.totalDeployed) / 1e6
  const returned = Number(metrics.totalReturned) / 1e6
  const net = Number(metrics.netTradingFlow) / 1e6
  const dataSpend = Number(metrics.dataSpend) / 1e6
  const dataLeft = Number(metrics.dataBudgetLeft) / 1e6
  const networkLabel = formatNetworkLabel(walletConfig.data?.network)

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
    <div className="space-y-4 animate-fade-in">
      <Card elevated>
        <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-brand/25 bg-brand-soft text-brand">
              <Wallet className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <CardTitle>Wallet</CardTitle>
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
                'Connect Base in the header to link a wallet'}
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
          <Button
            size="sm"
            variant="outline"
            className="gap-2"
            disabled={bookHydrating}
            onClick={() => {
              refreshSnapshot()
              toast.info('Balances updated', 'Wallet')
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden />
            Refresh balances
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="USDC in wallet"
          value={
            usdc != null ? (
              <CountUpValue target={usdc} decimals={2} prefix="" />
            ) : (
              '—'
            )
          }
          hint="On-chain balance"
          emphasize
        />
        <MetricCard
          label="Book NAV"
          value={<CountUpValue target={bookNav} decimals={2} prefix="$" />}
          hint={`${metrics.openPlanCount} open plan${metrics.openPlanCount === 1 ? '' : 's'}`}
        />
        <MetricCard
          label="Spend left"
          value={<CountUpValue target={spendLeftUsdc} decimals={2} />}
          hint={
            metrics.spendAuthorized
              ? `Of ${formatUsdc(metrics.periodCap)} live caps`
              : metrics.openCaps > 0n
                ? `Open caps ${formatUsdc(metrics.openCaps)}`
                : 'No live limit'
          }
        />
        <MetricCard
          label="Live plans"
          value={String(metrics.livePlanCount)}
          hint={`${metrics.openPlanCount} open total`}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card elevated>
          <CardHeader className="pb-3">
            <CardTitle>Trading flow</CardTitle>
            <p className="mt-0.5 text-sm text-fg-soft">
              USDC moved through filled trades across every plan.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <FlowStat
                label="Deployed"
                value={deployed}
                icon={<ArrowUpRight className="size-3.5" aria-hidden />}
                tone="out"
              />
              <FlowStat
                label="Returned"
                value={returned}
                icon={<ArrowDownRight className="size-3.5" aria-hidden />}
                tone="in"
              />
            </div>
            <div className="rounded-[10px] border border-border bg-surface-sunken/50 px-4 py-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">
                Net flow
              </p>
              <p
                className={cn(
                  'mt-1 font-mono text-2xl font-semibold tabular-nums tracking-tight',
                  net > 0
                    ? 'text-brand'
                    : net < 0
                      ? 'text-danger'
                      : 'text-fg',
                )}
              >
                <CountUpValue
                  target={net}
                  decimals={2}
                  prefix={net > 0 ? '+' : ''}
                />
              </p>
              <p className="mt-1 text-[11px] text-fg-disabled">
                {metrics.buyCount} buys · {metrics.sellCount} sells ·{' '}
                {metrics.tradeCount} fills
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate(appPath('execution'))}
            >
              View trades
            </Button>
          </CardContent>
        </Card>

        <Card elevated>
          <CardHeader className="pb-3">
            <CardTitle>Data budget</CardTitle>
            <p className="mt-0.5 text-sm text-fg-soft">
              x402 spend on research and listening feeds.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <MetricCard
                label="Spent"
                value={<CountUpValue target={dataSpend} decimals={2} />}
                hint={`${receipts.length} receipt${receipts.length === 1 ? '' : 's'}`}
                compact
              />
              <MetricCard
                label="Budget left"
                value={<CountUpValue target={dataLeft} decimals={2} />}
                hint={
                  metrics.dataBudgetTotal > 0n
                    ? `Of ${formatUsdc(metrics.dataBudgetTotal)}`
                    : 'No budget set'
                }
                compact
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate(planPath())}
              >
                Manage plans
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => navigate(appPath('decisions'))}
              >
                Decisions
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function MetricCard({
  label,
  value,
  hint,
  emphasize,
  compact,
}: {
  label: string
  value: ReactNode
  hint: string
  emphasize?: boolean
  compact?: boolean
}) {
  return (
    <div
      className={cn(
        'rounded-[10px] border border-border px-3.5 py-3',
        emphasize && 'border-brand/25 bg-brand-soft/30',
        !compact && 'bg-surface shadow-panel',
        compact && 'bg-surface-sunken/40',
      )}
    >
      <p className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">
        {label}
      </p>
      <p
        className={cn(
          'mt-1 font-mono font-semibold tabular-nums tracking-tight text-fg',
          compact ? 'text-xl' : 'text-2xl',
        )}
      >
        {value}
      </p>
      <p className="mt-0.5 text-[11px] text-fg-disabled">{hint}</p>
    </div>
  )
}

function FlowStat({
  label,
  value,
  icon,
  tone,
}: {
  label: string
  value: number
  icon: ReactNode
  tone: 'in' | 'out'
}) {
  return (
    <div className="rounded-[10px] border border-border bg-surface-sunken/40 px-3.5 py-3">
      <div className="flex items-center gap-1.5 text-fg-soft">
        <span
          className={cn(
            'grid size-5 place-items-center rounded-full',
            tone === 'in' ? 'bg-brand-soft text-brand' : 'bg-danger/15 text-danger',
          )}
        >
          {icon}
        </span>
        <p className="font-mono text-[10px] uppercase tracking-wider">{label}</p>
      </div>
      <p className="mt-2 font-mono text-xl font-semibold tabular-nums tracking-tight text-fg">
        <CountUpValue target={value} decimals={2} />
      </p>
    </div>
  )
}
