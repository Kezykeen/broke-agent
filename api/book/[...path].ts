import { handleAppApi } from '../../packages/server/src/http.ts'

type Req = {
  method?: string
  url?: string
  query: { path?: string | string[] }
  headers: Record<string, string | string[] | undefined>
  body?: unknown
}

type Res = {
  setHeader: (k: string, v: string) => void
  status: (code: number) => { json: (body: unknown) => void }
}

async function bodyTextOf(req: Req): Promise<string | undefined> {
  const method = req.method ?? 'GET'
  if (method !== 'POST' && method !== 'PUT' && method !== 'PATCH') {
    return undefined
  }
  if (typeof req.body === 'string') return req.body
  if (req.body == null) return '{}'
  return JSON.stringify(req.body)
}

/**
 * Durable book state on Vercel — /api/book/state
 */
export default async function handler(req: Req, res: Res) {
  const parts = req.query.path
  const suffix = Array.isArray(parts) ? parts.join('/') : parts ? String(parts) : ''
  const pathname = `/api/book/${suffix}`.replace(/\/+$/, '') || '/api/book'
  const host = String(req.headers.host ?? 'localhost')
  const proto = String(req.headers['x-forwarded-proto'] ?? 'https')
  const url = new URL(req.url ?? pathname, `${proto}://${host}`)
  const bodyText = await bodyTextOf(req)

  const result = await handleAppApi(
    req.method ?? 'GET',
    pathname,
    url.searchParams,
    bodyText,
  )
  res.setHeader('content-type', 'application/json')
  res.setHeader('cache-control', 'no-store')
  res.status(result.status).json(result.body)
}
