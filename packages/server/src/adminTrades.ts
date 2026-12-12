// Admin → Trades: every trade that was approved or queued for execution, across
// all wallets, newest first, with what actually happened on Base.
//
// order_intents says what was ordered and where it got to (state, plan, wallet,
// and whether a fake news scenario made the decision); the wallet book holds the
// fill (shares received, price, swap transaction).
import { sql } from 'drizzle-orm'
import { errorFromTrace, type Trade } from '@broke-agent/contracts'
import { readBookRecord, type BookRecord } from '@broke-agent/db'
import type { SystemDb } from '@broke-agent/db/pg'

export interface AdminTradeRow {
  intentKey: string
  at: string
  userId: string
  planName: string
  bucketId: string
  companyId: string
  action: 'buy' | 'sell'
  /** created (queued for the worker), submitting/submitted (in flight), confirmed, failed, rejected (refused). */
  state: string
  /** The decision came from an admin fake news scenario. */
  scenario: boolean
  usdcAmount: string | null
  tokenAmount: string | null
  /** From the fill: micro-shares received and USDC per share. */
  amountOut: string | null
  price: number | null
  txHash: string | null
  /** Every transaction the trade sent: [step, hash]. */
  steps: [string, string][]
  failure: { code: string; message: string } | null
}

type Row = {
  key: string; bucket_id: string; company_id: string; action: 'buy' | 'sell'; state: string;
  usdc_amount: string | null; token_amount: string | null; trace: string[]; updated_at: string;
  user_id: string | null; plan_name: string | null; run_id: string | null
}

export async function listAdminTrades(
  db: SystemDb,
  opts: { limit?: number; readBook?: (userId: string) => Promise<BookRecord | null> } = {},
): Promise<AdminTradeRow[]> {
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 500)
  const readBook = opts.readBook ?? readBookRecord
  // Approved or Autopilot trades only (queued ones included): untouched suggestions are not trades yet.
  const res = await db.execute(sql`
    select oi.key, oi.bucket_id, oi.company_id, oi.action, oi.state, oi.usdc_amount::text, oi.token_amount::text,
           oi.trace, oi.updated_at, b.user_id, b.name as plan_name, ss.run_id
    from order_intents oi
    left join buckets b on b.id = oi.bucket_id
    left join stock_scores ss on ss.id = oi.stock_score_id
    where oi.route = 'execute'
    order by oi.updated_at desc
    limit ${limit}`)
  const rows = ((res as unknown as { rows?: Row[] }).rows ?? (res as unknown as Row[]))

  // One book read per wallet: the fills live there.
  const fills = new Map<string, Trade>()
  for (const userId of new Set(rows.map((r) => r.user_id).filter((u): u is string => !!u && /^0x[0-9a-f]{40}$/i.test(u)))) {
    try {
      const book = await readBook(userId)
      for (const t of (book?.trades ?? []) as Trade[]) if (t.intentKey) fills.set(t.intentKey, t)
    } catch { /* show the intent without its fill */ }
  }

  return rows.map((r) => {
    const trace = Array.isArray(r.trace) ? r.trace : []
    const fill = fills.get(r.key)
    const steps = trace
      .map((l) => /^tx:(\w+)\s+(0x[0-9a-fA-F]{64})/.exec(l))
      .filter((m): m is RegExpExecArray => !!m)
      .map((m) => [m[1]!, m[2]!] as [string, string])
    const failure = r.state === 'confirmed' ? null : errorFromTrace(trace)
    return {
      intentKey: r.key,
      at: new Date(r.updated_at).toISOString(),
      userId: r.user_id ?? '',
      planName: r.plan_name ?? r.bucket_id,
      bucketId: r.bucket_id,
      companyId: r.company_id,
      action: r.action,
      state: r.state,
      scenario: (r.run_id ?? '').startsWith('scenario:'),
      usdcAmount: r.usdc_amount,
      tokenAmount: r.token_amount,
      amountOut: fill ? fill.amountOut.toString() : null,
      price: fill ? fill.price : null,
      txHash: fill?.txHash ?? [...steps].reverse().find(([s]) => s === 'swap')?.[1] ?? null,
      steps,
      failure: failure ? { code: failure.code, message: failure.message } : null,
    }
  })
}
