/** Shared Vercel serverless response helpers. */

export type VercelReq = {
  method?: string
  url?: string
  query: Record<string, string | string[] | undefined>
  headers: Record<string, string | string[] | undefined>
  body?: unknown
}

export type VercelRes = {
  setHeader: (k: string, v: string) => void
  status: (code: number) => { json: (body: unknown) => void; end: (body?: string) => void }
}

function requestOrigin(req: VercelReq): string {
  const host = String(req.headers.host ?? 'localhost')
  const proto = String(req.headers['x-forwarded-proto'] ?? 'https')
  return `${proto}://${host}`
}

/**
 * Resolve /api/<area>/… pathname for catch-all handlers.
 * Prefer req.url — on Vercel ESM, `query.path` from `[...path]` is often empty.
 */
export function apiPath(req: VercelReq, prefix: string): string {
  const rawUrl = req.url
  if (rawUrl) {
    try {
      const pathname = new URL(rawUrl, requestOrigin(req)).pathname.replace(
        /\/+$/,
        '',
      )
      if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
        return pathname || prefix
      }
    } catch {
      /* fall through to query */
    }
  }

  const parts = req.query.path ?? req.query['...path']
  const suffix = Array.isArray(parts)
    ? parts.join('/')
    : parts
      ? String(parts)
      : ''
  const joined = suffix ? `${prefix}/${suffix}` : prefix
  return joined.replace(/\/+$/, '') || prefix
}

export function requestUrl(req: VercelReq, pathname: string): URL {
  return new URL(req.url ?? pathname, requestOrigin(req))
}

export function headerMap(
  req: VercelReq,
): Record<string, string | string[] | undefined> {
  return req.headers ?? {}
}

export function bodyText(req: VercelReq): string | undefined {
  const method = req.method ?? 'GET'
  if (method !== 'POST' && method !== 'PUT' && method !== 'PATCH') {
    return undefined
  }
  if (typeof req.body === 'string') return req.body
  if (req.body == null) return '{}'
  try {
    return JSON.stringify(req.body)
  } catch {
    return '{}'
  }
}

export function sendJson(
  res: VercelRes,
  status: number,
  body: unknown,
  cache = 'no-store',
  headers?: Record<string, string>,
): void {
  res.setHeader('content-type', 'application/json')
  res.setHeader('cache-control', cache)
  if (headers) {
    for (const [key, value] of Object.entries(headers)) res.setHeader(key, value)
  }
  res.status(status).json(body)
}

export function sendError(res: VercelRes, err: unknown): void {
  const message = err instanceof Error ? err.message : 'internal server error'
  sendJson(res, 500, {
    error: message,
    code: 'FUNCTION_ERROR',
  })
}
