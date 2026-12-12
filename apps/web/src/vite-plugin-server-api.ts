import type { Connect, Plugin, PreviewServer, ViteDevServer } from 'vite'
import { handleAppApi } from '@broke-agent/server/http'

async function readBody(req: Connect.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function isAppApi(url: string): boolean {
  const path = (url.split('?')[0] ?? '').replace(/\/+$/, '') || '/'
  return (
    path === '/api/book' ||
    path.startsWith('/api/book/') ||
    path === '/api/market' ||
    path.startsWith('/api/market/') ||
    path === '/api/wallet' ||
    path.startsWith('/api/wallet/') ||
    path === '/api/x402' ||
    path.startsWith('/api/x402/') ||
    path === '/api/news' ||
    path.startsWith('/api/news/') ||
    path === '/api/research' ||
    path.startsWith('/api/research/') ||
    path === '/api/scores' ||
    path.startsWith('/api/scores/') ||
    path === '/api/admin' ||
    path.startsWith('/api/admin/') ||
    path === '/api/trades' ||
    path.startsWith('/api/trades/')
  )
}

function apiMiddleware(): Connect.NextHandleFunction {
  return (req, res, next) => {
    const url = req.url ?? ''
    if (!isAppApi(url)) {
      next()
      return
    }

    void (async () => {
      try {
        const parsed = new URL(url, 'http://localhost')
        const method = req.method ?? 'GET'
        const bodyText =
          method === 'POST' || method === 'PUT' || method === 'PATCH'
            ? await readBody(req)
            : undefined
        const result = await handleAppApi(
          method,
          parsed.pathname.replace(/\/+$/, '') || parsed.pathname,
          parsed.searchParams,
          bodyText,
          req.headers as Record<string, string | string[] | undefined>,
        )
        if (res.writableEnded) return
        res.statusCode = result.status
        res.setHeader('content-type', 'application/json')
        const apiPath = parsed.pathname.replace(/\/+$/, '') || '/'
        res.setHeader(
          'cache-control',
          apiPath.startsWith('/api/market') && apiPath !== '/api/market/health'
            ? 'public, max-age=30'
            : 'no-store',
        )
        if (result.headers) {
          for (const [key, value] of Object.entries(result.headers)) {
            res.setHeader(key, value)
          }
        }
        res.end(JSON.stringify(result.body))
      } catch (err) {
        if (res.writableEnded) return
        res.statusCode = 500
        res.setHeader('content-type', 'application/json')
        res.end(
          JSON.stringify({
            error: err instanceof Error ? err.message : 'server api crash',
          }),
        )
      }
    })()
  }
}

function mountApi(server: ViteDevServer | PreviewServer) {
  server.middlewares.use(apiMiddleware())
}

/**
 * Local /api/book|market|wallet|x402 via Vite — no separate deploy for `yarn dev`.
 * Production: Vercel serves the same handlers from /api/* serverless routes.
 */
export function serverApiPlugin(): Plugin {
  return {
    name: 'broke-agent-server-api',
    enforce: 'pre',
    configureServer(server) {
      mountApi(server)
    },
    configurePreviewServer(server) {
      mountApi(server)
    },
  }
}
