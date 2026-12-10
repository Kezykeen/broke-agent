import { ApiError } from './apiClient'
import { parseBook } from '../functions/serializeBook'
import type { BookDurableRecord } from './bookApi'
import type { OrderIntent, Trade } from '@broke-agent/contracts'

export type ExecuteTradeResponse = {
  ok: true
  settlement: 'onchain' | 'book' | 'rejected'
  intent: OrderIntent
  trade: Trade | null
  record: BookDurableRecord
}

export async function executeTradeOnchain(
  input: { userId: string; intentKey: string },
  authHeaders: Record<string, string>,
): Promise<ExecuteTradeResponse> {
  const res = await fetch('/api/trades/execute', {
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
  return body as ExecuteTradeResponse
}
