import type { Bucket, Trade } from '@broke-agent/contracts'
import type { LiveQuote } from '@broke-agent/marketdata'

export type Holding = {
  companyId: string
  /** Whole shares (book tokenHeld is 6-decimal fixed point). */
  shares: number
  /** Live price per share; null when there is no quote for it. */
  price: number | null
  /** shares × price; 0 when there is no price. */
  value: number
  /** Plans that hold this stock. */
  plans: { id: string; name: string; closed: boolean }[]
  /**
   * What the shares still held cost, at the average price paid across every
   * completed buy (selling some takes its share of the cost with it). Null
   * when no completed buy is on record for this stock.
   */
  paid: number | null
  /** value - paid; null without a price or a cost. */
  gain: number | null
  /** gain as a percent of paid. */
  gainPct: number | null
}

/**
 * The stocks the user owns, one row per stock, summed across every plan that
 * holds some (closed plans included: the tokens are still in their wallet).
 * Largest value first; stocks without a price go last.
 */
export function holdingsFrom(
  buckets: readonly Bucket[],
  quotes: readonly LiveQuote[],
  trades: readonly Trade[] = [],
): {
  rows: Holding[]
  total: number
  unpriced: string[]
  /** Cost and gain across the rows that have both a price and a cost. */
  paidTotal: number
  gainTotal: number
  gainPct: number | null
} {
  // Average price paid per share, from every completed buy of each stock.
  const bought = new Map<string, { usdc: number; shares: number }>()
  for (const t of trades) {
    if (t.userAction === 'sell') continue
    const b = bought.get(t.companyId) ?? { usdc: 0, shares: 0 }
    b.usdc += Number(t.amountIn) / 1_000_000
    b.shares += Number(t.amountOut) / 1_000_000
    bought.set(t.companyId, b)
  }
  const avgCost = (id: string) => {
    const b = bought.get(id)
    return b && b.shares > 0 ? b.usdc / b.shares : null
  }
  const price = new Map(quotes.map((q) => [q.companyId, q.price]))
  const byStock = new Map<string, Holding>()
  for (const plan of buckets) {
    for (const a of plan.allocations) {
      if (a.tokenHeld <= 0n) continue
      const row = byStock.get(a.companyId) ?? {
        companyId: a.companyId,
        shares: 0,
        price: price.get(a.companyId) ?? null,
        value: 0,
        plans: [],
        paid: null,
        gain: null,
        gainPct: null,
      }
      row.shares += Number(a.tokenHeld) / 1_000_000
      if (!row.plans.some((p) => p.id === plan.id)) {
        row.plans.push({ id: plan.id, name: plan.name || 'Plan', closed: plan.status === 'closed' })
      }
      byStock.set(a.companyId, row)
    }
  }
  const rows = [...byStock.values()].map((r) => {
    const priced = r.price != null && r.price > 0
    const value = priced ? r.shares * r.price! : 0
    const cost = avgCost(r.companyId)
    const paid = cost != null ? r.shares * cost : null
    const gain = priced && paid != null ? value - paid : null
    return { ...r, value, paid, gain, gainPct: gain != null && paid ? (gain / paid) * 100 : null }
  })
  rows.sort((a, b) => (b.price == null ? -1 : 0) - (a.price == null ? -1 : 0) || b.value - a.value)
  const counted = rows.filter((r) => r.gain != null)
  const paidTotal = counted.reduce((s, r) => s + r.paid!, 0)
  const gainTotal = counted.reduce((s, r) => s + r.gain!, 0)
  return {
    rows,
    paidTotal,
    gainTotal,
    gainPct: paidTotal > 0 ? (gainTotal / paidTotal) * 100 : null,
    total: rows.reduce((s, r) => s + r.value, 0),
    unpriced: rows.filter((r) => r.price == null || r.price <= 0).map((r) => r.companyId),
  }
}

export function formatDollars(n: number): string {
  return n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

/** "+$0.43 (+2.9%)" or "-$0.01 (-0.1%)"; amounts under a cent read as $0.00. */
export function formatGain(gain: number, pct: number | null): string {
  const sign = gain > 0.004 ? '+' : gain < -0.004 ? '−' : ''
  const amount = formatDollars(Math.abs(gain))
  const p = pct == null ? '' : ` (${pct > 0.04 ? '+' : pct < -0.04 ? '−' : ''}${Math.abs(pct).toFixed(1)}%)`
  return `${sign}${amount}${p}`
}

/** Colour for a gain: green up, red down, plain when it rounds to nothing. */
export function gainTone(gain: number): string {
  return gain > 0.004 ? 'text-fg-success' : gain < -0.004 ? 'text-fg-danger' : 'text-fg-soft'
}

/** Shares can be tiny ($1 of a $700 stock): show enough digits to not read as 0. */
export function formatShares(n: number): string {
  if (n === 0) return '0'
  if (n >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: 4 })
  return n.toLocaleString('en-US', { maximumSignificantDigits: 4 })
}
