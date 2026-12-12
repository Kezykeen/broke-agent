import { useMemo, type ReactNode } from 'react'
import { ArrowRight, Copy, Layers, RefreshCw, Wallet } from 'lucide-react'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import { CountUpValue } from '../shared/CountUpValue'
import { computeWalletMetrics } from '../../functions/walletMetrics'
import { formatWalletAddress } from '../../functions/formatWalletAddress'
import { formatNetworkLabel } from '../../functions/formatNetworkLabel'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { openPlans } from '../../functions/bookPlans'
import { overviewSpend } from '../../functions/overviewWallet'
import { companyById } from '../../data/companies'
import { useBook } from '../../providers/BookProvider'
import { useWalletConfig } from '../../hooks/useWalletConfig'
import { useToast } from '../../providers/ToastProvider'
import { cn } from '../../lib/cn'

export function OverviewWalletCard({
  onOpenPlans,
  onOpenApprovals,
}: {
  onOpenPlans?: () => void
  onOpenApprovals?: () => void
}) {
  const toast = useToast()
  const walletConfig = useWalletConfig()
  const {
    buckets,
    activeBucketId,
    trades,
    receipts,
    budget,
    snapshot,
    intents,
    connectedAddress,
    chainUsdcBalance,
    refreshSnapshot,
    bookHydrating,
    approveIntent,
    busyKey,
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

  const spendLocked = !walletSpend.authorized
  const networkLabel = formatNetworkLabel(walletConfig.data?.network)
  const usdc =
    metrics.usdcInWallet != null ? Number(metrics.usdcInWallet) / 1e6 : null
  const spendLeft = Number(metrics.spendLeft) / 1e6
  const periodCap = Number(metrics.periodCap) / 1e6
  const bookNav = Number(metrics.bookNav) / 1e6
  const net = Number(metrics.netTradingFlow) / 1e6
  const spendRatio =
    periodCap > 0 ? Math.max(0, Math.min(1, spendLeft / periodCap)) : 0
  const openIds = new Set(openPlans(buckets).map((plan) => plan.id))
  const pending = intents.filter(
    (i) =>
      openIds.has(i.bucketId) &&
      i.state === 'created' &&
      i.route === 'suggest',
  )
  const pendingPlan = pending[0]
    ? buckets.find((plan) => plan.id === pending[0]!.bucketId)
    : undefined

  async function copyAddress() {
    if (!connectedAddress) return
    try {
      await navigator.clipboard.writeText(connectedAddress)
      toast.success('Address copied', 'Wallet')
    } catch {
      toast.error('Could not copy address', 'Wallet')
    }
  }

  if (bookHydrating) return <OverviewWalletSkeleton />

  return (
    <Card elevated className="relative flex h-full flex-col overflow-hidden">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 55% at 100% -10%, color-mix(in srgb, var(--brand) 14%, transparent), transparent 58%), radial-gradient(ellipse 50% 40% at 0% 110%, color-mix(in srgb, #0052ff 10%, transparent), transparent 55%)',
        }}
        aria-hidden
      />

      <CardHeader className="relative flex flex-row items-start justify-between gap-3 pb-2">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-brand/30 bg-brand-soft text-brand shadow-[0_0_18px_color-mix(in_srgb,var(--brand)_18%,transparent)]">
            <Wallet className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <CardTitle>Wallet</CardTitle>
            <p className="mt-0.5 truncate text-xs text-fg-soft">
              {connectedAddress ? `Linked on ${networkLabel}` : 'Guest session'}
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Refresh wallet balances"
          className="grid size-9 shrink-0 place-items-center rounded-[8px] border border-border bg-bg text-fg-soft transition-colors hover:border-border-strong hover:bg-surface hover:text-fg"
          onClick={() => {
            refreshSnapshot()
            toast.info('Balances updated', 'Wallet')
          }}
        >
          <RefreshCw className="size-4" aria-hidden />
        </button>
      </CardHeader>

      <CardContent className="relative flex flex-1 flex-col gap-5 pt-1">
        <div className="flex items-center gap-2.5 rounded-[10px] border border-border/80 bg-surface-sunken/70 px-3 py-2">
          <span
            className={cn(
              'size-2 shrink-0 rounded-full',
              connectedAddress ? 'bg-brand shadow-[0_0_8px_var(--brand)]' : 'bg-fg-disabled',
            )}
            aria-hidden
          />
          <p className="min-w-0 flex-1 truncate font-mono text-xs text-fg">
            {formatWalletAddress(connectedAddress)}
          </p>
          {connectedAddress ? (
            <button
              type="button"
              aria-label="Copy wallet address"
              className="grid size-9 shrink-0 place-items-center rounded-[8px] border border-border bg-bg text-fg-soft transition-colors hover:border-border-strong hover:bg-surface hover:text-fg"
              onClick={() => void copyAddress()}
            >
              <Copy className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-5">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-fg-soft">
              USDC in wallet
            </p>
            <p className="mt-1.5 font-mono text-[2.15rem] font-semibold leading-none tracking-tight tabular-nums text-fg">
              {usdc != null ? (
                <CountUpValue target={usdc} decimals={2} />
              ) : (
                '—'
              )}
            </p>
            <p className="mt-2 font-mono text-[11px] text-fg-disabled">
              {usdc != null ? 'Live on-chain balance' : 'Balance unavailable'}
            </p>
          </div>
          <SpendRing
            ratio={spendRatio}
            locked={spendLocked}
            authorized={metrics.spendAuthorized}
          />
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <MiniStat
            label="Spend left"
            value={<CountUpValue target={spendLeft} decimals={2} />}
            hint={
              metrics.spendAuthorized
                ? `Of ${formatUsdc(metrics.periodCap)} live`
                : 'No live spend'
            }
            emphasize
          />
          <MiniStat
            label="Book NAV"
            value={<CountUpValue target={bookNav} decimals={2} prefix="$" />}
            hint={`${metrics.openPlanCount} open`}
          />
          <MiniStat
            label="Net flow"
            value={
              <CountUpValue
                target={net}
                decimals={2}
                prefix={net > 0 ? '+' : ''}
              />
            }
            hint="Sells − buys"
            tone={net > 0 ? 'up' : net < 0 ? 'down' : 'flat'}
          />
        </div>

        {pending[0] ? (
          <div className="rounded-[10px] border border-brand/25 bg-brand-softest/40 px-3 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-brand">
              Waiting on you
            </p>
            <p className="mt-1 font-mono text-sm text-fg">
              {pending[0].action.toUpperCase()}{' '}
              {companyById(pending[0].companyId)?.ticker ?? pending[0].companyId}
              {pendingPlan?.name ? (
                <span className="text-fg-soft"> · {pendingPlan.name}</span>
              ) : null}
              {pending[0].usdcAmount != null ? (
                <span className="text-fg-soft">
                  {' '}
                  · {formatUsdc(pending[0].usdcAmount)} USDC
                </span>
              ) : null}
            </p>
            <div className="mt-2 flex gap-2">
              <Button
                size="sm"
                disabled={busyKey === pending[0].key}
                onClick={() => void approveIntent(pending[0]!.key)}
              >
                {busyKey === pending[0].key ? 'Settling…' : 'Approve'}
              </Button>
              <Button size="sm" variant="outline" onClick={onOpenApprovals}>
                Approvals
              </Button>
            </div>
          </div>
        ) : null}

        <div
          className={cn(
            'mt-auto flex flex-wrap items-center justify-between gap-3 rounded-[12px] border px-3.5 py-3',
            spendLocked
              ? 'border-fg-warning/35 bg-[color-mix(in_srgb,var(--fg-warning)_8%,transparent)]'
              : 'border-brand/30 bg-brand-softest/50',
          )}
        >
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                'grid size-9 shrink-0 place-items-center rounded-[10px] border',
                spendLocked
                  ? 'border-fg-warning/35 text-fg-warning'
                  : 'border-brand/30 bg-brand-soft text-brand',
              )}
            >
              <Layers className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-fg">
                Your plans
                <span className="ml-2 font-mono text-[11px] text-fg-soft">
                  {openIds.size} open
                </span>
              </p>
              <p className="text-[12px] text-fg-soft">
                {spendLocked
                  ? 'Spend is locked. Renew a plan’s spend limit so trades can run.'
                  : 'Budgets, risk and spend limits for each plan.'}
              </p>
            </div>
          </div>
          <Button size="sm" onClick={onOpenPlans} className="shrink-0">
            {spendLocked ? 'Renew in Plans' : 'Open Plans'}
            <ArrowRight className="size-3.5" aria-hidden />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function SpendRing({
  ratio,
  locked,
  authorized,
}: {
  ratio: number
  locked: boolean
  authorized: boolean
}) {
  const r = 22
  const c = 2 * Math.PI * r
  const offset = c * (1 - ratio)
  const pct = Math.round(ratio * 100)
  const stroke = locked
    ? 'var(--fg-warning)'
    : ratio < 0.2
      ? 'var(--fg-danger)'
      : 'var(--brand)'
  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5">
      <div
        className="relative grid size-[72px] place-items-center"
        title={
          authorized
            ? `${pct}% of live spend caps is still unused across plans`
            : `${pct}% of live spend caps is unused — spend is locked`
        }
        aria-label={`${pct} percent of spend cap remaining${locked ? ', spend locked' : ''}`}
      >
        <svg viewBox="0 0 56 56" className="size-[72px] -rotate-90">
          <circle
            cx="28"
            cy="28"
            r={r}
            fill="none"
            stroke="color-mix(in srgb, var(--fg) 10%, transparent)"
            strokeWidth="5"
          />
          <circle
            cx="28"
            cy="28"
            r={r}
            fill="none"
            stroke={stroke}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset,stroke] duration-700 ease-out"
          />
        </svg>
        <span className="absolute flex flex-col items-center leading-none">
          <span className="font-mono text-[12px] font-semibold tabular-nums text-fg">
            {pct}%
          </span>
          <span className="mt-0.5 font-mono text-[8px] uppercase tracking-wider text-fg-soft">
            left
          </span>
        </span>
      </div>
      <p className="font-mono text-[9px] uppercase tracking-wider text-fg-disabled">
        Cap remaining
      </p>
    </div>
  )
}

