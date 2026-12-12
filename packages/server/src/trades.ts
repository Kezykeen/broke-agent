import {
  applyTradeToBucket,
  approveForExecution,
  executeIntent,
  type SettlementAdapter,
} from '@broke-agent/executor'
import { bindDbSettlement } from '@broke-agent/executor/onchain'
import { buckets, getPgDb } from '@broke-agent/db/pg'
import {
  getOrderIntentByKey,
  persistOrderIntentState,
  readBookRecord,
  writeBookRecord,
} from '@broke-agent/db'
import type { Bucket, OrderIntent, Trade } from '@broke-agent/contracts'
import { eq } from 'drizzle-orm'
import { requireWalletAuth } from './walletAuth.ts'
import { parseJson, stringifyJson } from './serialize.ts'
import type { ApiResult } from './types.ts'

function json(status: number, body: unknown): ApiResult {
  return { status, body: JSON.parse(stringifyJson(body)) }
}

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
    const settle: SettlementAdapter = bindDbSettlement(db, {
      userId,
      spendPermission: book.spendPermission ?? null,
    })

    const result = await executeIntent(working, {
      requireOnchain: true,
      settle,
      delayMs: 0,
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
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'trade execution failed'
    const missing =
      /SPENDER_PRIVATE_KEY|SWAP_ROUTER|spend permission|No tokenized/i.test(
        message,
      )
    return json(missing ? 503 : 400, {
      error: message,
      code: missing ? 'SETTLE_UNAVAILABLE' : 'SETTLE_FAILED',
    })
  }
}
