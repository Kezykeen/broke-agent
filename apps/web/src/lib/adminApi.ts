import type { AdminOverview } from '@broke-agent/server/types'
import { ApiError } from './apiClient'

export type { AdminOverview, JobSummary } from '@broke-agent/server/types'

/** GET /api/admin/overview: wallet-signed; the server checks the admin allowlist. */
export async function fetchAdminOverview(
  authHeaders: Record<string, string>,
): Promise<AdminOverview> {
  const res = await fetch('/api/admin/overview', {
    credentials: 'include',
    headers: { Accept: 'application/json', ...authHeaders },
  })
  const raw = await res.text()
  const body = raw ? JSON.parse(raw) : {}
  if (!res.ok) throw new ApiError(res.status, body)
  return body as AdminOverview
}

// ---------------------------------------------------------------------------
// Commands (Actions tab): queued here, run by the worker.
// ---------------------------------------------------------------------------

export interface AdminArgSpec {
  name: string
  label: string
  kind: 'company' | 'date' | 'choice' | 'text'
  pattern?: string
  required: boolean
  choices?: { value: string; label: string }[]
  help: string
}

export interface AdminCommandSpec {
  id: string
  label: string
  group: 'Data' | 'News' | 'Decisions' | 'Testing' | 'Trades'
  help: string
  args: AdminArgSpec[]
  caution?: string
}

export interface AdminCommandRow {
  id: string
  command: string
  args: Record<string, string>
  status: 'queued' | 'running' | 'done' | 'failed'
  requestedBy: string
  requestedAt: string
  startedAt: string | null
  finishedAt: string | null
  output: unknown
  error: string | null
}

export interface AdminCommandsResponse {
  commands: AdminCommandSpec[]
  companies: { id: string; ticker: string; name: string }[]
  history: AdminCommandRow[]
}

async function adminFetch<T>(path: string, authHeaders: Record<string, string>, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...authHeaders },
  })
  const raw = await res.text()
  const body = raw ? JSON.parse(raw) : {}
  if (!res.ok) throw new ApiError(res.status, body)
  return body as T
}

/** GET /api/admin/commands: what can be run, plus recent history. */
export const fetchAdminCommands = (authHeaders: Record<string, string>) =>
  adminFetch<AdminCommandsResponse>('/api/admin/commands', authHeaders)

/** POST /api/admin/commands: queue one for the worker. */
export const queueAdminCommand = (authHeaders: Record<string, string>, command: string, args: Record<string, string>) =>
  adminFetch<{ command: AdminCommandRow }>('/api/admin/commands', authHeaders, {
    method: 'POST',
    body: JSON.stringify({ command, args }),
  })

// ---------------------------------------------------------------------------
// Database browser (Database tab)
// ---------------------------------------------------------------------------

export interface DbColumn { name: string; type: string; nullable: boolean; primaryKey: boolean }
export interface DbTable { name: string; rows: number; columns: DbColumn[] }
export type DbRow = Record<string, unknown>
export interface DbRowsPage {
  table: DbTable
  page: number
  pageSize: number
  total: number
  sort: string
  dir: 'asc' | 'desc'
  rows: DbRow[]
}

export const fetchDbTables = (h: Record<string, string>) =>
  adminFetch<{ tables: DbTable[] }>('/api/admin/db-tables', h)

export const fetchDbRows = (
  h: Record<string, string>,
  p: { table: string; page: number; pageSize: number; q: string; sort?: string; dir: 'asc' | 'desc' },
) => {
  const qs = new URLSearchParams({ table: p.table, page: String(p.page), pageSize: String(p.pageSize), dir: p.dir })
  if (p.q) qs.set('q', p.q)
  if (p.sort) qs.set('sort', p.sort)
  return adminFetch<DbRowsPage>(`/api/admin/db-rows?${qs}`, h)
}

export const fetchDbRow = (h: Record<string, string>, table: string, key: DbRow) =>
  adminFetch<{ row: DbRow }>(`/api/admin/db-row?${new URLSearchParams({ table, key: JSON.stringify(key) })}`, h)

export const deleteDbRow = (h: Record<string, string>, table: string, key: DbRow) =>
  adminFetch<{ deleted: number }>('/api/admin/db-delete', h, { method: 'POST', body: JSON.stringify({ table, key }) })

export const updateDbRow = (h: Record<string, string>, table: string, key: DbRow, values: Record<string, unknown>) =>
  adminFetch<{ row: DbRow }>('/api/admin/db-update', h, { method: 'POST', body: JSON.stringify({ table, key, values }) })

// ---------------------------------------------------------------------------
// Errors tab: trade steps and failures stored in trade_events
// ---------------------------------------------------------------------------

export interface TradeEventRow {
  id: number
  at: string
  level: 'info' | 'warn' | 'error'
  intentKey: string | null
  userId: string | null
  companyId: string | null
  step: string
  status: string
  code: string | null
  txHash: string | null
  message: string | null
}

export const fetchTradeEvents = (h: Record<string, string>, level: 'problems' | 'all') =>
  adminFetch<{ events: TradeEventRow[] }>(`/api/admin/errors?level=${level}`, h)

// ---------------------------------------------------------------------------
// Trades tab: every approved or Autopilot trade and what happened on Base
// ---------------------------------------------------------------------------

export interface AdminTradeRow {
  intentKey: string
  at: string
  userId: string
  planName: string
  bucketId: string
  companyId: string
  action: 'buy' | 'sell'
  state: string
  scenario: boolean
  usdcAmount: string | null
  tokenAmount: string | null
  amountOut: string | null
  price: number | null
  txHash: string | null
  steps: [string, string][]
  failure: { code: string; message: string } | null
}

export const fetchAdminTrades = (h: Record<string, string>) =>
  adminFetch<{ trades: AdminTradeRow[] }>('/api/admin/trades', h)
