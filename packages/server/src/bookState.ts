import { readBookRecord, writeBookRecord, type BookRecord } from './bookStore.ts'
import { verifyUsdcDeposit } from './budgetDeposit.ts'
import { parseJson, stringifyJson } from './serialize.ts'
import { treasuryAddress } from './config.ts'
import { requireWalletAuth } from './walletAuth.ts'
import type { ApiResult } from './types.ts'

/** Encode bigints as {__bigint} so JSON.stringify never throws. */
function json(status: number, body: unknown): ApiResult {
  return { status, body: JSON.parse(stringifyJson(body)) }
}

function headersOf(
  headers?: Record<string, string | string[] | undefined>,
): Record<string, string | string[] | undefined> {
  return headers ?? {}
}

/**
 * /api/book/state — durable per-wallet book (not market data).
 * /api/book/budget/deposit — credit budget after verified on-chain USDC transfer.
 *
 * Auth: wallet personal_sign headers (x-broke-*).
 * Writes: optimistic concurrency via body.updatedAt / If-Match-style check.
 */
export async function handleBookStateApi(
  method: string,
  pathname: string,
  searchParams: URLSearchParams,
  bodyText?: string,
  headers?: Record<string, string | string[] | undefined>,
): Promise<ApiResult | null> {
  const path = pathname.replace(/\/+$/, '') || '/'
  const hdrs = headersOf(headers)

  if (path === '/api/book/budget/deposit') {
    if (method !== 'POST') return json(405, { error: 'method not allowed' })
    let body: { userId?: string; txHash?: string; amountUsdc?: number }
    try {
      body = parseJson(bodyText || '{}')
    } catch {
      return json(400, { error: 'invalid JSON body' })
    }
    const userId = (body.userId ?? searchParams.get('userId') ?? '').toLowerCase()
    if (!userId) return json(400, { error: 'userId required' })
    const auth = await requireWalletAuth(hdrs, userId)
    if ('error' in auth) return json(auth.status, { error: auth.error, code: 'AUTH' })

    if (!treasuryAddress()) {
      return json(503, {
        error: 'Treasury not configured',
        code: 'TREASURY_UNAVAILABLE',
        hint: 'Set TREASURY_ADDRESS (or SPENDER_ADDRESS) to receive USDC deposits',
      })
    }
    if (!body.txHash) return json(400, { error: 'txHash required' })
    const minAmount = BigInt(Math.round((body.amountUsdc ?? 0) * 1_000_000))
    if (minAmount <= 0n) {
      return json(400, { error: 'amountUsdc must be > 0' })
    }

    try {
      const { amountMicro } = await verifyUsdcDeposit({
        txHash: body.txHash,
        payer: auth.address,
        minAmountMicro: minAmount,
      })
      const existing = await readBookRecord(auth.address)
      if (!existing) {
        return json(404, {
          error: 'book not found — open the app once to create a book first',
          code: 'BOOK_NOT_FOUND',
        })
      }
      const budget = existing.budget as {
        total: bigint
        spent: bigint
        remaining: bigint
      }
      const nextBudget = {
        ...budget,
        total: BigInt(budget.total) + amountMicro,
        remaining: BigInt(budget.remaining) + amountMicro,
      }
      const record = await writeBookRecord(auth.address, {
        ...existing,
        budget: nextBudget,
      })
      return json(200, {
        ok: true,
        creditedMicro: amountMicro.toString(),
        record,
      })
    } catch (err) {
      return json(400, {
        error: err instanceof Error ? err.message : 'deposit verification failed',
        code: 'DEPOSIT_INVALID',
      })
    }
  }

  if (path !== '/api/book/state') return null

  if (method === 'GET') {
    const userId = (searchParams.get('userId') ?? '').toLowerCase()
    if (!userId || userId === 'anon') {
      return json(401, {
        error: 'Connect a wallet — anonymous book reads are disabled',
        code: 'AUTH',
      })
    }
    const auth = await requireWalletAuth(hdrs, userId)
    if ('error' in auth) return json(auth.status, { error: auth.error, code: 'AUTH' })

    try {
      const record = await readBookRecord(userId)
      if (!record) {
        return json(404, {
          error: 'book not found',
          code: 'BOOK_NOT_FOUND',
          userId,
        })
      }
      return json(200, { ok: true, record })
    } catch (err) {
      return json(400, {
        error: err instanceof Error ? err.message : 'invalid userId',
      })
    }
  }

  if (method === 'PUT' || method === 'POST') {
    let body: Partial<BookRecord> & {
      userId?: string
      /** Client must echo last known updatedAt to avoid clobbering newer saves */
      baseUpdatedAt?: string | null
    }
    try {
      body = parseJson(bodyText || '{}')
    } catch {
      return json(400, { error: 'invalid JSON body' })
    }
    const userId = (body.userId ?? searchParams.get('userId') ?? '').toLowerCase()
    if (!userId) return json(400, { error: 'userId required' })
    const auth = await requireWalletAuth(hdrs, userId)
    if ('error' in auth) return json(auth.status, { error: auth.error, code: 'AUTH' })

    if (body.bucket == null || body.budget == null) {
      return json(400, { error: 'bucket and budget are required' })
    }

    try {
      const existing = await readBookRecord(userId)
      if (existing) {
        const base = body.baseUpdatedAt ?? body.updatedAt ?? null
        if (!base || base !== existing.updatedAt) {
          return json(409, {
            error:
              'Book was updated elsewhere — reload and retry (stale updatedAt)',
            code: 'BOOK_CONFLICT',
            currentUpdatedAt: existing.updatedAt,
          })
        }
      }

      const record = await writeBookRecord(userId, {
        userId,
        bucket: body.bucket,
        intents: body.intents ?? [],
        trades: body.trades ?? [],
        receipts: body.receipts ?? [],
        scores: body.scores ?? [],
        budget: body.budget,
        capSpendOffset: body.capSpendOffset ?? 0n,
        spendPermission: body.spendPermission ?? null,
        watchedSymbols: Array.isArray(body.watchedSymbols)
          ? body.watchedSymbols
          : [],
      })
      return json(200, { ok: true, record })
    } catch (err) {
      return json(400, {
        error: err instanceof Error ? err.message : 'failed to save book',
      })
    }
  }

  return json(405, { error: 'method not allowed' })
}
