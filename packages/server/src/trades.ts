import {
  applyTradeToBucket,
  approveForExecution,
  executeIntent,
  type SettlementAdapter,
} from '@broke-agent/executor'
import { bindDbSettlement } from '@broke-agent/executor/onchain'
import { randomUUID } from 'node:crypto'
import { adminCommands, buckets, getPgDb } from '@broke-agent/db/pg'
import {
  getOrderIntentByKey,
  persistOrderIntentState,
  readBookRecord,
  writeBookRecord,
} from '@broke-agent/db'
import {
  classifyTradeError,
  errorFromTrace,
  tradeErrorBody,
  type Bucket,
  type OrderIntent,
  type Trade,
  type TradeErrorBody,
  type TradeErrorCode,
} from '@broke-agent/contracts'
import { eq } from 'drizzle-orm'
import { requireWalletAuth } from './walletSession.ts'
import { parseJson, stringifyJson } from './serialize.ts'
import type { ApiResult } from './types.ts'

function json(status: number, body: unknown): ApiResult {
  return { status, body: JSON.parse(stringifyJson(body)) }
}

const STATUS_BY_CODE: Partial<Record<TradeErrorCode, number>> = {
  GAS_LOW: 503,
  DB_UNREACHABLE: 503,
  SETTLE_UNAVAILABLE: 503,
  BOOK_CONFLICT: 409,
}

/** One JSON line per trade event, so one search finds a trade end to end in the logs. */
function logTrade(fields: Record<string, unknown>) {
  const line = JSON.stringify({ at: new Date().toISOString(), scope: 'trade', ...fields })
  if (fields.level === 'error') console.error(line)
  else console.log(line)
}

/** A failed trade: our code and message for the app (`error` kept for older clients). */
function tradeFailure(body: TradeErrorBody): ApiResult {
  return json(STATUS_BY_CODE[body.code] ?? 400, { ...body, error: body.message })
}

/** Where a dead intent may be retried from. */
const RETRYABLE_STATES = new Set(['failed', 'rejected', 'expired'])

/**
 * POST /api/trades/execute
 * Body: { userId, intentKey }
 * Loads the wallet book, settles on-chain via spend permission + Uniswap, persists.
 */
export async function handleTradesApi(
  method: string,
  pathname: string,
  _searchParams: URLSearchParams,
  bodyText?: string,
  headers?: Record<string, string | string[] | undefined>,
): Promise<ApiResult | null> {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (!path.startsWith('/api/trades')) return null

  if (path === '/api/trades/retry') {
    if (method !== 'POST') return json(405, { error: 'method not allowed' })
    return handleRetry(bodyText, headers)
  }
  if (path !== '/api/trades/execute') {
    return json(404, { error: `unknown trades route ${path}` })
  }
  if (method !== 'POST') return json(405, { error: 'method not allowed' })

  let body: { userId?: string; intentKey?: string }
  try {
    body = parseJson(bodyText || '{}')
  } catch {
    return json(400, { error: 'invalid JSON body' })
  }

  const userId = (body.userId ?? '').toLowerCase()
  const intentKey = body.intentKey ?? ''
  if (!userId || !intentKey) {
    return json(400, { error: 'userId and intentKey required' })
  }

  const auth = await requireWalletAuth(headers ?? {}, userId)
  if ('error' in auth) {
    return json(auth.status, { error: auth.error, code: 'AUTH' })
  }

  try {
    const book = await readBookRecord(userId)
    if (!book) {
      return json(404, { error: 'book not found', code: 'BOOK_NOT_FOUND' })
    }

    const intents = (book.intents ?? []) as OrderIntent[]
    let found = intents.find((i) => i.key === intentKey) ?? null
    // The book may still hold a failed or dismissed copy that a newer decision with
    // the same key (plan, stock, day) replaced in the database: use the live one.
    if (found && ['failed', 'rejected', 'expired'].includes(found.state)) found = null
    if (!found) {
      const fromDb = await getOrderIntentByKey(intentKey)
      if (fromDb) {
        const [b] = await getPgDb()
          .select()
          .from(buckets)
          .where(eq(buckets.id, fromDb.bucketId))
          .limit(1)
        if (!b || b.userId.toLowerCase() !== userId) {
          return json(404, { error: 'intent not found', code: 'INTENT_NOT_FOUND' })
        }
        found = fromDb
      }
    }
    if (!found) {
      return json(404, { error: 'intent not found', code: 'INTENT_NOT_FOUND' })
    }

    let working = found
    if (found.route === 'suggest') {
      working = approveForExecution(found)
    }
    if (working.route !== 'execute') {
      return json(400, { error: 'intent is not executable' })
    }

    const db = getPgDb()
    const steps: string[] = []
    const settle: SettlementAdapter = bindDbSettlement(db, {
      userId,
      spendPermission: book.spendPermission ?? null,
      onStep: (step, txHash) => {
        steps.push(`tx:${step} ${txHash}`)
        logTrade({ intentKey, userId, step, txHash, status: 'landed' })
      },
    })

    logTrade({ intentKey, userId, step: 'execute', status: 'start', companyId: working.companyId, usdcAmount: working.usdcAmount?.toString() })
    const executed = await executeIntent(working, {
      requireOnchain: true,
      settle,
      delayMs: 0,
    })
    // Each landed transaction's hash goes on the intent, so its trail survives.
    const result = steps.length
      ? { ...executed, intent: { ...executed.intent, trace: [...executed.intent.trace, ...steps] } }
      : executed
    const failure = result.intent.state === 'failed' ? errorFromTrace(result.intent.trace) : null
    logTrade({
      level: failure ? 'error' : 'info', intentKey, userId, step: 'execute',
      status: result.intent.state, code: failure?.code,
      raw: failure ? result.intent.trace.filter((t) => !t.startsWith('error:') && !t.startsWith('tx:')).at(-1) : undefined,
    })

    await persistOrderIntentState(result.intent).catch(() => {
      /* book write is still authoritative for UI */
    })

    const trades = result.trade
      ? [result.trade as Trade, ...((book.trades ?? []) as Trade[])]
      : ((book.trades ?? []) as Trade[])

    let bucket = book.bucket as Bucket
    if (result.trade && result.intent.state === 'confirmed') {
      bucket = applyTradeToBucket(bucket, result.trade)
    }

    const nextIntents = intents.map((i) =>
      i.key === intentKey ? result.intent : i,
    )
    if (!nextIntents.some((i) => i.key === intentKey)) {
      nextIntents.unshift(result.intent)
    }

    const record = await writeBookRecord(userId, {
      ...book,
      bucket,
      intents: nextIntents,
      trades,
    })

    return json(200, {
      ok: true,
      settlement: result.settlement,
      intent: result.intent,
      trade: result.trade ?? null,
      record,
      // Set when the trade failed: the code, message and next step to show.
      failure,
    })
  } catch (err) {
    const { code, details, raw } = classifyTradeError(err)
    logTrade({ level: 'error', intentKey, userId, step: 'execute', status: 'error', code, raw })
    return tradeFailure(tradeErrorBody(code, details))
  }
}

