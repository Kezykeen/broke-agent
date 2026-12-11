import type { Bucket } from '@broke-agent/contracts'
import { companyIdsForSymbols } from '../data/companies'

export type AllocationLine = Bucket['allocations'][number]

/** Equal weights that always sum to 100. */
export function equalAllocationPcts(count: number): number[] {
  if (count <= 0) return []
  const base = Math.floor(100 / count)
  const remainder = 100 - base * count
  return Array.from({ length: count }, (_, i) => base + (i === 0 ? remainder : 0))
}

/** Clamp + round so integer pcts sum to exactly 100. */
export function normalizeAllocationPcts(pcts: readonly number[]): number[] {
  if (pcts.length === 0) return []
  const clamped = pcts.map((p) => Math.max(0, Math.min(100, Math.round(p))))
  const sum = clamped.reduce((s, p) => s + p, 0)
  if (sum === 100) return clamped
  if (sum <= 0) return equalAllocationPcts(clamped.length)

  const scaled = clamped.map((p) => Math.round((p * 100) / sum))
  const scaledSum = scaled.reduce((s, p) => s + p, 0)
  let idx = 0
  for (let i = 1; i < scaled.length; i++) {
    if ((scaled[i] ?? 0) > (scaled[idx] ?? 0)) idx = i
  }
  scaled[idx] = (scaled[idx] ?? 0) + (100 - scaledSum)
  return scaled
}

function withCashSplit(
  rows: Omit<AllocationLine, 'cashLeft'>[],
  totalCash: bigint,
): AllocationLine[] {
  const out: AllocationLine[] = rows.map((row) => ({
    ...row,
    cashLeft: (totalCash * BigInt(row.pct)) / 100n,
  }))
  const sum = out.reduce((s, row) => s + row.cashLeft, 0n)
  if (out[0] && sum !== totalCash) {
    out[0] = {
      ...out[0],
      cashLeft: out[0].cashLeft + (totalCash - sum),
    }
  }
  return out
}

/**
 * Rebuild allocation lines to match the listen list.
 * Keeps tokenHeld for names that remain; redistributes cash by weight.
 * When the name set changes and no pcts are provided, equal-weights.
 */
export function syncAllocationsToSymbols(
  previous: readonly AllocationLine[],
  symbols: readonly string[],
  pcts?: readonly number[],
): AllocationLine[] {
  const companyIds = companyIdsForSymbols(symbols)
  if (companyIds.length === 0) return []

  const prevById = new Map(previous.map((row) => [row.companyId, row]))
  const sameSet =
    previous.length === companyIds.length &&
    companyIds.every((id) => prevById.has(id))

  const weights =
    pcts && pcts.length === companyIds.length
      ? normalizeAllocationPcts(pcts)
      : sameSet
        ? normalizeAllocationPcts(companyIds.map((id) => prevById.get(id)!.pct))
        : equalAllocationPcts(companyIds.length)

  const totalCash = previous.reduce((s, row) => s + row.cashLeft, 0n)

  return withCashSplit(
    companyIds.map((companyId, i) => ({
      companyId,
      pct: weights[i] ?? 0,
      tokenHeld: prevById.get(companyId)?.tokenHeld ?? 0n,
    })),
    totalCash,
  )
}

/** Apply custom pcts to the current allocation lines (same names). */
export function applyAllocationPcts(
  previous: readonly AllocationLine[],
  pcts: readonly number[],
): AllocationLine[] {
  if (previous.length === 0) return []
  const weights = normalizeAllocationPcts(
    pcts.length === previous.length
      ? pcts
      : previous.map((row) => row.pct),
  )
  const totalCash = previous.reduce((s, row) => s + row.cashLeft, 0n)
  return withCashSplit(
    previous.map((row, i) => ({
      companyId: row.companyId,
      pct: weights[i] ?? row.pct,
      tokenHeld: row.tokenHeld,
    })),
    totalCash,
  )
}

export function allocationCompanyIdsMatch(
  allocations: readonly AllocationLine[],
  symbols: readonly string[],
): boolean {
  const ids = companyIdsForSymbols(symbols)
  if (allocations.length !== ids.length) return false
  const set = new Set(allocations.map((a) => a.companyId))
  return ids.every((id) => set.has(id))
}

/**
 * A plan's buying money comes from its spend limit: a $100 limit with 25% on META
 * gives META $25 to buy with. Plans were saved with $0 cash in every stock, so
 * decisions sized every buy at $0. Fund the stocks from the limit, by weight,
 * when the plan has a signed limit but no cash and no shares yet.
 */
export function fundFromSpendLimit(bucket: Bucket, spent = 0n): Bucket {
  const cap = bucket.permission?.usdcCap ?? 0n
  const signed = Boolean(bucket.permission?.hash) && bucket.permission.hash !== 'pending_onchain'
  const cash = bucket.allocations.reduce((s, r) => s + r.cashLeft, 0n)
  const held = bucket.allocations.some((r) => r.tokenHeld > 0n)
  // Cash was split but the plan total stayed lower (0, or an older limit): the daily cap (a share of the total)
  // and the balance fallback then read $0 and cut every buy to nothing.
  if (cash > 0n && bucket.usdcTotal < cash) return { ...bucket, usdcTotal: cash }
  if (!signed || cap <= 0n || cash > 0n || held || !bucket.allocations.length) return bucket
  const budget = cap > spent ? cap - spent : 0n
  if (budget === 0n) return bucket
  return {
    ...bucket,
    usdcTotal: budget,
    allocations: withCashSplit(bucket.allocations.map(({ cashLeft: _c, ...r }) => r), budget),
  }
}

/** Re-split the plan's cash from a new spend limit (renewal), keeping shares held. */
export function refundFromSpendLimit(bucket: Bucket, spent = 0n): Bucket {
  const cap = bucket.permission?.usdcCap ?? 0n
  const budget = cap > spent ? cap - spent : 0n
  return {
    ...bucket,
    usdcTotal: budget,
    allocations: withCashSplit(bucket.allocations.map(({ cashLeft: _c, ...r }) => r), budget),
  }
}
