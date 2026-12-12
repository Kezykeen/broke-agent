import type { Bucket, OrderIntent, Trade } from '@broke-agent/contracts'

/**
 * Apply a settled trade to bucket allocations.
 * Fair-fill demo: NAV (usdcTotal) unchanged; cash ↔ tokenHeld move inside the line.
 * tokenHeld and amountOut are 6-decimal micro-shares; amountIn is micro-USDC.
 */
export function applyTradeToBucket(bucket: Bucket, trade: Trade, sign: 1n | -1n = 1n): Bucket {
  const isSell = trade.userAction === 'sell'
  const clamp = (v: bigint) => (v > 0n ? v : 0n)

  const allocations = bucket.allocations.map((row) => {
    if (row.companyId !== trade.companyId) return row
    // A buy spends cash for shares, a sell the reverse; sign -1 undoes a fill.
    const cash = (isSell ? trade.amountIn : -trade.amountIn) * sign
    const shares = (isSell ? -trade.amountOut : trade.amountOut) * sign
    return {
      ...row,
      cashLeft: clamp(row.cashLeft + cash),
      tokenHeld: clamp(row.tokenHeld + shares),
    }
  })

  return { ...bucket, allocations }
}

/** The parts of a wallet book a fill touches. */
export type FillableBook = {
  bucket: unknown
  buckets?: unknown[]
  intents: unknown[]
  trades: unknown[]
}

/**
 * Put an intent's outcome into a wallet book: replace the intent, and for a
 * confirmed fill add the trade and move cash into shares on the plan the intent
 * belongs to, in `buckets` (what the app reads) and in `bucket` when it is that plan.
 *
 * Idempotent per intent: recording the same intent again (e.g. a repair that fills
 * in the real amount) replaces the earlier trade instead of counting it twice.
 */
export function applyFillToBook<B extends FillableBook>(book: B, intent: OrderIntent, trade?: Trade | null): B {
  const intents = (book.intents ?? []) as OrderIntent[]
  const nextIntents = intents.some((i) => i.key === intent.key)
    ? intents.map((i) => (i.key === intent.key ? intent : i))
    : [intent, ...intents]

  if (!trade || intent.state !== 'confirmed') return { ...book, intents: nextIntents }

  const trades = (book.trades ?? []) as Trade[]
  const prior = trades.find((t) => t.intentKey === intent.key || t.id === trade.id)
  const nextTrades = prior
    ? trades.map((t) => (t === prior ? trade : t))
    : [trade, ...trades]

  const fill = (b: Bucket): Bucket => {
    if (!b || b.id !== intent.bucketId) return b
    const undone = prior ? applyTradeToBucket(b, prior, -1n) : b
    return applyTradeToBucket(undone, trade)
  }
  const buckets = Array.isArray(book.buckets) ? (book.buckets as Bucket[]).map(fill) : book.buckets
  const bucket = book.bucket ? fill(book.bucket as Bucket) : book.bucket

  return { ...book, intents: nextIntents, trades: nextTrades, buckets, bucket }
}

/** Sum of USDC notional spent against the bucket permission cap. */
export function spentAgainstCap(
  trades: readonly Trade[],
  bucketId: string,
): bigint {
  return trades.reduce(
    (sum, t) => (t.bucketId === bucketId ? sum + t.amountIn : sum),
    0n,
  )
}
