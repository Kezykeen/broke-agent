import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { ChartRange } from '@broke-agent/marketdata'
import { Card, CardContent, CardHeader } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import { useBook } from '../../providers/BookProvider'
import { useMarketSeries } from '../../hooks/useMarketSeries'
import { companyByTicker } from '../../data/companies'
import { settingsPath } from '../../data/dashboardNav'
import { formatBookNav } from '../../functions/emptyBook'
import { overviewBookNav } from '../../functions/overviewWallet'
import {
  CHART_RANGE_OPTIONS,
  chartScale,
  chartTick,
  chartTicks,
  chartTooltipLabel,
  formatChangePct,
  saveChartRange,
  savedChartRange,
} from '../../functions/chartRange'
import { cn } from '../../lib/cn'

const AXIS_TICK = { fill: 'var(--fg-soft)', fontSize: 11, fontFamily: 'IBM Plex Mono' }

/**
 * Overview chart with timeline buttons (1D to 1Y). Before the user owns
 * anything it charts the watch list as an index (100 = start of the range);
 * once they do, the same movement is scaled to their portfolio value.
 */
export function OverviewChartCard() {
  const navigate = useNavigate()
  const { buckets, quotes, watchedSymbols, bookHydrating, marketStatus } = useBook()
  const [range, setRange] = useState<ChartRange>(savedChartRange)
  const series = useMarketSeries(watchedSymbols, range, !bookHydrating)
  // While a new range loads, the old line stays up: label it by the range it really shows.
  const shown: ChartRange = series.data?.range ?? range
  const option = CHART_RANGE_OPTIONS.find((o) => o.id === shown)!

  const bookUsdc = Number(overviewBookNav(buckets, quotes)) / 1e6
  const isBook = bookUsdc > 0
  const data = series.data
  const points = useMemo(() => {
    const raw = data?.points ?? []
    const last = raw.at(-1)?.value
    if (!isBook || !last) return raw
    return raw.map((p) => ({ t: p.t, value: Math.round((p.value / last) * bookUsdc * 100) / 100 }))
  }, [data, isBook, bookUsdc])

  const narrow = useNarrow()
  const xTicks = useMemo(
    () => chartTicks(points.map((p) => p.t), shown, narrow ? 4 : 7),
    [points, shown, narrow],
  )
  const yScale = useMemo(() => (points.length ? chartScale(points.map((p) => p.value)) : null), [points])
  const yDecimals = yScale ? (yScale.domain[1] - yScale.domain[0] < 3 ? 2 : yScale.domain[1] >= 100 ? 0 : 1) : 0
  const change = data?.changePct ?? null
  // The stocks behind the line, with each one's own move once prices arrive.
  const members =
    data && data.range === shown && data.members?.length
      ? data.members
      : watchedSymbols.map((symbol) => ({ symbol: symbol.toUpperCase(), changePct: null }))
  const loading = bookHydrating || (series.isLoading && !data)
  const switching = series.isFetching && data?.range !== range
  const closedDay = shown === '1d' && data != null && data.marketState !== 'REGULAR'

  function pick(next: ChartRange) {
    setRange(next)
    saveChartRange(next)
  }

  const headline = isBook ? formatBookNav(overviewBookNav(buckets, quotes)) : change != null ? formatChangePct(change) : '—'
  const sub = isBook
    ? change != null
      ? `${formatChangePct(change)} ${option.period} · all open plans`
      : 'Marked to live prices · all open plans'
    : change != null
      ? `Your watch list ${option.period}${closedDay ? ' · market closed, last session' : ''}`
      : series.isError || marketStatus === 'error'
        ? 'Price history unavailable'
        : 'No price history yet'

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
            {isBook ? 'Portfolio value' : 'Watch list'}
          </p>
          {loading ? (
            <>
              <Skeleton className="mt-2 h-10 w-28" />
              <Skeleton className="mt-2 h-2.5 w-40" />
            </>
          ) : (
            <>
              <p
                className={cn(
                  'mt-2 font-mono text-4xl font-semibold tracking-tight',
                  !isBook && change != null && (change >= 0 ? 'text-fg-success' : 'text-fg-danger'),
                )}
              >
                {headline}
              </p>
              <p className="mt-1 font-mono text-[10px] text-fg-disabled">{sub}</p>
            </>
          )}
        </div>
        <div role="tablist" aria-label="Chart timeline" className="flex shrink-0 gap-1 rounded-[10px] border border-border bg-surface-sunken/40 p-1">
          {CHART_RANGE_OPTIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              role="tab"
              aria-selected={range === o.id}
              aria-label={`Show ${o.period}`}
              onClick={() => pick(o.id)}
              className={cn(
                'rounded-[7px] px-2.5 py-1 font-mono text-[12px] transition-colors',
                range === o.id ? 'bg-brand-soft text-brand' : 'text-fg-soft hover:text-fg',
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </CardHeader>
      <div className="flex flex-wrap items-center gap-1.5 px-6 pb-2">
        <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-fg-disabled">
          Average of
        </span>
        {members.map((m) => {
          const company = companyByTicker(m.symbol)
          return (
            <span
              key={m.symbol}
              title={
                company
                  ? `${company.name}: ${m.changePct != null ? formatChangePct(m.changePct) : 'no prices'} ${option.period}`
                  : undefined
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-sunken/40 px-2.5 py-0.5 font-mono text-[11px]"
            >
              <span className="text-fg">{m.symbol}</span>
              {m.changePct != null ? (
                <span className={m.changePct >= 0 ? 'text-fg-success' : 'text-fg-danger'}>
                  {formatChangePct(m.changePct)}
                </span>
              ) : (
                <span className="text-fg-disabled">{data ? 'no prices' : '…'}</span>
              )}
            </span>
          )
        })}
        <button
          type="button"
          onClick={() => navigate(settingsPath('preferences'))}
          className="ml-1 font-mono text-[11px] text-fg-soft underline decoration-dotted underline-offset-4 hover:text-fg"
        >
          Edit list
        </button>
      </div>
      <CardContent className={cn('h-56 pt-1 transition-opacity', switching && 'opacity-50')}>
        {loading ? (
          <div className="flex h-full items-end gap-1.5 px-1 pb-1" role="status" aria-label="Loading chart">
            {[40, 55, 35, 70, 48, 82, 60, 75, 45, 68, 52, 78].map((h, i) => (
              <Skeleton key={i} className="min-w-0 flex-1 rounded-[3px]" style={{ height: `${h}%` }} />
            ))}
          </div>
        ) : points.length === 0 ? (
          <div className="grid h-full place-items-center">
            <p className="font-mono text-sm text-fg-soft">
              {series.isError ? 'Couldn’t load prices for this timeline' : 'No chart data for this watch list yet'}
            </p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="0" />
              <XAxis
                dataKey="t"
                axisLine={false}
                tickLine={false}
                tick={AXIS_TICK}
                tickFormatter={(t: number) => chartTick(t, shown)}
                ticks={xTicks}
                interval={0}
                minTickGap={8}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={AXIS_TICK}
                width={56}
                domain={yScale?.domain}
                ticks={yScale?.ticks}
                tickFormatter={(v: number) => `${isBook ? '$' : ''}${v.toFixed(yDecimals)}`}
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
                labelFormatter={(t) => chartTooltipLabel(Number(t), shown)}
                formatter={(value) =>
                  isBook ? [`$${Number(value).toFixed(2)}`, 'Value'] : [Number(value).toFixed(2), 'Index (100 = start)']
                }
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke="#3dff9a"
                strokeWidth={2}
                dot={points.length <= 24 ? { r: 3, fill: '#3dff9a', strokeWidth: 0 } : false}
                activeDot={{ r: 5, fill: '#07080c', stroke: '#3dff9a', strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  )
}

/** True on phone-width screens, so the axis shows fewer labels. */
function useNarrow() {
  const query = '(max-width: 639px)'
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setNarrow(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return narrow
}
