import { ApiError } from './apiClient'
import { parseBook, stringifyBook } from '../functions/serializeBook'
import type { BookState } from '../providers/bookTypes'

/** Durable book fields persisted on the server (not live market). */
export type BookDurableRecord = {
  userId: string
  bucket: BookState['bucket']
  intents: BookState['intents']
  trades: BookState['trades']
  receipts: BookState['receipts']
  scores: BookState['scores']
  budget: BookState['budget']
  capSpendOffset: BookState['capSpendOffset']
  spendPermission: BookState['spendPermission']
  watchedSymbols: BookState['watchedSymbols']
  updatedAt?: string
}

export function durableFromBook(state: BookState): BookDurableRecord {
  return {
    userId: state.userId,
    bucket: state.bucket,
    intents: state.intents,
    trades: state.trades,
    receipts: state.receipts,
    scores: state.scores,
    budget: state.budget,
    capSpendOffset: state.capSpendOffset,
    spendPermission: state.spendPermission,
    watchedSymbols: state.watchedSymbols,
    updatedAt: undefined,
  }
}

type BookStateResponse = {
  ok: true
  record: BookDurableRecord
}

type AuthHeaders = Record<string, string>

export async function fetchBookState(
  userId: string,
  authHeaders: AuthHeaders,
): Promise<BookDurableRecord | null> {
  try {
    const res = await fetch(
      `/api/book/state?userId=${encodeURIComponent(userId)}`,
      {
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

export async function putBookState(
  record: BookDurableRecord,
  authHeaders: AuthHeaders,
  baseUpdatedAt?: string | null,
): Promise<BookDurableRecord> {
  const res = await fetch('/api/book/state', {
    method: 'PUT',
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

export async function depositBookBudget(
  input: { userId: string; txHash: string; amountUsdc: number },
  authHeaders: AuthHeaders,
): Promise<{ creditedMicro: string; record: BookDurableRecord }> {
  const res = await fetch('/api/book/budget/deposit', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify(input),
  })
  const raw = await res.text()
  const body = raw ? parseBook<Record<string, unknown>>(raw) : {}
  if (!res.ok) throw new ApiError(res.status, body)
  return body as { creditedMicro: string; record: BookDurableRecord }
}
