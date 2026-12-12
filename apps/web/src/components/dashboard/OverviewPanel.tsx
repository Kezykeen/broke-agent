import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import { OverviewRecommendationsEmpty } from './OverviewRecommendationsEmpty'
import { OverviewChartCard } from './OverviewChartCard'
import { OverviewWalletCard } from './OverviewWalletCard'
import { OverviewPlansCard } from './OverviewPlansCard'
import { OverviewQuoteStrip } from './OverviewQuoteStrip'
import { QuoteCardsSkeleton } from './QuoteCardsSkeleton'
import { useBook } from '../../providers/BookProvider'
import { companyById } from '../../data/companies'
import { formatBookNav } from '../../functions/emptyBook'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { intentStatusDetail, intentStatusLabel } from '../../functions/intentCopy'
import {
  overviewBookNav,
  overviewSpend,
} from '../../functions/overviewWallet'
import { openPlans } from '../../functions/bookPlans'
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
    marketStatus,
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
  const quotesLoading =
    (bookHydrating || marketStatus === 'loading') && quotes.length === 0
  const quoteSkeletonCount = Math.min(Math.max(watchedSymbols.length || 4, 1), 4)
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
        <OverviewQuoteStrip quotes={quotes} />
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr] lg:items-stretch">
        <OverviewChartCard />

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
        <OverviewPlansCard onOpenPlans={onOpenPlans} />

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
