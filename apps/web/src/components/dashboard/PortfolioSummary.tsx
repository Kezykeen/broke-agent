import { useMemo, type ReactNode } from 'react'
import { Copy, RefreshCw } from 'lucide-react'
import { Skeleton } from '../ui/Skeleton'
import { CountUpValue } from '../shared/CountUpValue'
import { useBook } from '../../providers/BookProvider'
import { computeWalletMetrics } from '../../functions/walletMetrics'
import { overviewSpend } from '../../functions/overviewWallet'
import { holdingsFrom, formatDollars, formatGain, gainTone } from '../../functions/holdings'
import { formatWalletAddress } from '../../functions/formatWalletAddress'
import { formatNetworkLabel } from '../../functions/formatNetworkLabel'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { useWalletConfig } from '../../hooks/useWalletConfig'
import { useToast } from '../../providers/ToastProvider'
import { cn } from '../../lib/cn'

/** Headline figures for the portfolio: stocks, wallet cash, and spend left. */
export function PortfolioSummary() {
  const toast = useToast()
  const walletConfig = useWalletConfig()
  const {
    buckets,
    activeBucketId,
    trades,
    receipts,
    budget,
    quotes,
    snapshot,
    connectedAddress,
    chainUsdcBalance,
    refreshSnapshot,
    bookHydrating,
    marketStatus,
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

  const holdings = holdingsFrom(buckets, quotes, trades)
  const pricesLoading = marketStatus === 'loading'
  const usdc = metrics.usdcInWallet != null ? Number(metrics.usdcInWallet) / 1e6 : null
  const spendLeft = Number(metrics.spendLeft) / 1e6
  const bookNav = Number(metrics.bookNav) / 1e6
  const networkLabel = formatNetworkLabel(walletConfig.data?.network)
  const spendRatio =
    metrics.periodCap > 0n
      ? Math.max(0, Math.min(1, Number(metrics.spendLeft) / Number(metrics.periodCap)))
      : 0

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
    <section
      aria-label="Portfolio summary"
      className="relative overflow-hidden rounded-[16px] border border-border bg-surface"
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 70% 80% at 0% 0%, color-mix(in srgb, var(--brand) 14%, transparent), transparent 55%), radial-gradient(ellipse 45% 60% at 100% 0%, color-mix(in srgb, #0052ff 12%, transparent), transparent 58%)',
        }}
        aria-hidden
      />
      <div className="relative grid gap-6 px-5 py-5 sm:px-6 sm:py-6 lg:grid-cols-[1.4fr_1fr_1fr] lg:items-end">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-fg-soft">
            Stocks value
          </p>
          {bookHydrating || pricesLoading ? (
            <Skeleton className="mt-3 h-11 w-40" />
          ) : (
            <p className="mt-2 font-mono text-[2.4rem] font-semibold leading-none tracking-tight tabular-nums text-fg sm:text-[2.75rem]">
              {formatDollars(holdings.total)}
            </p>
          )}
          <p className="mt-2 text-sm text-fg-soft">
            {holdings.rows.length === 0
              ? 'No stocks in the wallet yet'
              : `${holdings.rows.length} holding${holdings.rows.length === 1 ? '' : 's'}`}
            {!pricesLoading && holdings.paidTotal > 0 ? (
              <>
                {' · '}
                <span className={gainTone(holdings.gainTotal)}>
                  {formatGain(holdings.gainTotal, holdings.gainPct)}
                </span>
              </>
            ) : null}
          </p>
        </div>

        <Figure
          label="USDC in wallet"
          loading={bookHydrating}
          value={
            usdc != null ? (
              <CountUpValue target={usdc} decimals={2} />
            ) : (
              '—'
            )
          }
          hint={usdc != null ? 'Live on-chain balance' : 'Balance unavailable'}
        />

        <div>
          <Figure
            label="Spend left"
            loading={bookHydrating}
            value={<CountUpValue target={spendLeft} decimals={2} prefix="$" />}
            hint={
              metrics.spendAuthorized
                ? `Of ${formatUsdc(metrics.periodCap)} across live limits`
                : 'No live spend limit'
            }
          />
          <div className="mt-3 h-1 overflow-hidden rounded-full bg-border">
            <span
              className={cn(
                'block h-full rounded-full',
                metrics.spendAuthorized ? 'bg-brand' : 'bg-fg-warning',
              )}
              style={{ width: `${Math.round(spendRatio * 100)}%` }}
            />
          </div>
        </div>
      </div>

      <div className="relative flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/80 px-5 py-3 sm:px-6">
        <span
          className={cn(
            'size-1.5 rounded-full',
            connectedAddress ? 'bg-brand shadow-[0_0_8px_var(--brand)]' : 'bg-fg-disabled',
          )}
          aria-hidden
        />
        <p className="font-mono text-xs text-fg">
          {formatWalletAddress(connectedAddress)}
        </p>
        <p className="text-xs text-fg-soft">{networkLabel}</p>
        <p className="text-xs text-fg-disabled">
          Plan cash {bookHydrating ? '…' : formatDollars(bookNav)}
          {' · '}
          {metrics.livePlanCount} live plan{metrics.livePlanCount === 1 ? '' : 's'}
        </p>
        <div className="ml-auto flex items-center gap-1">
          {connectedAddress ? (
            <button
              type="button"
              aria-label="Copy wallet address"
              className="grid size-8 place-items-center rounded-[8px] text-fg-soft transition-colors hover:bg-surface-raised hover:text-fg"
              onClick={() => void copyAddress()}
            >
              <Copy className="size-3.5" aria-hidden />
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Refresh balances"
            disabled={bookHydrating}
            className="grid size-8 place-items-center rounded-[8px] text-fg-soft transition-colors hover:bg-surface-raised hover:text-fg disabled:opacity-40"
            onClick={() => {
              refreshSnapshot()
              toast.info('Balances updated', 'Wallet')
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden />
          </button>
        </div>
      </div>
    </section>
  )
}

function Figure({
  label,
  value,
  hint,
  loading,
}: {
  label: string
  value: ReactNode
  hint: string
  loading: boolean
}) {
  return (
    <div>
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-fg-soft">{label}</p>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-28" />
      ) : (
        <p className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-fg">
          {value}
        </p>
      )}
      <p className="mt-1.5 text-xs text-fg-disabled">{hint}</p>
    </div>
  )
}
