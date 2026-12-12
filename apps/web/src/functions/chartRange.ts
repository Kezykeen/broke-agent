import type { ChartRange } from '@broke-agent/marketdata'

export const CHART_RANGE_OPTIONS: { id: ChartRange; label: string; period: string }[] = [
  { id: '1d', label: '1D', period: 'today' },
  { id: '1w', label: '1W', period: 'past week' },
  { id: '1m', label: '1M', period: 'past month' },
  { id: '6m', label: '6M', period: 'past 6 months' },
  { id: '1y', label: '1Y', period: 'past year' },
]

const STORAGE_KEY = 'broke-agent:chart-range'

export function savedChartRange(): ChartRange {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (CHART_RANGE_OPTIONS.some((o) => o.id === v)) return v as ChartRange
  } catch {
    /* storage blocked */
  }
  return '6m'
}

export function saveChartRange(range: ChartRange) {
  try {
    localStorage.setItem(STORAGE_KEY, range)
  } catch {
    /* storage blocked */
  }
}

/** Axis label: time for 1D, weekday for 1W, day for 1M, month beyond. */
export function chartTick(t: number, range: ChartRange): string {
  const d = new Date(t)
  if (range === '1d') return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  if (range === '1w') return d.toLocaleDateString('en-US', { weekday: 'short' })
  if (range === '1m') return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return d.toLocaleDateString('en-US', { month: 'short' })
}

/** Tooltip label: always specific enough to tell points apart. */
export function chartTooltipLabel(t: number, range: ChartRange): string {
  const d = new Date(t)
  const day = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  if (range === '1d' || range === '1w') {
    return `${day}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
  }
  return range === '1y' ? `Week of ${day}` : day
}

export function formatChangePct(pct: number): string {
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`
}

/**
 * Where to put axis labels: the first point of each hour (1D), day (1W and
 * 1M) or month (6M and 1Y), thinned so labels don't crowd. Avoids the axis
 * repeating the same label when there are many points per period.
 */
export function chartTicks(times: number[], range: ChartRange, maxTicks = 7): number[] {
  const bucket = (t: number) => {
    const d = new Date(t)
    if (range === '1d') return `${d.getDate()}-${d.getHours()}`
    if (range === '1w' || range === '1m') return d.toDateString()
    return `${d.getFullYear()}-${d.getMonth()}`
  }
  const starts: number[] = []
  let prev = ''
  for (const t of times) {
    const b = bucket(t)
    if (b !== prev) starts.push(t)
    prev = b
  }
  if (starts.length <= maxTicks) return starts
  const step = Math.ceil(starts.length / maxTicks)
  return starts.filter((_, i) => i % step === 0)
}

/** Three evenly spaced y-axis values with a little room above and below. */
export function chartScale(values: number[]): { domain: [number, number]; ticks: number[] } {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const pad = Math.max((max - min) * 0.15, Math.abs(max) * 0.002, 0.01)
  const lo = min - pad
  const hi = max + pad
  return { domain: [lo, hi], ticks: [lo, (lo + hi) / 2, hi] }
}

/**
 * Y-axis for percent-change lines: round steps (1, 2, 2.5, 5, 10, 20, 25, 50…)
 * that always include 0%, about four or five labels in all.
 */
export function percentScale(values: number[]): { domain: [number, number]; ticks: number[] } {
  const min = Math.min(0, ...values)
  const max = Math.max(0, ...values)
  const raw = Math.max((max - min) / 4, 0.5)
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((st) => st >= raw) ?? 10 * pow
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 1000; v += step) ticks.push(Math.round(v * 100) / 100)
  return { domain: [lo, hi], ticks }
}

export function formatPercentTick(v: number): string {
  if (v === 0) return '0%'
  const digits = Number.isInteger(v) ? 0 : 1
  return `${v > 0 ? '+' : ''}${v.toFixed(digits)}%`
}
