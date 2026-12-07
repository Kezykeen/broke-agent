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

/**
 * Market data on Vercel — bootstrap|quotes|quote|history|metrics|filing|health
 */
export default async function handler(req: Req, res: Res) {
  const parts = req.query.path
  const suffix = Array.isArray(parts) ? parts.join('/') : parts ? String(parts) : ''
  const pathname = `/api/market/${suffix}`.replace(/\/+$/, '') || '/api/market'
  const host = String(req.headers.host ?? 'localhost')
  const proto = String(req.headers['x-forwarded-proto'] ?? 'https')
  const url = new URL(req.url ?? pathname, `${proto}://${host}`)

  const result = await handleAppApi(
    req.method ?? 'GET',
    pathname,
    url.searchParams,
  )
  res.setHeader('content-type', 'application/json')
  res.setHeader('cache-control', 'public, max-age=30')
  res.status(result.status).json(result.body)
}
