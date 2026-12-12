import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import { OverviewRecommendationsEmpty } from './OverviewRecommendationsEmpty'
import { OverviewWalletCard } from './OverviewWalletCard'
import { QuoteCardsSkeleton } from './QuoteCardsSkeleton'
import { useBook } from '../../providers/BookProvider'
import { companyById } from '../../data/companies'
import { formatBookNav } from '../../functions/emptyBook'
import { formatMarketState } from '../../functions/formatMarketState'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { intentStatusDetail, intentStatusLabel } from '../../functions/intentCopy'
import {
  overviewAllocations,
  overviewBookNav,
  overviewSpend,
} from '../../functions/overviewWallet'
import { openPlans } from '../../functions/bookPlans'
import { scaleIndexToBookNav } from '../../functions/portfolioSeries'
import { cn } from '../../lib/cn'
import { useToast } from '../../providers/ToastProvider'
import { GettingStartedCard } from './GettingStartedCard'

export function OverviewPanel({
  onOpenApprovals,
  onOpenPlans,
  onOpenIdeas,
}: {
  onOpenApprovals?: () => void
  onOpenPlans?: () => void
  onOpenIdeas?: () => void
}) {
  const {
    buckets,
    activeBucketId,
    snapshot,
    intents,
    trades,
    quotes,
    chartSeries,
    marketStatus,
    marketAsOf,
    refreshMarket,
    watchedSymbols,
    bookHydrating,
    capSpendOffsetByBucket,
  } = useBook()
  const toast = useToast()

  const openIds = new Set(openPlans(buckets).map((b) => b.id))
  const walletIntents = intents.filter((i) => openIds.has(i.bucketId))
  const walletTrades = trades
  const pending = walletIntents.filter(
    (i) => i.state === 'created' && i.route === 'suggest',
  )
  const nav = overviewBookNav(buckets, quotes)
  const bookUsdc = Number(nav) / 1_000_000
  const spend = overviewSpend({
    buckets,
    trades,
    offsets: capSpendOffsetByBucket,
    activeId: activeBucketId,
    snapshot,
  })
  const allocations = overviewAllocations(buckets, quotes)
  const portfolioSeries =
    bookUsdc > 0 ? scaleIndexToBookNav(chartSeries, bookUsdc) : chartSeries
  const chartMax =
    Math.ceil(Math.max(...portfolioSeries.map((p) => p.value), 1) / 5) * 5
  const chartIsBook = bookUsdc > 0
  const quotesLoading =
    (bookHydrating || marketStatus === 'loading') && quotes.length === 0
  const quoteSkeletonCount = Math.min(
    Math.max(watchedSymbols.length || allocations.length || 4, 1),
    5,
  )
  const openCount = openPlans(buckets).length

  const kpis = [
    {
      label: 'Portfolio value',
      value: formatBookNav(nav),
      detail:
        bookUsdc > 0
          ? marketStatus === 'live'
            ? `Across ${openCount} open plan${openCount === 1 ? '' : 's'}`
            : 'Estimated from last prices'
          : 'Empty — no positions yet',
      positive: bookUsdc > 0 && marketStatus === 'live',
    },
    {
      label: 'Open approvals',
      value: String(pending.length),
      detail:
        pending.length > 0
          ? 'Waiting across your plans'
          : 'Waiting on new ideas',
      positive: pending.length === 0,
    },
    {
      label: 'Completed trades',
      value: String(walletTrades.length),
      detail: walletTrades.length > 0 ? 'Across your plans' : 'None yet',
      positive: walletTrades.length > 0,
    },
    {
      label: 'Spend left',
      value: formatUsdc(spend.allowanceLeft),
      detail: spend.authorized
        ? `${spend.livePlanCount} live plan${spend.livePlanCount === 1 ? '' : 's'}`
        : 'Renew spend in Plans',
      positive: spend.authorized && spend.allowanceLeft > 0n,
    },
  ]

  return (
    <div className="space-y-5 animate-fade-in">
      <GettingStartedCard />
      {marketStatus === 'error' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-sm text-fg-soft">Live prices unavailable</p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void refreshMarket().then(() =>
                toast.info('Retrying live prices…', 'Prices'),
              )
            }}
          >
            Try again
          </Button>
        </div>
      )}
      {quotesLoading ? (
        <QuoteCardsSkeleton count={quoteSkeletonCount} />
      ) : quotes.length > 0 ? (
        <div
          className="grid gap-2"
          style={{
            gridTemplateColumns: `repeat(${Math.min(Math.max(quotes.length, 1), 5)}, minmax(0, 1fr))`,
          }}
        >
          {quotes.map((q) => (
            <Card key={q.symbol} className="min-w-0">
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center justify-between gap-1.5">
                  <p className="truncate font-mono text-sm font-medium text-fg">
                    {q.symbol}
                  </p>
                  <Badge
                    tone={q.changePct >= 0 ? 'success' : 'danger'}
                    className="shrink-0 normal-case tracking-normal"
                  >
                    {q.changePct >= 0 ? '+' : ''}
                    {q.changePct.toFixed(1)}%
                  </Badge>
                </div>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums sm:text-xl">
                  ${q.price.toFixed(2)}
                </p>
                <p className="mt-0.5 truncate font-mono text-[10px] text-fg-disabled">
                  {formatMarketState(q.marketState)}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr] lg:items-stretch">
        <Card className="flex h-full flex-col">
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                {chartIsBook ? 'Portfolio value' : 'Watch list'}
              </p>
              {quotesLoading && !chartIsBook ? (
                <>
                  <Skeleton className="mt-2 h-10 w-28" />
                  <Skeleton className="mt-2 h-2.5 w-40" />
                </>
              ) : (
                <>
                  <p className="mt-2 font-mono text-4xl font-semibold tracking-tight">
                    {chartIsBook ? formatBookNav(nav) : '—'}
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-fg-disabled">
                    {chartIsBook
                      ? marketAsOf
                        ? `Updated ${new Date(marketAsOf).toLocaleTimeString()} · all open plans`
                        : 'Marked to live prices · all open plans'
                      : marketStatus === 'live'
                        ? 'Chart from live price history'
                        : 'No price history yet'}
                  </p>
                </>
              )}
            </div>
            {quotesLoading ? (
              <Skeleton className="h-5 w-12 rounded-[6px]" />
            ) : (
              <Badge
                tone={marketStatus === 'live' ? 'success' : 'warning'}
                className="normal-case tracking-normal"
              >
                {marketStatus === 'live' ? 'Live' : 'Wallet'}
              </Badge>
            )}
          </CardHeader>
          <CardContent className="h-56 pt-1">
            {quotesLoading ||
            (marketStatus === 'loading' && portfolioSeries.length === 0) ? (
              <div
                className="flex h-full flex-col justify-end gap-2 pb-1"
                role="status"
                aria-label="Loading chart"
              >
                <div className="flex flex-1 items-end gap-1.5 px-1">
                  {[40, 55, 35, 70, 48, 82, 60, 75, 45, 68, 52, 78].map((h, i) => (
                    <Skeleton
                      key={i}
                      className="min-w-0 flex-1 rounded-[3px]"
                      style={{ height: `${h}%` }}
                    />
                  ))}
                </div>
              </div>
            ) : portfolioSeries.length === 0 ? (
              <div className="grid h-full place-items-center">
                <p className="font-mono text-sm text-fg-soft">
                  No chart data for this watch list yet
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={portfolioSeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="0" />
                  <XAxis
                    dataKey="month"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: 'var(--fg-soft)', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: 'var(--fg-soft)', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    domain={[0, chartMax]}
                    ticks={[0, chartMax / 2, chartMax]}
                  />
                  <Tooltip
                    contentStyle={{
                      background: 'var(--surface-overlay)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      color: 'var(--fg)',
                      fontSize: 12,
                      fontFamily: 'IBM Plex Mono',
                    }}
                    formatter={(value) =>
                      chartIsBook ? [`$${value}k`, 'Book'] : [`${value}`, 'Index']
                    }
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="#3dff9a"
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: '#3dff9a', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#07080c', stroke: '#3dff9a', strokeWidth: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <OverviewWalletCard
          onOpenPlans={onOpenPlans}
          onOpenApprovals={onOpenApprovals}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <Card key={kpi.label}>
            <CardContent className="pt-5">
              <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                {kpi.label}
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight sm:text-3xl">
                {kpi.value}
              </p>
              <p
                className={cn(
                  'mt-2 font-mono text-xs',
                  kpi.positive ? 'text-brand' : 'text-fg-danger',
                )}
              >
                {kpi.detail}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2 lg:items-stretch">
        <Card
          className={cn(
            'flex h-full flex-col',
            bookHydrating && 'min-h-[158px] overflow-hidden',
          )}
        >
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Allocations</CardTitle>
              <p className="mt-0.5 text-xs text-fg-soft">Across all open plans</p>
            </div>
            {bookHydrating ? (
              <Skeleton className="h-5 w-10 rounded-[6px]" />
            ) : (
              <Badge tone="neutral" className="normal-case tracking-normal">
                {allocations.length} names
              </Badge>
            )}
          </CardHeader>
          <CardContent
            className={cn(
              'flex flex-1 flex-col',
              !bookHydrating && 'min-h-[5.75rem]',
            )}
          >
            {bookHydrating ? (
              <ul
                className="space-y-4"
                role="status"
                aria-label="Loading allocations"
              >
                <li>
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <Skeleton className="h-4 w-12" />
                      <Skeleton className="h-3.5 w-24" />
                    </span>
                    <Skeleton className="h-3 w-8" />
                  </div>
                  <div className="mb-1 flex justify-between">
                    <Skeleton className="h-2.5 w-16" />
                    <Skeleton className="h-2.5 w-20" />
                  </div>
                  <Skeleton className="h-1.5 w-full rounded-full" />
                </li>
              </ul>
            ) : allocations.length === 0 ? (
              <p className="text-sm text-fg-soft">
                No allocations yet — pick stocks in Settings.
              </p>
            ) : (
              <ul className="space-y-4">
                {allocations.map((item) => {
                  const company = companyById(item.companyId)
                  return (
                    <li key={item.companyId}>
                      <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                        <span className="flex min-w-0 items-baseline gap-2">
                          <span className="font-mono font-medium text-fg">
                            {company?.ticker ?? item.companyId}
                          </span>
                          <span className="truncate text-fg-soft">
                            {company?.name}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-xs text-fg-soft">
                          {item.pct}%
                        </span>
                      </div>
                      <div className="mb-1 flex justify-between font-mono text-[10px] text-fg-disabled">
                        <span>Cash {formatUsdc(item.cashLeft)}</span>
                        <span>Shares {formatUsdc(item.tokenHeld, 4)}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-neutral-tertiary">
                        <div
                          className="h-full rounded-full bg-brand/80 transition-[width] duration-700 ease-out"
                          style={{ width: `${item.pct}%` }}
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="flex h-full flex-col">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Recent recommendations</CardTitle>
              <p className="mt-0.5 text-xs text-fg-soft">Across all open plans</p>
            </div>
            {bookHydrating ? (
              <Skeleton className="h-5 w-6 rounded-[6px]" />
            ) : (
              <Badge tone="neutral" className="normal-case tracking-normal">
                {walletIntents.length}
              </Badge>
            )}
          </CardHeader>
          <CardContent className="flex flex-1 flex-col">
            {bookHydrating ? (
              <ul
                className="divide-y divide-border"
                role="status"
                aria-label="Loading recommendations"
              >
                {Array.from({ length: 2 }, (_, i) => (
                  <li
                    key={i}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0"
                  >
                    <div className="space-y-1.5">
                      <Skeleton className="h-3.5 w-28" />
                      <Skeleton className="h-2.5 w-36" />
                    </div>
                    <Skeleton className="h-5 w-16 rounded-[6px]" />
                  </li>
                ))}
              </ul>
            ) : walletIntents.length === 0 ? (
              <OverviewRecommendationsEmpty onOpenIdeas={onOpenIdeas} />
            ) : (
              <ul className="divide-y divide-border">
                {walletIntents.slice(0, 5).map((intent) => {
                  const company = companyById(intent.companyId)
                  const plan = buckets.find((b) => b.id === intent.bucketId)
                  return (
                    <li
                      key={intent.key}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div>
                        <p className="font-mono text-sm text-fg">
                          {intent.action.toUpperCase()} {company?.ticker}
                        </p>
                        <p className="mt-0.5 text-[11px] text-fg-disabled">
                          {plan?.name ? `${plan.name} · ` : ''}
                          {intentStatusDetail(intent)}
                        </p>
                      </div>
                      <Badge
                        tone={
                          intent.state === 'confirmed'
                            ? 'success'
                            : intent.state === 'created'
                              ? 'warning'
                              : intent.state === 'rejected' ||
                                  intent.state === 'failed'
                                ? 'danger'
                                : 'brand'
                        }
                        className="normal-case tracking-normal"
                      >
                        {intentStatusLabel(intent.state)}
                      </Badge>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
