// One path for every real trade, whoever starts it: the app's Approve button
// (POST /api/trades/execute) and the worker's trades.execute queue (Autopilot).
//
//   find the intent (book first, else Postgres) and check it belongs to the wallet
//   claim it in Postgres, so a double click or a second worker can't buy twice
//   settle on Base (settleOnchain), recording each transaction as it lands
//   save the outcome: order_intents, the wallet book (trade + holdings on the
//   intent's own plan) and a trade_events row per step for the admin page
//
// A swap that landed is never reported as failed, even if saving it breaks.
import { and, eq, inArray } from 'drizzle-orm'
import { createPublicClient, http } from 'viem'
import {
  classifyTradeError,
  errorFromTrace,
  traceErrorLine,
  tradeErrorBody,
  type OrderIntent,
  type Trade,
  type TradeErrorBody,
  type TradeErrorCode,
} from '@broke-agent/contracts'
import {
  getOrderIntentByKey,
  persistOrderIntentState,
  readBookRecord,
  writeBookRecord,
  type BookRecord,
} from '@broke-agent/db'
import { buckets, orderIntents, tokens, tradeEvents, type SystemDb } from '@broke-agent/db/pg'
import { applyFillToBook } from './applyTrade.ts'
import { approveForExecution, executeIntent, type SettlementAdapter } from './execute.ts'
import { executionChain, executionRpcUrl } from './chainEnv.ts'
import { bindDbSettlement } from './settleDb.ts'
import { receivedRaw, toMicroShares, type SettleContext } from './settleOnchain.ts'

export type TradeEventFields = {
  level?: 'info' | 'warn' | 'error'
  intentKey?: string | null
  userId?: string | null
  companyId?: string | null
  step: string
  status: string
  code?: string | null
  txHash?: string | null
  message?: string | null
}

/**
 * Log a trade step as one JSON line (Vercel/Render logs) and store it in
 * trade_events for the admin page. Never throws: logging must not break a trade.
 */
export async function logTradeEvent(db: SystemDb, f: TradeEventFields): Promise<void> {
  const line = JSON.stringify({ at: new Date().toISOString(), scope: 'trade', ...f })
  if (f.level === 'error') console.error(line)
  else console.log(line)
  try {
    await db.insert(tradeEvents).values({
      level: f.level ?? 'info',
      intentKey: f.intentKey ?? null,
      userId: f.userId ?? null,
      companyId: f.companyId ?? null,
      step: f.step,
      status: f.status,
      code: f.code ?? null,
      txHash: f.txHash ?? null,
      message: f.message?.slice(0, 4000) ?? null,
    })
  } catch {
    /* best effort */
  }
}

/** The spend permission for the intent's plan (each plan can have its own), else the wallet's. */
export function spendPermissionFor(book: Pick<BookRecord, 'spendPermission' | 'spendByBucket'>, bucketId: string): unknown | null {
  const byBucket = book.spendByBucket as Record<string, unknown> | undefined
  return byBucket?.[bucketId] ?? book.spendPermission ?? null
}

export type RunTradeResult =
  | {
      ok: true
      intent: OrderIntent
      trade: Trade | null
      record: BookRecord | null
      settlement: 'onchain' | 'book' | 'rejected'
      /** Set when the trade did not go through: what the app shows. */
      failure: TradeErrorBody | null
      /** Set when the swap landed but saving it failed. */
      warning?: string
    }
  | { ok: false; status: number; body: { error: string; code: string } }

export type RunTradeOptions = {
  userId: string
  intentKey: string
  /** The app's Approve: turns a suggestion into an order. The worker never approves. */
  approve: boolean
  /** Who started it, for trade_events. */
  source: 'app' | 'worker'
}

export type RunTradeDeps = {
  /** Build the settlement for this trade. Default: on-chain via Postgres token rows. */
  settle?: (db: SystemDb, ctx: SettleContext) => SettlementAdapter
}

