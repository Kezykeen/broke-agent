import type { AdminOverview } from '@broke-agent/server/types'
import { ApiError } from './apiClient'

export type { AdminOverview, JobSummary } from '@broke-agent/server/types'

/** GET /api/admin/overview: wallet-signed; the server checks the admin allowlist. */
export async function fetchAdminOverview(
  authHeaders: Record<string, string>,
): Promise<AdminOverview> {
  const res = await fetch('/api/admin/overview', {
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
  kind: 'company' | 'date' | 'choice'
  required: boolean
  choices?: { value: string; label: string }[]
  help: string
}

export interface AdminCommandSpec {
  id: string
  label: string
  group: 'Data' | 'News' | 'Decisions' | 'Testing'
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
