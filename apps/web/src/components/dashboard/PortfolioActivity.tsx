import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Skeleton } from '../ui/Skeleton'
import { useBook } from '../../providers/BookProvider'
import { computeWalletMetrics } from '../../functions/walletMetrics'
import { overviewSpend } from '../../functions/overviewWallet'
import { formatDollars } from '../../functions/holdings'
import { appPath, planPath } from '../../data/dashboardNav'
import { cn } from '../../lib/cn'

/** Trading movement and research spend, kept quieter than the holdings. */
export function PortfolioActivity() {
  const navigate = useNavigate()
  const {
    buckets,
    activeBucketId,
    trades,
    receipts,
    budget,
    snapshot,
    chainUsdcBalance,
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

  const deployed = Number(metrics.totalDeployed) / 1e6
  const returned = Number(metrics.totalReturned) / 1e6
  const net = Number(metrics.netTradingFlow) / 1e6
  const dataSpend = Number(metrics.dataSpend) / 1e6
  const dataLeft = Number(metrics.dataBudgetLeft) / 1e6

  return (
    <section aria-label="Trading and data" className="grid gap-3 lg:grid-cols-2">
      <div className="rounded-[16px] border border-border bg-surface px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold tracking-tight text-fg">Trading</h2>
          <button
            type="button"
            className="text-xs text-fg-soft underline decoration-dotted underline-offset-4 hover:text-fg"
            onClick={() => navigate(appPath('execution'))}
          >
            Trade history
          </button>
        </div>
        {bookHydrating ? (
          <Skeleton className="mt-4 h-12 w-full" />
        ) : (
          <dl className="mt-4 grid grid-cols-3 gap-3">
            <QuietStat label="Bought" value={formatDollars(deployed)} />
            <QuietStat label="Sold" value={formatDollars(returned)} />
            <QuietStat
              label="Net"
              value={`${net > 0 ? '+' : ''}${formatDollars(net)}`}
              tone={net > 0.004 ? 'up' : net < -0.004 ? 'down' : 'flat'}
            />
          </dl>
        )}
        <p className="mt-3 text-xs text-fg-disabled">
          {metrics.buyCount} buy{metrics.buyCount === 1 ? '' : 's'} · {metrics.sellCount} sell
          {metrics.sellCount === 1 ? '' : 's'}
        </p>
      </div>

      <div className="rounded-[16px] border border-border bg-surface px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold tracking-tight text-fg">Research spend</h2>
          <button
            type="button"
            className="text-xs text-fg-soft underline decoration-dotted underline-offset-4 hover:text-fg"
            onClick={() => navigate(planPath())}
          >
            Plans
          </button>
        </div>
        {bookHydrating ? (
          <Skeleton className="mt-4 h-12 w-full" />
        ) : (
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <QuietStat label="Spent" value={formatDollars(dataSpend)} />
            <QuietStat label="Left" value={formatDollars(dataLeft)} />
          </dl>
        )}
        <p className="mt-3 text-xs text-fg-disabled">
          {receipts.length} receipt{receipts.length === 1 ? '' : 's'}
        </p>
      </div>
    </section>
  )
}

function QuietStat({
  label,
  value,
  tone = 'flat',
}: {
  label: string
  value: string
  tone?: 'up' | 'down' | 'flat'
}) {
  return (
    <div>
      <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-fg-soft">{label}</dt>
      <dd
        className={cn(
          'mt-1 font-mono text-lg font-semibold tabular-nums tracking-tight',
          tone === 'up' && 'text-fg-success',
          tone === 'down' && 'text-fg-danger',
          tone === 'flat' && 'text-fg',
        )}
      >
        {value}
      </dd>
    </div>
  )
}