const DEAD = ['failed', 'rejected', 'expired']
const refuse = (status: number, code: string, error: string): RunTradeResult => ({ ok: false, status, body: { error, code } })

/** Find the live intent and check it belongs to this wallet. */
async function findIntent(db: SystemDb, book: BookRecord, userId: string, intentKey: string): Promise<OrderIntent | null> {
  const fromBook = ((book.intents ?? []) as OrderIntent[]).find((i) => i.key === intentKey) ?? null
  // The book may still hold a failed or dismissed copy that a newer decision with
  // the same key (plan, stock, day) replaced in the database: use the live one.
  if (fromBook && !DEAD.includes(fromBook.state)) return fromBook
  const fromDb = await getOrderIntentByKey(intentKey)
  if (!fromDb) return fromBook
  const [b] = await db.select({ userId: buckets.userId }).from(buckets).where(eq(buckets.id, fromDb.bucketId)).limit(1)
  return b && b.userId.toLowerCase() === userId ? fromDb : null
}

/**
 * Claim the intent in Postgres so two requests (double click, two tabs, the
 * worker) can never settle it twice. Intents that exist only in the book
 * (no database row) have nothing to claim.
 */
async function claim(db: SystemDb, intentKey: string): Promise<'claimed' | 'no-row' | 'taken'> {
  const got = await db
    .update(orderIntents)
    .set({ state: 'submitting', route: 'execute', updatedAt: new Date().toISOString() })
    .where(and(eq(orderIntents.key, intentKey), inArray(orderIntents.state, ['created', 'rejected'])))
    .returning({ key: orderIntents.key })
  if (got.length) return 'claimed'
  const [row] = await db.select({ key: orderIntents.key }).from(orderIntents).where(eq(orderIntents.key, intentKey)).limit(1)
  return row ? 'taken' : 'no-row'
}

/** Save an outcome to the intent row and the wallet book. Reads the book fresh: the app may have written since. */
async function save(userId: string, intent: OrderIntent, trade: Trade | null): Promise<BookRecord | null> {
  await persistOrderIntentState(intent)
  const latest = await readBookRecord(userId)
  if (!latest) return null
  return writeBookRecord(userId, applyFillToBook(latest, intent, trade))
}

