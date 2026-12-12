import type { Bucket } from '@broke-agent/contracts'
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
}

/**
 * The stocks the user owns, one row per stock, summed across every plan that
 * holds some (closed plans included: the tokens are still in their wallet).
 * Largest value first; stocks without a price go last.
 */
export function holdingsFrom(buckets: readonly Bucket[], quotes: readonly LiveQuote[]): {
  rows: Holding[]
  total: number
  unpriced: string[]
} {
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
      }
      row.shares += Number(a.tokenHeld) / 1_000_000
      if (!row.plans.some((p) => p.id === plan.id)) {
        row.plans.push({ id: plan.id, name: plan.name || 'Plan', closed: plan.status === 'closed' })
      }
      byStock.set(a.companyId, row)
    }
  }
  const rows = [...byStock.values()].map((r) => ({
    ...r,
    value: r.price != null && r.price > 0 ? r.shares * r.price : 0,
  }))
  rows.sort((a, b) => (b.price == null ? -1 : 0) - (a.price == null ? -1 : 0) || b.value - a.value)
  return {
    rows,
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

/** Shares can be tiny ($1 of a $700 stock): show enough digits to not read as 0. */
export function formatShares(n: number): string {
  if (n === 0) return '0'
  if (n >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: 4 })
  return n.toLocaleString('en-US', { maximumSignificantDigits: 4 })
}
