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
