import type { Bucket, Trade, WalletSnapshot } from '@broke-agent/contracts'
import { spentAgainstCap } from '@broke-agent/executor'
import type { LiveQuote } from '@broke-agent/marketdata'
import type { SpendLockReason } from './spendLockReason'
import { openPlans } from './bookPlans'
import { markBucketNav } from './markBucket'

export type OverviewAllocation = {
  companyId: string
  pct: number
  cashLeft: bigint
  tokenHeld: bigint
}

export type OverviewSpend = {
  allowanceLeft: bigint
  periodCap: bigint
  authorized: boolean
  livePlanCount: number
}

function hasSignedGrant(plan: Bucket): boolean {
  const hash = plan.permission.hash
  return Boolean(hash) && hash !== 'pending_onchain'
}

/** Remaining spend for one plan. Active plan uses the chain-backed snapshot. */
export function planAllowanceLeft(
  plan: Bucket,
  trades: readonly Trade[],
  offset: bigint,
  activeId: string,
  snapshot: WalletSnapshot,
): bigint {
  if (plan.status !== 'active') return 0n
  const expires = Date.parse(plan.permission.expires)
  if (!Number.isFinite(expires) || expires <= Date.now()) return 0n

  if (plan.id === activeId && snapshot.bucketId === plan.id) {
    if (!snapshot.authorized || snapshot.allowanceLeft <= 0n) return 0n
    return snapshot.allowanceLeft
  }

  if (!hasSignedGrant(plan)) return 0n
  const spent = spentAgainstCap(trades, plan.id)
  const effective = spent > offset ? spent - offset : 0n
  const left = plan.permission.usdcCap - effective
  return left > 0n ? left : 0n
}

export function planSpendLooksReady(input: {
  plan: Bucket | undefined
  trades: readonly Trade[]
  offset: bigint
  activeId: string
  snapshot: WalletSnapshot
}): boolean {
  if (!input.plan) return false
  return (
    planAllowanceLeft(
      input.plan,
      input.trades,
      input.offset,
      input.activeId,
      input.snapshot,
    ) > 0n
  )
}

/** Combined NAV of every open plan, marked to live quotes when available. */
export function overviewBookNav(
  buckets: readonly Bucket[],
  quotes: readonly LiveQuote[] = [],
): bigint {
  return openPlans(buckets).reduce((sum, plan) => {
    const marked = quotes.length ? markBucketNav(plan, [...quotes]) : plan
    return sum + marked.usdcTotal
  }, 0n)
}

/** Live remaining spend across open plans, plus the caps those leftovers sit under. */
export function overviewSpend(input: {
  buckets: readonly Bucket[]
  trades: readonly Trade[]
  offsets: Record<string, bigint>
  activeId: string
  snapshot: WalletSnapshot
}): OverviewSpend {
  const open = openPlans(input.buckets)
  let allowanceLeft = 0n
  let periodCap = 0n
  let livePlanCount = 0

  for (const plan of open) {
    const left = planAllowanceLeft(
      plan,
      input.trades,
      input.offsets[plan.id] ?? 0n,
      input.activeId,
      input.snapshot,
    )
    if (left > 0n) {
      allowanceLeft += left
      periodCap += plan.permission.usdcCap
      livePlanCount += 1
    }
  }

  return {
    allowanceLeft,
    periodCap,
    authorized: livePlanCount > 0 && allowanceLeft > 0n,
    livePlanCount,
  }
}

export function overviewSpendLock(
  spend: OverviewSpend,
  buckets: readonly Bucket[],
): SpendLockReason {
  if (spend.authorized) {
    return {
      locked: false,
      label: 'Spend ready',
      detail: `${Number(spend.allowanceLeft) / 1e6} USDC left across live plans`,
    }
  }

  if (openPlans(buckets).length === 0) {
    return {
      locked: true,
      label: 'Spend locked',
      detail: 'Create a plan to authorize spend',
    }
  }

  return {
    locked: true,
    label: 'Spend locked',
    detail: 'No live spend across your plans — activate or renew spend in Plans',
  }
}

/**
 * Roll open-plan allocations up by ticker.
 * Weights follow marked value (cash + shares × live price), then cash if marks are missing.
 */
export function overviewAllocations(
  buckets: readonly Bucket[],
  quotes: readonly LiveQuote[] = [],
): OverviewAllocation[] {
  const priceById = new Map(quotes.map((q) => [q.companyId, q.price]))
  const byId = new Map<
    string,
    { cashLeft: bigint; tokenHeld: bigint; value: number }
  >()

  for (const plan of openPlans(buckets)) {
    for (const row of plan.allocations) {
      const prev = byId.get(row.companyId) ?? {
        cashLeft: 0n,
        tokenHeld: 0n,
        value: 0,
      }
      const price = priceById.get(row.companyId) ?? 0
      const shares = Number(row.tokenHeld) / 1_000_000
      const value =
        Number(row.cashLeft) / 1_000_000 + (price > 0 ? shares * price : 0)
      byId.set(row.companyId, {
        cashLeft: prev.cashLeft + row.cashLeft,
        tokenHeld: prev.tokenHeld + row.tokenHeld,
        value: prev.value + value,
      })
    }
  }

  const rows = [...byId.entries()]
  const totalValue = rows.reduce((sum, [, row]) => sum + row.value, 0)
  const totalCash = rows.reduce((sum, [, row]) => sum + row.cashLeft, 0n)

  return rows
    .map(([companyId, row]) => {
      let pct = 0
      if (totalValue > 0) pct = Math.round((row.value / totalValue) * 100)
      else if (totalCash > 0n) {
        pct = Math.round(Number((row.cashLeft * 100n) / totalCash))
      }
      return {
        companyId,
        pct,
        cashLeft: row.cashLeft,
        tokenHeld: row.tokenHeld,
      }
    })
    .sort(
      (a, b) =>
        b.pct - a.pct ||
        (a.cashLeft === b.cashLeft
          ? a.companyId.localeCompare(b.companyId)
          : b.cashLeft > a.cashLeft
            ? 1
            : -1),
    )
}

/** Sidebar risk when Overview is showing the whole wallet. */
export function overviewRiskLabel(buckets: readonly Bucket[]): string {
  const risks = [...new Set(openPlans(buckets).map((plan) => plan.risk))]
  if (risks.length === 0) return '—'
  if (risks.length === 1) return risks[0]!
  return 'Mixed'
}
