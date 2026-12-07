import type { Bucket } from '@broke-agent/contracts'
import { usdcToMicro } from '@broke-agent/x402'
import type { LiveQuote } from '@broke-agent/marketdata'

/** Revalue book NAV from cash + shares × live Yahoo marks. */
export function markBucketNav(bucket: Bucket, quotes: LiveQuote[]): Bucket {
  const byCompany = new Map(quotes.map((q) => [q.companyId, q.price]))
  let nav = 0n

  for (const row of bucket.allocations) {
    const price = byCompany.get(row.companyId) ?? 0
    const shares = Number(row.tokenHeld) / 1_000_000
    const lineUsdc = Number(row.cashLeft) / 1_000_000 + shares * price
    nav += usdcToMicro(lineUsdc)
  }

  if (nav <= 0n) return bucket
  return { ...bucket, usdcTotal: nav }
}
