import type { Bucket } from '@broke-agent/contracts'
import { companyById, normalizeSymbol } from '../data/companies'
import {
  equalAllocationPcts,
  normalizeAllocationPcts,
  type AllocationLine,
} from './syncBucketAllocations'

/** Tickers currently held by a plan, in allocation order. */
export function symbolsFromAllocations(
  allocations: readonly { companyId: string }[],
): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const row of allocations) {
    const ticker = companyById(row.companyId)?.ticker ?? row.companyId.toUpperCase()
    const symbol = normalizeSymbol(ticker) ?? ticker
    if (seen.has(symbol)) continue
    seen.add(symbol)
    out.push(symbol)
  }
  return out
}

/** Every open plan's stocks, for quotes, research, and news. */
export function unionPlanSymbols(
  buckets: readonly Bucket[],
  fallback: readonly string[] = [],
): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const push = (raw: string) => {
    const symbol = normalizeSymbol(raw)
    if (!symbol || seen.has(symbol)) return
    seen.add(symbol)
    out.push(symbol)
  }
  for (const plan of buckets) {
    if (plan.status === 'closed') continue
    for (const symbol of symbolsFromAllocations(plan.allocations)) push(symbol)
  }
  if (out.length === 0) {
    for (const symbol of fallback) push(symbol)
  }
  return out
}

/**
 * Suggested weights when a plan's stock set changes.
 * Names that stay keep their relative weight; new names take an average slot.
 */
export function suggestPlanWeights(
  previous: readonly AllocationLine[],
  symbols: readonly string[],
): number[] {
  const ids = symbols.map(
    (symbol) => companyById(symbol)?.id ?? symbol.toLowerCase(),
  )
  if (ids.length === 0) return []
  const prev = new Map(previous.map((row) => [row.companyId, row.pct]))
  const same =
    previous.length === ids.length && ids.every((id) => prev.has(id))
  if (same) return ids.map((id) => prev.get(id) ?? 0)

  const kept = ids.filter((id) => prev.has(id))
  if (kept.length === 0) return equalAllocationPcts(ids.length)

  const keptSum =
    kept.reduce((sum, id) => sum + (prev.get(id) ?? 0), 0) || kept.length
  const slot = Math.max(1, Math.round(keptSum / kept.length))
  return normalizeAllocationPcts(
    ids.map((id) => (prev.has(id) ? (prev.get(id) ?? 0) : slot)),
  )
}

export function heldSymbolsBlockingRemoval(
  allocations: readonly AllocationLine[],
  nextSymbols: readonly string[],
): string[] {
  const next = new Set(
    symbolsFromAllocations(
      nextSymbols.map((symbol) => ({
        companyId: companyById(symbol)?.id ?? symbol.toLowerCase(),
      })),
    ),
  )
  return allocations
    .filter((row) => row.tokenHeld > 0n)
    .map((row) => companyById(row.companyId)?.ticker ?? row.companyId.toUpperCase())
    .filter((ticker) => !next.has(ticker))
}
