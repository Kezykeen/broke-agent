import {
  apiPath,
  sendError,
  sendJson,
  type VercelReq,
  type VercelRes,
} from '../_lib/respond.js'

/** Production wallet API — config + health for Base Account spend wiring. */
export default async function handler(req: VercelReq, res: VercelRes) {
  try {
    const { handleWalletApi } = await import(
      '../../packages/server/src/wallet.js'
    )
    const pathname = apiPath(req, '/api/wallet')
    const result = await handleWalletApi(req.method ?? 'GET', pathname)
    sendJson(res, result.status, result.body)
  } catch (err) {
    sendError(res, err)
  }
}
