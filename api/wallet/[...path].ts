import {
  apiPath,
  headerMap,
  sendError,
  sendJson,
  type VercelReq,
  type VercelRes,
} from '../_lib/respond.js'

/** Production wallet API — config + health for Base Account spend wiring. */
export default async function handler(req: VercelReq, res: VercelRes) {
  try {
    const pathname = apiPath(req, '/api/wallet')
    if (pathname === '/api/wallet/session') {
      const { handleWalletSession } = await import(
        '../../packages/server/src/walletSession.js'
      )
      const result = await handleWalletSession(req.method ?? 'GET', headerMap(req))
      sendJson(res, result.status, result.body, 'no-store', result.headers)
      return
    }
    const { handleWalletApi } = await import(
      '../../packages/server/src/wallet.js'
    )
    const result = await handleWalletApi(req.method ?? 'GET', pathname)
    sendJson(res, result.status, result.body)
  } catch (err) {
    sendError(res, err)
  }
}