function MiniStat({
  label,
  value,
  hint,
  emphasize,
  tone = 'flat',
}: {
  label: string
  value: ReactNode
  hint: string
  emphasize?: boolean
  tone?: 'up' | 'down' | 'flat'
}) {
  return (
    <div
      className={cn(
        'rounded-[8px] border border-border/80 px-2.5 py-2.5',
        emphasize ? 'border-brand/25 bg-brand-soft/25' : 'bg-surface-sunken/40',
      )}
    >
      <p className="font-mono text-[9px] uppercase tracking-wider text-fg-soft">
        {label}
      </p>
      <p
        className={cn(
          'mt-0.5 truncate font-mono text-sm font-semibold tabular-nums tracking-tight',
          tone === 'up' && 'text-brand',
          tone === 'down' && 'text-fg-danger',
          tone === 'flat' && 'text-fg',
        )}
      >
        {value}
      </p>
      <p className="mt-0.5 truncate text-[10px] text-fg-disabled">{hint}</p>
    </div>
  )
}

function OverviewWalletSkeleton() {
  return (
    <Card
      elevated
      className="flex h-full flex-col"
      role="status"
      aria-label="Loading wallet"
    >
      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-2">
        <div className="flex items-start gap-3">
          <Skeleton className="size-9 rounded-[10px]" />
          <div className="space-y-1.5 pt-0.5">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
        <Skeleton className="size-9 rounded-[8px]" />
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <Skeleton className="h-8 w-full rounded-[8px]" />
        <div className="flex items-end justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-9 w-28" />
            <Skeleton className="h-2.5 w-28" />
          </div>
          <Skeleton className="size-[68px] rounded-full" />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <Skeleton className="h-16 rounded-[8px]" />
          <Skeleton className="h-16 rounded-[8px]" />
          <Skeleton className="h-16 rounded-[8px]" />
        </div>
        <Skeleton className="mt-auto h-8 w-16 rounded-[8px]" />
      </CardContent>
    </Card>
  )
}
