import {
  latestOrderIntentsForBucket,
  latestStockScoresForBucket,
} from '@broke-agent/db'
import { readBookRecord, writeBookRecord, type BookRecord } from './bookStore.ts'
import {
  REGION_BLOCKED_CODE,
  REGION_BLOCKED_MESSAGE,
  planCreationIn,
  regionCheck,
} from './region.ts'
import { parseJson, stringifyJson } from './serialize.ts'
import { requireWalletAuth } from './walletSession.ts'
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

  // Whether this visitor's location may create plans (the app greys out the buttons).
  if (path === '/api/book/region' && method === 'GET') {
    const region = regionCheck(hdrs)
    return json(200, { ...region, message: region.blocked ? REGION_BLOCKED_MESSAGE : null })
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
      // Prefer live scores + intents from Postgres when the worker has run.
      try {
        const bucketId = (record.bucket as { id?: string } | null)?.id
        if (bucketId) {
          const [liveScores, liveIntents] = await Promise.all([
            latestStockScoresForBucket(bucketId),
            latestOrderIntentsForBucket(bucketId),
          ])
          if (liveScores.length || liveIntents.length) {
            return json(200, {
              ok: true,
              record: {
                ...record,
                ...(liveScores.length ? { scores: liveScores } : {}),
                ...(liveIntents.length ? { intents: liveIntents } : {}),
              },
            })
          }
        }
      } catch {
        /* DB overlays optional on cold start */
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

      // Location-based restriction: no new plans or spend limits from blocked countries.
      const region = regionCheck(hdrs)
      if (region.blocked) {
        const why = planCreationIn(existing, body)
        if (why) {
          return json(451, {
            error: REGION_BLOCKED_MESSAGE,
            code: REGION_BLOCKED_CODE,
            country: region.country,
          })
        }
      }

      const record = await writeBookRecord(userId, {
        userId,
        // Every plan, not just the open one: without these the save kept only
        // the active plan, and the others vanished on the next reload.
        buckets: Array.isArray(body.buckets) ? body.buckets : undefined,
        activeBucketId: typeof body.activeBucketId === 'string' ? body.activeBucketId : undefined,
        spendByBucket: body.spendByBucket ?? {},
        capSpendOffsetByBucket: body.capSpendOffsetByBucket ?? {},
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
        // Keep the tour's seen state when an older client saves without it.
        onboarding: body.onboarding ?? existing?.onboarding,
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
