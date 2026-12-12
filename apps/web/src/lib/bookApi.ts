import { ApiError } from './apiClient'
import { parseBook, stringifyBook } from '../functions/serializeBook'
import type { BookState } from '../providers/bookTypes'

/** Durable book fields persisted on the server (not live market). */
export type BookDurableRecord = {
  userId: string
  buckets?: BookState['buckets']
  activeBucketId?: BookState['activeBucketId']
  /** Active plan projection — kept for legacy readers / worker overlay. */
  bucket: BookState['bucket']
  intents: BookState['intents']
  trades: BookState['trades']
  receipts: BookState['receipts']
  scores: BookState['scores']
  budget: BookState['budget']
  capSpendOffsetByBucket?: BookState['capSpendOffsetByBucket']
  capSpendOffset?: BookState['capSpendOffset']
  spendByBucket?: BookState['spendByBucket']
  spendPermission?: BookState['spendPermission']
  watchedSymbols: BookState['watchedSymbols']
  onboarding?: BookState['onboarding']
  updatedAt?: string
}

export function durableFromBook(state: BookState): BookDurableRecord {
  return {
    userId: state.userId,
    buckets: state.buckets,
    activeBucketId: state.activeBucketId,
    bucket: state.bucket,
    intents: state.intents,
    trades: state.trades,
    receipts: state.receipts,
    scores: state.scores,
    budget: state.budget,
    capSpendOffsetByBucket: state.capSpendOffsetByBucket,
    capSpendOffset: state.capSpendOffset,
    spendByBucket: state.spendByBucket,
    spendPermission: state.spendPermission,
    watchedSymbols: state.watchedSymbols,
    onboarding: state.onboarding,
    updatedAt: undefined,
  }
}

type BookStateResponse = {
  ok: true
  record: BookDurableRecord
}

type AuthHeaders = Record<string, string>

export async function openWalletSession(authHeaders: AuthHeaders): Promise<void> {
  const res = await fetch('/api/wallet/session', {
    method: 'POST',
    credentials: 'include',
    headers: { Accept: 'application/json', ...authHeaders },
  })
  if (!res.ok) {
    const raw = await res.text()
    throw new ApiError(res.status, raw ? JSON.parse(raw) : {})
  }
}

export function isWalletAuthFailure(err: unknown): boolean {
  if (err && typeof err === 'object' && 'status' in err) {
    const status = Number((err as { status?: number }).status)
    if (status === 401 || status === 403) return true
  }
  const message = err instanceof Error ? err.message : String(err ?? '')
  return /auth|signature|401|403/i.test(message)
}

export async function closeWalletSession(): Promise<void> {
  await fetch('/api/wallet/session', {
    method: 'DELETE',
    credentials: 'include',
  }).catch(() => {
    /* disconnect should still continue */
  })
}

export async function fetchBookState(
  userId: string,
  authHeaders: AuthHeaders = {},
): Promise<BookDurableRecord | null> {
  try {
    const res = await fetch(
      `/api/book/state?userId=${encodeURIComponent(userId)}`,
      {
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          ...authHeaders,
        },
      },
    )
    const raw = await res.text()
    if (res.status === 404) {
      const body = raw ? JSON.parse(raw) : {}
      if (
        typeof body === 'object' &&
        body &&
        (body as { code?: string }).code === 'BOOK_NOT_FOUND'
      ) {
        return null
      }
    }
    if (!res.ok) {
      throw new ApiError(res.status, raw ? JSON.parse(raw) : {})
    }
    const parsed = parseBook<BookStateResponse>(raw)
    return parsed.record
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw err
  }
}

/** Whether this visitor's location may create plans (from the request's IP country). */
export type PlanRegion = { country: string | null; blocked: boolean; message: string | null }

export const REGION_BLOCKED_MESSAGE =
  "Plans aren't available in your location. People in the United States can't create a plan or set a spend limit."

export async function fetchPlanRegion(): Promise<PlanRegion> {
  const res = await fetch('/api/book/region', { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => ({})))
  return (await res.json()) as PlanRegion
}

export async function putBookState(
  record: BookDurableRecord,
  authHeaders: AuthHeaders,
  baseUpdatedAt?: string | null,
): Promise<BookDurableRecord> {
  const res = await fetch('/api/book/state', {
    method: 'PUT',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: stringifyBook({
      ...record,
      baseUpdatedAt: baseUpdatedAt ?? null,
    }),
  })
  const raw = await res.text()
  if (!res.ok) {
    throw new ApiError(res.status, raw ? JSON.parse(raw) : {})
  }
  const parsed = parseBook<BookStateResponse>(raw)
  return parsed.record
}
