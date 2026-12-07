import { handleWalletApi } from '../../packages/server/src/wallet.ts'

type Req = {
  method?: string
  url?: string
  query: { path?: string | string[] }
  headers: Record<string, string | string[] | undefined>
}

type Res = {
  setHeader: (k: string, v: string) => void
  status: (code: number) => { json: (body: unknown) => void }
}

/** Production wallet API on Vercel — config + health for Base Account spend wiring. */
export default async function handler(req: Req, res: Res) {
  const parts = req.query.path
  const suffix = Array.isArray(parts) ? parts.join('/') : parts ? String(parts) : ''
  const pathname = `/api/wallet/${suffix}`.replace(/\/+$/, '') || '/api/wallet'

  const result = await handleWalletApi(req.method ?? 'GET', pathname)
  res.setHeader('content-type', 'application/json')
  res.setHeader('cache-control', 'no-store')
  res.status(result.status).json(result.body)
}