export async function runTrade(db: SystemDb, opts: RunTradeOptions, deps: RunTradeDeps = {}): Promise<RunTradeResult> {
  const userId = opts.userId.toLowerCase()
  const { intentKey, source } = opts
  const log = (f: Omit<TradeEventFields, 'intentKey' | 'userId'>) => logTradeEvent(db, { intentKey, userId, ...f })

  const book = await readBookRecord(userId)
  if (!book) return refuse(404, 'BOOK_NOT_FOUND', 'book not found')
  const found = await findIntent(db, book, userId, intentKey)
  if (!found) return refuse(404, 'INTENT_NOT_FOUND', 'intent not found')

  let working = found
  if (found.route === 'suggest') {
    if (!opts.approve) return refuse(409, 'NOT_APPROVED', 'suggestion is waiting for the user\'s approval')
    if (found.state !== 'created' && found.state !== 'rejected') {
      return refuse(409, 'NOT_EXECUTABLE', `this trade is already ${found.state}`)
    }
    working = approveForExecution(found)
  }
  if (working.state !== 'created') return refuse(409, 'NOT_EXECUTABLE', `this trade is already ${working.state}`)

  // The agent can only spend USDC: refuse a sell before anything is claimed or sent.
  if (working.action === 'sell') {
    const refused: OrderIntent = {
      ...working, state: 'rejected', reason: 'sells need the user\'s wallet',
      trace: [...working.trace, 'sell refused: the spend permission only covers USDC', traceErrorLine('SELL_IN_WALLET')],
    }
    await log({ level: 'warn', step: 'execute', status: 'rejected', companyId: working.companyId, code: 'SELL_IN_WALLET' })
    const record = await save(userId, refused, null).catch(() => null)
    return { ok: true, intent: refused, trade: null, record, settlement: 'rejected', failure: tradeErrorBody('SELL_IN_WALLET') }
  }

  const claimed = await claim(db, intentKey)
  if (claimed === 'taken') return refuse(409, 'NOT_EXECUTABLE', 'this trade is already running or done')

  const steps: string[] = []
  const settle = (deps.settle ?? ((d, ctx) => bindDbSettlement(d, ctx)))(db, {
    userId,
    spendPermission: spendPermissionFor(book, working.bucketId),
    onStep: (step, txHash) => {
      steps.push(`tx:${step} ${txHash}`)
      void log({ step, txHash, status: step === 'swap_sent' ? 'sent' : 'landed', companyId: working.companyId })
    },
  })

  await log({ step: 'execute', status: 'start', companyId: working.companyId, message: `${source}: ${working.action} ${working.usdcAmount ?? working.tokenAmount} on ${working.bucketId}` })

  let intent: OrderIntent
  let trade: Trade | null = null
  let settlement: 'onchain' | 'book' | 'rejected' = 'rejected'
  try {
    const executed = await executeIntent(working, { requireOnchain: true, settle, delayMs: 0 })
    intent = steps.length ? { ...executed.intent, trace: [...executed.intent.trace, ...steps] } : executed.intent
    trade = executed.trade ?? null
    settlement = executed.settlement
  } catch (err) {
    // executeIntent catches settlement errors itself; this is anything else.
    const { code, details, raw } = classifyTradeError(err)
    const swap = steps.find((s) => s.startsWith('tx:swap '))
    if (swap) {
      // The stock landed: record it as done, with what we know.
      const txHash = swap.slice('tx:swap '.length)
      intent = { ...working, state: 'confirmed', trace: [...working.trace, 'settled on Base', ...steps, `bookkeeping error after settlement: ${raw.split('\n')[0]}`] }
      trade = {
        id: `trade_${intentKey}`, intentKey, bucketId: working.bucketId, companyId: working.companyId,
        txHash, userOpHash: `spend_${intentKey}`, amountIn: working.usdcAmount ?? 0n, amountOut: 0n, price: 0,
        fees: { gasSponsored: true, slippageBps: 30 }, at: new Date().toISOString(),
      }
      settlement = 'onchain'
    } else {
      intent = { ...working, state: 'failed', trace: [...working.trace, raw.split('\n')[0] ?? raw, ...steps, traceErrorLine(code as TradeErrorCode, details)] }
    }
  }

  const failure = intent.state === 'confirmed' ? null : errorFromTrace(intent.trace)
  const rawCause = failure ? intent.trace.filter((t) => !t.startsWith('error:') && !t.startsWith('tx:')).at(-1) : undefined
  await log({
    level: failure ? 'error' : 'info', step: 'execute', status: intent.state, companyId: intent.companyId,
    code: failure?.code, txHash: trade?.txHash, message: rawCause ?? (trade ? `${trade.amountOut} micro-shares for ${trade.amountIn} micro-USDC` : null),
  })

  // Save. Retry once: a landed trade must reach the book.
  let record: BookRecord | null = null
  let warning: string | undefined
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      record = await save(userId, intent, trade)
      warning = undefined
      break
    } catch (err) {
      warning = err instanceof Error ? err.message : String(err)
    }
  }
  if (warning) {
    await log({ level: intent.state === 'confirmed' ? 'error' : 'warn', step: 'bookkeeping', status: intent.state, companyId: intent.companyId, txHash: trade?.txHash, message: `saving the outcome failed: ${warning}` })
  }

  return { ok: true, intent, trade, record, settlement, failure, ...(warning ? { warning } : {}) }
}

export type ReceiptReader = (hash: `0x${string}`) => Promise<{
  status: 'success' | 'reverted'
  logs: readonly { address: string; topics: readonly (string | undefined)[]; data: string }[]
}>

