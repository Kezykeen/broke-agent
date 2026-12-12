import { useEffect, useMemo, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { ChartRange, StockLinePoint } from '@broke-agent/marketdata'
import { Card, CardContent, CardHeader } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import { useBook } from '../../providers/BookProvider'
import { useMarketSeries } from '../../hooks/useMarketSeries'
import { companyByTicker } from '../../data/companies'
import { formatBookNav } from '../../functions/emptyBook'
import { formatGain, gainTone, holdingsFrom } from '../../functions/holdings'
import { overviewBookNav } from '../../functions/overviewWallet'
import {
  CHART_RANGE_OPTIONS,
  chartScale,
  chartTick,
  chartTicks,
  chartTooltipLabel,
  formatChangePct,
  formatPercentTick,
  percentScale,
  saveChartRange,
  savedChartRange,
} from '../../functions/chartRange'
import { cn } from '../../lib/cn'

const AXIS_TICK = { fill: 'var(--fg-soft)', fontSize: 11, fontFamily: 'IBM Plex Mono' }

/**
 * One colour per watched stock (the list holds at most 5), checked for
 * colour-blind separation and contrast on the dark card. Green and red are
 * left out on purpose: they mean up and down elsewhere in the app. A stock
 * keeps its colour when others are hidden.
 */
const STOCK_COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b']
const stockColor = (i: number) => STOCK_COLORS[i % STOCK_COLORS.length]!

/**
 * Overview chart with timeline buttons (1D to 1Y). Before the user owns
 * anything it draws one line per watched stock: its percent change since the
 * start of the range, with a key that can hide or show each line. Once they
 * own stocks it shows their portfolio value instead.
 */
export function OverviewChartCard() {
  const { buckets, quotes, trades, watchedSymbols, bookHydrating, marketStatus } = useBook()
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
  const [hidden, setHidden] = useState<string[]>([])
  const visible = members.filter((m) => !hidden.includes(m.symbol))
  function toggle(symbol: string) {
    setHidden((h) =>
      h.includes(symbol)
        ? h.filter((x) => x !== symbol)
        : visible.length > 1 // always keep at least one line
          ? [...h, symbol]
          : h,
    )
  }
  const lines: StockLinePoint[] = data?.range === shown ? (data.lines ?? []) : []
  // Y-axis fits the visible lines (and always includes 0%, the starting point).
  const lineVals = lines.flatMap((p) =>
    visible.map((m) => p.values[m.symbol]).filter((v): v is number => v != null),
  )
  const lineScale = lineVals.length ? percentScale(lineVals) : null
  const lineTicks = useMemo(
    () => chartTicks(lines.map((p) => p.t), shown, narrow ? 4 : 7),
    [lines, shown, narrow],
  )
  const loading = bookHydrating || (series.isLoading && !data)
  const switching = series.isFetching && data?.range !== range
  const closedDay = shown === '1d' && data != null && data.marketState !== 'REGULAR'

  function pick(next: ChartRange) {
    setRange(next)
    saveChartRange(next)
  }

  const headline = isBook ? formatBookNav(overviewBookNav(buckets, quotes)) : change != null ? formatChangePct(change) : '—'
  // Real gain or loss on the stocks the user owns, against what they paid.
  const owned = holdingsFrom(buckets, quotes, trades)
  const sub = isBook
    ? owned.paidTotal > 0
      ? '' // shown as the coloured gain line below the value instead
      : 'Marked to live prices · all open plans'
    : change != null
      ? closedDay
        ? 'Market closed: showing the last session'
        : ''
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
              {isBook ? (
                <>
                  <p className="mt-2 font-mono text-4xl font-semibold tracking-tight">{headline}</p>
                  {owned.paidTotal > 0 && (
                    <p className="mt-1 font-mono text-[12px]">
                      <span className={gainTone(owned.gainTotal)}>{formatGain(owned.gainTotal, owned.gainPct)}</span>
                      <span className="text-fg-soft"> on your stocks since you bought</span>
                    </p>
                  )}
                </>
              ) : (
                <p className="mt-2 text-xl font-semibold tracking-tight text-fg">
                  How your stocks moved {option.period === 'today' ? 'today' : `over the ${option.period}`}
                </p>
              )}
              {sub && <p className="mt-1 font-mono text-[10px] text-fg-disabled">{sub}</p>}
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
        {isBook && (
          <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-fg-disabled">
            Average of
          </span>
        )}
        {members.map((m, i) => {
          const company = companyByTicker(m.symbol)
          const off = !isBook && hidden.includes(m.symbol)
          const Tag = isBook ? 'span' : 'button'
          return (
            <Tag
              key={m.symbol}
              {...(isBook
                ? {}
                : {
                    type: 'button' as const,
                    'aria-pressed': !off,
                    onClick: () => toggle(m.symbol),
                  })}
              title={
                company
                  ? `${company.name}: ${m.changePct != null ? formatChangePct(m.changePct) : 'no prices'} ${option.period}${isBook ? '' : off ? ' · click to show' : ' · click to hide'}`
                  : undefined
              }
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-sunken/40 px-2.5 py-0.5 font-mono text-[11px] transition-opacity',
                !isBook && 'cursor-pointer hover:border-fg-soft/40',
                off && 'opacity-40',
              )}
            >
              {!isBook && (
                <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: stockColor(i) }} />
              )}
              <span className="text-fg">{m.symbol}</span>
              {m.changePct != null ? (
                <span className={m.changePct >= 0 ? 'text-fg-success' : 'text-fg-danger'}>
                  {formatChangePct(m.changePct)}
                </span>
              ) : (
                <span className="text-fg-disabled">{data ? 'no prices' : '…'}</span>
              )}
            </Tag>
          )
        })}
      </div>
      <CardContent className={cn('min-h-56 flex-1 pt-1 transition-opacity', switching && 'opacity-50')}>
        {loading ? (
          <div className="flex h-full items-end gap-1.5 px-1 pb-1" role="status" aria-label="Loading chart">
            {[40, 55, 35, 70, 48, 82, 60, 75, 45, 68, 52, 78].map((h, i) => (
              <Skeleton key={i} className="min-w-0 flex-1 rounded-[3px]" style={{ height: `${h}%` }} />
            ))}
          </div>
        ) : (isBook ? points.length === 0 : lines.length === 0) ? (
          <div className="grid h-full place-items-center">
            <p className="font-mono text-sm text-fg-soft">
              {series.isError ? 'Couldn’t load prices for this timeline' : 'No chart data for this watch list yet'}
            </p>
          </div>
        ) : !isBook ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={lines} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="0" />
              <XAxis
                dataKey="t"
                axisLine={false}
                tickLine={false}
                tick={AXIS_TICK}
                tickFormatter={(t: number) => chartTick(t, shown)}
                ticks={lineTicks}
                interval={0}
                minTickGap={8}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={AXIS_TICK}
                width={56}
                domain={lineScale?.domain}
                ticks={lineScale?.ticks}
                tickFormatter={formatPercentTick}
              />
              <ReferenceLine y={0} stroke="var(--fg-disabled)" strokeDasharray="4 4" />
              <Tooltip
                cursor={{ stroke: 'var(--fg-disabled)', strokeWidth: 1 }}
                content={({ active, label, payload }) =>
                  active && payload?.length ? (
                    <div className="rounded-[8px] border border-border bg-surface-overlay px-3 py-2 font-mono text-[12px] text-fg shadow-lg">
                      <p className="mb-1 text-fg-soft">{chartTooltipLabel(Number(label), shown)}</p>
                      {[...payload]
                        .sort((a, b) => Number(b.value) - Number(a.value))
                        .map((p) => (
                          <p key={String(p.name)} className="flex items-center gap-2">
                            <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: p.color }} />
                            <span className="w-12">{p.name}</span>
                            <span className={Number(p.value) >= 0 ? 'text-fg-success' : 'text-fg-danger'}>
                              {formatChangePct(Number(p.value))}
                            </span>
                          </p>
                        ))}
                    </div>
                  ) : null
                }
              />
              {members.map((m, i) =>
                hidden.includes(m.symbol) ? null : (
                  <Line
                    key={m.symbol}
                    name={m.symbol}
                    type="monotone"
                    dataKey={(p: StockLinePoint) => p.values[m.symbol]}
                    stroke={stockColor(i)}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4, fill: stockColor(i), stroke: 'var(--surface)', strokeWidth: 2 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                ),
              )}
            </LineChart>
          </ResponsiveContainer>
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
