import { fetchYahooSeries } from './yahoo.ts'

/** Timeline buttons on the Overview chart, and what each asks Yahoo for. */
export const CHART_RANGES = {
  '1d': { range: '1d', interval: '5m' },
  '1w': { range: '5d', interval: '30m' },
  '1m': { range: '1mo', interval: '1d' },
  '6m': { range: '6mo', interval: '1d' },
  '1y': { range: '1y', interval: '1wk' },
} as const

export type ChartRange = keyof typeof CHART_RANGES

export function isChartRange(v: string | null | undefined): v is ChartRange {
  return v != null && Object.hasOwn(CHART_RANGES, v)
}

export type IndexPoint = {
  /** Epoch milliseconds. */
  t: number
  /** Equal-weight index: 100 = the start of the range. */
  value: number
}

export type StockLinePoint = {
  /** Epoch milliseconds. */
  t: number
  /** Symbol -> percent change since the start of the range. */
  values: Record<string, number>
}

export type IndexSeries = {
  range: ChartRange
  points: IndexPoint[]
  /** Change over the range, in percent; null when there is no data. */
  changePct: number | null
  /**
   * Each stock's own line: percent change from its first price in the range,
   * on shared timestamps (a stock with no point at a time keeps its last value).
   */
  lines: StockLinePoint[]
  /** Each stock in the index and its own change over the range (null: no prices came back). */
  members: { symbol: string; changePct: number | null }[]
  /** REGULAR, PRE, POST or CLOSED, from the first symbol that answered. */
  marketState: string
  asOf: string
}

const MAX_POINTS = 90

/**
 * Equal-weight index across symbols: each stock is rescaled to 100 at its
 * first price in the range, then the stocks are averaged at every timestamp
 * (carrying a stock's last price forward when it has no point there).
 * Real prices only: returns no points when nothing came back.
 */
export function indexFromSeries(
  series: { points: { t: number; close: number }[] }[],
): IndexPoint[] {
  const usable = series.filter((s) => s.points.length > 0)
  if (usable.length === 0) return []
  const times = [...new Set(usable.flatMap((s) => s.points.map((p) => p.t)))].sort((a, b) => a - b)
  const cursors = usable.map(() => 0)
  const last: (number | null)[] = usable.map(() => null)
  const out: IndexPoint[] = []
  for (const t of times) {
    let sum = 0
    let n = 0
    usable.forEach((s, i) => {
      while (cursors[i]! < s.points.length && s.points[cursors[i]!]!.t <= t) {
        last[i] = s.points[cursors[i]!]!.close
        cursors[i]! += 1
      }
      const first = s.points[0]!.close
      if (last[i] != null && first > 0) {
        sum += (last[i]! / first) * 100
        n += 1
      }
    })
    if (n > 0) out.push({ t, value: Math.round((sum / n) * 100) / 100 })
  }
  return thin(out, MAX_POINTS)
}

/** Every stock's percent change since its first price, on shared timestamps. */
export function stockLines(
  series: { symbol: string; points: { t: number; close: number }[] }[],
): StockLinePoint[] {
  const usable = series.filter((s) => s.points.length > 0)
  if (usable.length === 0) return []
  const times = [...new Set(usable.flatMap((s) => s.points.map((p) => p.t)))].sort((a, b) => a - b)
  const cursors = usable.map(() => 0)
  const last: (number | null)[] = usable.map(() => null)
  const out: StockLinePoint[] = []
  for (const t of times) {
    const values: Record<string, number> = {}
    usable.forEach((s, i) => {
      while (cursors[i]! < s.points.length && s.points[cursors[i]!]!.t <= t) {
        last[i] = s.points[cursors[i]!]!.close
        cursors[i]! += 1
      }
      const first = s.points[0]!.close
      if (last[i] != null && first > 0) {
        values[s.symbol] = Math.round((last[i]! / first - 1) * 10000) / 100
      }
    })
    out.push({ t, values })
  }
  return thin(out, MAX_POINTS)
}

/** Keep at most `max` points, evenly spaced, always including the last one. */
function thin<T>(points: T[], max: number): T[] {
  if (points.length <= max) return points
  const step = (points.length - 1) / (max - 1)
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]!)
}

export async function fetchIndexSeries(symbols: string[], range: ChartRange): Promise<IndexSeries> {
  const { range: yRange, interval } = CHART_RANGES[range]
  const results = await Promise.all(
    symbols.map((s) => fetchYahooSeries(s, yRange, interval).catch(() => null)),
  )
  const ok = results.filter((r): r is NonNullable<typeof r> => r != null)
  const points = indexFromSeries(ok)
  const first = points[0]?.value
  const end = points.at(-1)?.value
  return {
    range,
    points,
    changePct:
      first != null && end != null && first > 0 ? Math.round((end / first - 1) * 10000) / 100 : null,
    lines: stockLines(ok),
    members: symbols.map((symbol, i) => {
      const pts = results[i]?.points ?? []
      const a = pts[0]?.close
      const b = pts.at(-1)?.close
      return {
        symbol: symbol.toUpperCase(),
        changePct: a != null && b != null && a > 0 ? Math.round((b / a - 1) * 10000) / 100 : null,
      }
    }),
    marketState: ok[0]?.marketState ?? 'CLOSED',
    asOf: new Date().toISOString(),
  }
}
