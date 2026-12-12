import { logTradeEvent, runTrade } from '@broke-agent/executor/onchain'
import { randomUUID } from 'node:crypto'
import { adminCommands, buckets, getPgDb, type SystemDb } from '@broke-agent/db/pg'
import { getOrderIntentByKey } from '@broke-agent/db'
import {
  classifyTradeError,
  errorFromTrace,
  tradeErrorBody,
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

const db = () => getPgDb() as unknown as SystemDb

/** A failed trade: our code and message for the app (`error` kept for older clients). */
function tradeFailure(body: TradeErrorBody): ApiResult {
  return json(STATUS_BY_CODE[body.code] ?? 400, { ...body, error: body.message })
}

/** Where a dead intent may be retried from. */
const RETRYABLE_STATES = new Set(['failed', 'rejected', 'expired'])

/**
 * POST /api/trades/execute
 * Body: { userId, intentKey }
 * Approves and settles the intent on Base (spend permission + Uniswap) through the
 * shared trade runner, then returns the saved book. See executor/src/runTrade.ts.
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
    const r = await runTrade(db(), { userId, intentKey, approve: true, source: 'app' })
    if (!r.ok) return json(r.status, r.body)
    if (!r.record) {
      // The outcome is in order_intents, but the book could not be saved.
      if (r.intent.state === 'confirmed') {
        return tradeFailure({ ...tradeErrorBody('DB_UNREACHABLE'), message: 'The stock was bought, but saving it failed. Refresh to see it.' })
      }
      return tradeFailure(r.failure ?? tradeErrorBody('DB_UNREACHABLE'))
    }
    return json(200, {
      ok: true,
      settlement: r.settlement,
      intent: r.intent,
      trade: r.trade,
      record: r.record,
      // Set when the trade failed: the code, message and next step to show.
      failure: r.failure,
    })
  } catch (err) {
    // Before anything was sent (reading the book, claiming the intent).
    const { code, details, raw } = classifyTradeError(err)
    await logTradeEvent(db(), { level: 'error', intentKey, userId, step: 'execute', status: 'error', code, message: raw })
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
    const [b] = await db().select().from(buckets).where(eq(buckets.id, intent.bucketId)).limit(1)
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
    await db().insert(adminCommands).values({
      id: randomUUID(),
      command: 'retry-decision',
      args: { bucketId: intent.bucketId, companyId: intent.companyId, intentKey },
      status: 'queued',
      requestedBy: userId,
      requestedAt: new Date().toISOString(),
    })
    await logTradeEvent(db(), { intentKey, userId, step: 'retry', status: 'queued', code: failure?.code ?? null })
    return json(202, {
      ok: true,
      queued: true,
      message: 'Deciding again with today\'s data. If the agent still wants to trade, a new suggestion appears in Approvals within a minute.',
    })
  } catch (err) {
    const { code, details, raw } = classifyTradeError(err)
    await logTradeEvent(db(), { level: 'error', intentKey, userId, step: 'retry', status: 'error', code, message: raw })
    return tradeFailure(tradeErrorBody(code, details))
  }
}