/**
 * POST /api/trades/retry  { userId, intentKey }
 * Asks the worker to decide again for that plan and stock with today's data.
 * A dead intent (failed, dismissed, expired) is replaced; a live or confirmed
 * one never is. Returns 202: the new suggestion appears in Approvals.
 */
async function handleRetry(
  bodyText: string | undefined,
  headers: Record<string, string | string[] | undefined> | undefined,
): Promise<ApiResult> {
  let body: { userId?: string; intentKey?: string }
  try {
    body = parseJson(bodyText || '{}')
  } catch {
    return json(400, { error: 'invalid JSON body' })
  }
  const userId = (body.userId ?? '').toLowerCase()
  const intentKey = body.intentKey ?? ''
  if (!userId || !intentKey) return json(400, { error: 'userId and intentKey required' })

  const auth = await requireWalletAuth(headers ?? {}, userId)
  if ('error' in auth) return json(auth.status, { error: auth.error, code: 'AUTH' })

  try {
    const intent = await getOrderIntentByKey(intentKey)
    if (!intent) return json(404, { error: 'intent not found', code: 'INTENT_NOT_FOUND' })
    const db = getPgDb()
    const [b] = await db.select().from(buckets).where(eq(buckets.id, intent.bucketId)).limit(1)
    if (!b || b.userId.toLowerCase() !== userId) {
      return json(404, { error: 'intent not found', code: 'INTENT_NOT_FOUND' })
    }
    if (!RETRYABLE_STATES.has(intent.state)) {
      return json(409, { error: 'Only a failed or dismissed trade can be retried.', code: 'NOT_RETRYABLE' })
    }
    const failure = errorFromTrace(intent.trace)
    if (failure && !failure.retryable) {
      return json(409, { ...failure, error: failure.message })
    }
    await db.insert(adminCommands).values({
      id: randomUUID(),
      command: 'retry-decision',
      args: { bucketId: intent.bucketId, companyId: intent.companyId, intentKey },
      status: 'queued',
      requestedBy: userId,
      requestedAt: new Date().toISOString(),
    })
    logTrade({ intentKey, userId, step: 'retry', status: 'queued', previousCode: failure?.code })
    return json(202, {
      ok: true,
      queued: true,
      message: 'Deciding again with today\'s data. If the agent still wants to trade, a new suggestion appears in Approvals within a minute.',
    })
  } catch (err) {
    const { code, details, raw } = classifyTradeError(err)
    logTrade({ level: 'error', intentKey, userId, step: 'retry', status: 'error', code, raw })
    return tradeFailure(tradeErrorBody(code, details))
  }
}
