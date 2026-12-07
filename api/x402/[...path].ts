import { handleX402Api } from '../../packages/server/src/x402.ts'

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

function bodyText(req: Req): string {
  if (typeof req.body === 'string') return req.body
  if (req.body == null) return ''
  try {
    return JSON.stringify(req.body)
  } catch {
    return ''
  }
}

/** Production x402 API — status + paidFetch settlement with live market payloads. */
export default async function handler(req: Req, res: Res) {
  const parts = req.query.path
  const suffix = Array.isArray(parts) ? parts.join('/') : parts ? String(parts) : ''
  const pathname = `/api/x402/${suffix}`.replace(/\/+$/, '') || '/api/x402'
  const host = String(req.headers.host ?? 'localhost')
  const proto = String(req.headers['x-forwarded-proto'] ?? 'https')
  const url = new URL(req.url ?? pathname, `${proto}://${host}`)

  const result = await handleX402Api(
    req.method ?? 'GET',
    pathname,
    url.searchParams,
    bodyText(req),
  )
  res.setHeader('content-type', 'application/json')
  res.setHeader('cache-control', 'no-store')
  res.status(result.status).json(result.body)
}
