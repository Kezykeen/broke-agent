import { readBookRecord, writeBookRecord, type BookRecord } from './bookStore.ts'
import { parseJson, stringifyJson } from './serialize.ts'
import type { ApiResult } from './types.ts'

/** Encode bigints as {__bigint} so JSON.stringify never throws. */
function json(status: number, body: unknown): ApiResult {
  return { status, body: JSON.parse(stringifyJson(body)) }
}

/**
 * /api/book/state — durable per-wallet book (not market data).
 * GET ?userId=0x… | anon
 * PUT body: BookRecord fields (userId required); bigint via {__bigint}
 */
export async function handleBookStateApi(
  method: string,
  pathname: string,
  searchParams: URLSearchParams,
  bodyText?: string,
): Promise<ApiResult | null> {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path !== '/api/book/state') return null

  if (method === 'GET') {
    const userId = searchParams.get('userId') ?? 'anon'
    try {
      const record = await readBookRecord(userId)
      if (!record) {
        return json(404, {
          error: 'book not found',
          code: 'BOOK_NOT_FOUND',
          userId: userId.toLowerCase(),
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
    let body: Partial<BookRecord> & { userId?: string }
    try {
      body = parseJson<Partial<BookRecord> & { userId?: string }>(
        bodyText || '{}',
      )
    } catch {
      return json(400, { error: 'invalid JSON body' })
    }
    const userId = body.userId ?? searchParams.get('userId') ?? undefined
    if (!userId) return json(400, { error: 'userId required' })
    if (body.bucket == null || body.budget == null) {
      return json(400, { error: 'bucket and budget are required' })
    }
    try {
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
