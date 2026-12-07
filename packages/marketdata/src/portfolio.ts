import type { HistoryPoint, LiveQuote } from './types.ts'

export type HoldingWeight = {
  companyId: string
  symbol: string
  /** Cash in USDC */
  cashUsdc: number
  /** Share count (not micro) */
  shares: number
}

/** Mark-to-market NAV from live quotes. */
export function markToMarket(
  holdings: HoldingWeight[],
  quotes: LiveQuote[],
): { navUsdc: number; lines: { companyId: string; valueUsdc: number; price: number }[] } {
  const byCompany = new Map(quotes.map((q) => [q.companyId, q]))
  const lines = holdings.map((h) => {
    const q = byCompany.get(h.companyId)
    const price = q?.price ?? 0
    const valueUsdc = h.cashUsdc + h.shares * price
    return { companyId: h.companyId, valueUsdc, price }
  })
  const navUsdc = lines.reduce((s, l) => s + l.valueUsdc, 0)
  return { navUsdc, lines }
}

/**
 * Equal-weight Yahoo index from real daily closes.
 * Values are index points ending at 100 — not a fake portfolio NAV.
 * Returns [] when history is unavailable (no invented series).
 */
export function portfolioSeriesFromHistory(
  histories: { symbol: string; points: HistoryPoint[] }[],
): { month: string; value: number }[] {
  if (histories.length === 0 || histories.every((h) => h.points.length === 0)) {
    return []
  }

  const base = histories.find((h) => h.points.length > 0)!.points
  const bySym = histories.map((h) => ({
    symbol: h.symbol,
    map: new Map(h.points.map((p) => [p.t, p.close])),
  }))

  const dated = base
    .map((p) => {
      const closes: number[] = []
      for (const series of bySym) {
        const c = series.map.get(p.t)
        if (c != null) closes.push(c)
      }
      if (closes.length === 0) return null
      const avg = closes.reduce((a, b) => a + b, 0) / closes.length
      return { t: p.t, avg }
    })
    .filter((p): p is { t: string; avg: number } => p != null)

  if (dated.length === 0) return []

  const pickCount = Math.min(6, dated.length)
  const step = Math.max(1, Math.floor((dated.length - 1) / Math.max(1, pickCount - 1)))
  const picked: { t: string; avg: number }[] = []
  for (let i = 0; i < pickCount - 1; i++) {
    picked.push(dated[Math.min(i * step, dated.length - 1)]!)
  }
  picked.push(dated[dated.length - 1]!)

  const lastAvg = picked[picked.length - 1]!.avg
  if (!(lastAvg > 0)) return []

  // Normalize to index ending at 100
  return picked.map((p) => {
    const d = new Date(p.t)
    const month = d.toLocaleString('en-US', { month: 'short' })
    return {
      month,
      value: Math.round((p.avg / lastAvg) * 1000) / 10,
    }
  })
}

/**
 * Scale a Yahoo index series (ends at 100) so the last point equals book NAV in $k.
 * Only call when book NAV > 0.
 */
export function scaleIndexToBookNav(
  series: { month: string; value: number }[],
  navUsdc: number,
): { month: string; value: number }[] {
  if (series.length === 0 || !(navUsdc > 0)) return series
  const last = series.at(-1)?.value ?? 100
  if (!(last > 0)) return series
  const targetK = navUsdc / 1000
  return series.map((p) => ({
    month: p.month,
    value: Math.round((p.value / last) * targetK * 10) / 10,
  }))
}
