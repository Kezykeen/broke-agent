import { Check } from 'lucide-react'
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
import { useBook } from '../../providers/BookProvider'
import { companyById } from '../../data/companies'
import { formatBookNav } from '../../functions/emptyBook'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { cn } from '../../lib/cn'
import { useToast } from '../../providers/ToastProvider'

export function OverviewPanel({ onOpenApprovals }: { onOpenApprovals?: () => void }) {
  const {
    bucket,
    budget,
    intents,
    trades,
    priorities,
    approveIntent,
    busyKey,
    quotes,
    chartSeries,
    marketStatus,
    marketAsOf,
    refreshMarket,
  } = useBook()
  const toast = useToast()

  const pending = intents.filter((i) => i.state === 'created' && i.route === 'suggest')
  const doneCount = priorities.filter((p) => p.done).length
  const bookUsdc = Number(bucket.usdcTotal) / 1_000_000
  const portfolioSeries = chartSeries
  const chartMax = Math.ceil(Math.max(...portfolioSeries.map((p) => p.value), 1) / 5) * 5
  const chartIsBook = bookUsdc > 0

  const kpis = [
    {
      label: 'Book NAV',
      value: formatBookNav(bucket.usdcTotal),
      detail:
        bookUsdc > 0
          ? marketStatus === 'live'
            ? 'marked to Yahoo'
            : 'local book'
          : 'empty — no positions yet',
      positive: bookUsdc > 0 && marketStatus === 'live',
    },
    {
      label: 'Open approvals',
      value: String(pending.length),
      detail:
        pending.length > 0
          ? `${bucket.automation} mode`
          : 'waiting on score feed',
      positive: pending.length === 0,
    },
    {
      label: 'Settled trades',
      value: String(trades.length),
      detail: trades.length > 0 ? 'book fills' : 'none yet',
      positive: trades.length > 0,
    },
    {
      label: 'Data budget left',
      value: `${formatUsdc(budget.remaining)}`,
      detail: 'USDC · x402',
      positive: budget.remaining > 0n,
    },
  ]

  return (
    <div className="space-y-5 animate-fade-in">
      {marketStatus === 'error' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-sm text-fg-soft">Market feed unavailable</p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void refreshMarket().then(() =>
                toast.info('Retrying Yahoo + SEC market feed…', 'Market feed'),
              )
            }}
          >
            Retry feed
          </Button>
        </div>
      )}
      {marketStatus === 'loading' && quotes.length === 0 && (
        <Card>
          <CardContent className="pt-5">
            <p className="font-mono text-sm text-fg-soft">
              Pulling live Yahoo + SEC market feed…
            </p>
          </CardContent>
        </Card>
      )}
      {quotes.length > 0 && (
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
                  Yahoo · {q.marketState}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr]">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                {chartIsBook ? 'Book NAV' : 'Yahoo equal-weight'}
              </p>
              <p className="mt-2 font-mono text-4xl font-semibold tracking-tight">
                {chartIsBook ? formatBookNav(bucket.usdcTotal) : '—'}
              </p>
              <p className="mt-1 font-mono text-[10px] text-fg-disabled">
                {chartIsBook
                  ? marketAsOf
                    ? `MTM ${new Date(marketAsOf).toLocaleTimeString()}`
                    : 'Local book marked to Yahoo'
                  : marketStatus === 'live'
                    ? 'Index from live Yahoo history (no book yet)'
                    : 'Waiting for market feed'}
              </p>
            </div>
            <Badge
              tone={marketStatus === 'live' ? 'success' : 'warning'}
              className="normal-case tracking-normal"
            >
              {marketStatus === 'live' ? 'Yahoo live' : bucket.risk}
            </Badge>
          </CardHeader>
          <CardContent className="h-56 pt-1">
            {portfolioSeries.length === 0 ? (
              <div className="grid h-full place-items-center">
                <p className="font-mono text-sm text-fg-soft">
                  No chart until Yahoo history loads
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

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle>Needs your OK</CardTitle>
            <p className="font-mono text-xs text-fg-soft">
              {doneCount}/{priorities.length}
            </p>
          </CardHeader>
          <CardContent>
            <ul className="space-y-0.5">
              {priorities.map((item) => (
                <li key={item.id}>
                  <div className="flex w-full items-start gap-3 rounded-[8px] px-2 py-2.5">
                    <span
                      className={cn(
                        'mt-0.5 grid size-5 shrink-0 place-items-center rounded-[5px] border',
                        item.done
                          ? 'border-brand bg-brand text-on-brand'
                          : 'border-border-strong bg-transparent',
                      )}
                      aria-hidden
                    >
                      {item.done && <Check className="size-3" strokeWidth={3} />}
                    </span>
                    <span
                      className={cn(
                        'text-sm',
                        item.done ? 'text-fg-soft line-through' : 'text-fg',
                      )}
                    >
                      {item.label}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
            {pending[0] && (
              <div className="mt-4 rounded-[10px] border border-brand/25 bg-brand-softest/50 px-3 py-3">
                <p className="font-mono text-[11px] uppercase tracking-wider text-brand">
                  Next approval
                </p>
                <p className="mt-1 font-mono text-sm text-fg">
                  {pending[0].action.toUpperCase()}{' '}
                  {companyById(pending[0].companyId)?.ticker ?? pending[0].companyId}
                  {pending[0].usdcAmount != null && (
                    <span className="text-fg-soft">
                      {' '}
                      · {formatUsdc(pending[0].usdcAmount)} USDC
                    </span>
                  )}
                </p>
                <div className="mt-3 flex gap-2">
                  <Button
                    size="sm"
                    disabled={busyKey === pending[0].key}
                    onClick={() => void approveIntent(pending[0]!.key)}
                  >
                    {busyKey === pending[0].key ? 'Settling…' : 'Approve'}
                  </Button>
                  <Button size="sm" variant="outline" onClick={onOpenApprovals}>
                    Open book
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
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

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle>Bucket allocations</CardTitle>
            <Badge tone="neutral" className="normal-case tracking-normal">
              {bucket.allocations.length} / 5
            </Badge>
          </CardHeader>
          <CardContent>
            {bucket.allocations.length === 0 ? (
              <p className="text-sm text-fg-soft">
                No allocation lines yet — set listen prefs in Settings.
              </p>
            ) : (
              <ul className="space-y-4">
                {bucket.allocations.map((item) => {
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
                        <span>cash {formatUsdc(item.cashLeft)}</span>
                        <span>tok {formatUsdc(item.tokenHeld, 4)}</span>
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

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle>Recent intents</CardTitle>
            <Badge tone="neutral" className="normal-case tracking-normal">
              {intents.length}
            </Badge>
          </CardHeader>
          <CardContent>
            {intents.length === 0 ? (
              <p className="text-sm text-fg-soft">
                No intents yet — waiting on Precious/Alex score feed to propose trades.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {intents.slice(0, 5).map((intent) => {
                  const company = companyById(intent.companyId)
                  return (
                    <li
                      key={intent.key}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div>
                        <p className="font-mono text-sm text-fg">
                          {intent.action.toUpperCase()} {company?.ticker}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-fg-disabled">
                          {intent.trace.at(-1)}
                        </p>
                      </div>
                      <Badge
                        tone={
                          intent.state === 'confirmed'
                            ? 'success'
                            : intent.state === 'created'
                              ? 'warning'
                              : intent.state === 'rejected' || intent.state === 'failed'
                                ? 'danger'
                                : 'brand'
                        }
                        className="normal-case tracking-normal"
                      >
                        {intent.state}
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
