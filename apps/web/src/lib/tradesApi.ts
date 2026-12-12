import { ApiError } from './apiClient'
import { parseBook } from '../functions/serializeBook'
import type { BookDurableRecord } from './bookApi'
import type { OrderIntent, Trade, TradeErrorBody } from '@broke-agent/contracts'

export type ExecuteTradeResponse = {
  ok: true
  settlement: 'onchain' | 'book' | 'rejected'
  intent: OrderIntent
  trade: Trade | null
  record: BookDurableRecord
  /** Set when the trade ran but failed: code, message and next step. */
  failure?: TradeErrorBody | null
}

/** POST /api/trades/retry: the worker decides again for that plan and stock. */
export async function retryTrade(
  input: { userId: string; intentKey: string },
  authHeaders: Record<string, string>,
): Promise<{ ok: true; queued: true; message: string }> {
  const res = await fetch('/api/trades/retry', {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify(input),
  })
  const raw = await res.text()
  const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
  if (!res.ok) throw new ApiError(res.status, body)
  return body as { ok: true; queued: true; message: string }
}

export async function executeTradeOnchain(
  input: { userId: string; intentKey: string },
  authHeaders: Record<string, string>,
): Promise<ExecuteTradeResponse> {
  const res = await fetch('/api/trades/execute', {
    method: 'POST',
    credentials: 'include',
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
  return body as ExecuteTradeResponse
}