/** Read a transaction receipt from Base over RPC_URL. */
export function chainReceiptReader(): ReceiptReader {
  const pub = createPublicClient({ chain: executionChain(), transport: http(executionRpcUrl()) })
  return async (hash) => {
    const r = await pub.getTransactionReceipt({ hash })
    return { status: r.status, logs: r.logs }
  }
}

/**
 * Admin repair: record a buy whose swap landed on Base but was never saved
 * (e.g. the server crashed after the swap). Reads the transaction, checks it
 * delivered the intent's stock to the intent's wallet, then saves it exactly as
 * a normal fill: intent confirmed, trade in the book, shares on the plan.
 */
export async function recordLandedTrade(
  db: SystemDb,
  opts: { intentKey: string; txHash: string; by: string },
  readReceipt: ReceiptReader,
): Promise<{ intentKey: string; userId: string; companyId: string; txHash: string; amountIn: string; amountOut: string; price: number }> {
  const txHash = opts.txHash.trim().toLowerCase() as `0x${string}`
  if (!/^0x[0-9a-f]{64}$/.test(txHash)) throw new Error('txHash must be a 0x transaction hash (66 characters)')
  const intent = await getOrderIntentByKey(opts.intentKey.trim())
  if (!intent) throw new Error(`no order intent ${opts.intentKey}`)
  if (intent.action !== 'buy') throw new Error('only buys can be recorded from a transaction')
  const [b] = await db.select({ userId: buckets.userId }).from(buckets).where(eq(buckets.id, intent.bucketId)).limit(1)
  if (!b) throw new Error(`plan ${intent.bucketId} not found`)
  const userId = b.userId.toLowerCase()
  const [token] = await db.select().from(tokens).where(eq(tokens.companyId, intent.companyId)).limit(1)
  if (!token) throw new Error(`no token row for ${intent.companyId}`)

  const book = await readBookRecord(userId)
  if (!book) throw new Error(`no wallet book for ${userId}`)
  const other = ((book.trades ?? []) as Trade[]).find((t) => t.txHash.toLowerCase() === txHash && t.intentKey !== intent.key)
  if (other) throw new Error(`that transaction is already recorded for another trade (${other.intentKey})`)

  const receipt = await readReceipt(txHash)
  if (receipt.status !== 'success') throw new Error(`transaction ${txHash} reverted: nothing to record`)
  const raw = receivedRaw(receipt.logs, token.address, userId)
  if (raw <= 0n) throw new Error(`transaction ${txHash} sent no ${intent.companyId.toUpperCase()} to ${userId}`)
  const amountOut = toMicroShares(raw, token.decimals)
  const amountIn = intent.usdcAmount ?? 0n

  const steps = [`tx:swap ${txHash}`, `recorded from the transaction by admin ${opts.by.toLowerCase()}`]
  const confirmed: OrderIntent = { ...intent, route: 'execute', state: 'confirmed', trace: [...intent.trace.filter((t) => !t.startsWith('error:')), 'settled on Base', ...steps] }
  const trade: Trade = {
    id: `trade_${intent.key}`, intentKey: intent.key, bucketId: intent.bucketId, companyId: intent.companyId,
    txHash, userOpHash: `spend_${intent.key}`, amountIn, amountOut,
    price: amountOut > 0n && amountIn > 0n ? Number(amountIn) / Number(amountOut) : 0,
    fees: { gasSponsored: true, slippageBps: 30 }, at: new Date().toISOString(),
  }
  await save(userId, confirmed, trade)
  await logTradeEvent(db, { intentKey: intent.key, userId, companyId: intent.companyId, step: 'record', status: 'confirmed', txHash, message: `recorded by ${opts.by}: ${amountOut} micro-shares for ${amountIn} micro-USDC` })
  return { intentKey: intent.key, userId, companyId: intent.companyId, txHash, amountIn: amountIn.toString(), amountOut: amountOut.toString(), price: trade.price }
}
