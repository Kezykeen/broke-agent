import type { Bucket, OrderIntent, Trade, TradeErrorBody } from '@broke-agent/contracts'
import { intentFailure, intentSwapTx } from './intentCopy'

export type HistoryStatus = 'success' | 'failed' | 'pending'

export type HistoryRow = {
  key: string
  intentKey: string | null
  companyId: string
  action: 'buy' | 'sell'
  status: HistoryStatus
  /** Micro-USDC spent (buy) or asked for (sell intent). */
  usdc: bigint | null
  /** Shares received or sold, 6-decimal fixed point (from the completed trade). */
  shares: bigint | null
  price: number | null
  txHash: string | null
  planId: string
  planName: string
  failure: TradeErrorBody | null
}

/** States that mean a trade was actually attempted (not a suggestion still waiting or dismissed). */
const PENDING = new Set(['submitting', 'submitted'])

/**
 * Every buy and sell the user went ahead with: completed, failed, or still
 * being sent. Suggestions never approved, and dismissed ones, are left out:
 * they weren't trades. Newest first, in the book's order.
 */
export function tradeHistory(
  intents: readonly OrderIntent[],
  trades: readonly Trade[],
  buckets: readonly Bucket[],
): HistoryRow[] {
  const planName = (id: string) => buckets.find((b) => b.id === id)?.name || 'Plan'
  const tradeByIntent = new Map(trades.filter((t) => t.intentKey).map((t) => [t.intentKey!, t]))
  const rows: HistoryRow[] = []
  const seen = new Set<string>()

  for (const i of intents) {
    if (i.action === 'hold') continue
    const attempted =
      i.state === 'confirmed' ||
      i.state === 'failed' ||
      PENDING.has(i.state) ||
      (i.state === 'created' && i.route === 'execute')
    if (!attempted) continue
    const t = tradeByIntent.get(i.key)
    if (t) seen.add(t.id)
    const chainTx = t && /^0x[0-9a-f]{64}$/i.test(t.txHash) ? t.txHash : intentSwapTx(i)
    rows.push({
      key: i.key,
      intentKey: i.key,
      companyId: i.companyId,
      action: i.action,
      status: i.state === 'confirmed' ? 'success' : i.state === 'failed' ? 'failed' : 'pending',
      usdc: t?.amountIn ?? i.usdcAmount ?? null,
      shares: t?.amountOut ?? i.tokenAmount ?? null,
      price: t?.price ?? null,
      txHash: chainTx,
      planId: i.bucketId,
      planName: planName(i.bucketId),
      failure: intentFailure(i),
    })
  }

  // Completed trades whose intent is no longer in the book (older records).
  for (const t of trades) {
    if (seen.has(t.id)) continue
    rows.push({
      key: t.id,
      intentKey: t.intentKey ?? null,
      companyId: t.companyId,
      action: t.userAction === 'sell' ? 'sell' : 'buy',
      status: 'success',
      usdc: t.amountIn,
      shares: t.amountOut,
      price: t.price,
      txHash: /^0x[0-9a-f]{64}$/i.test(t.txHash) ? t.txHash : null,
      planId: t.bucketId,
      planName: planName(t.bucketId),
      failure: null,
    })
  }
  return rows
}
