import {
  apiPath,
  requestUrl,
  sendError,
  sendJson,
  type VercelReq,
  type VercelRes,
} from '../_lib/respond.js'

/**
 * Market data on Vercel — bootstrap|quotes|quote|series|history|metrics|filing|health
 * Imports marketdata only (does not load the DB client).
 */
export default async function handler(req: VercelReq, res: VercelRes) {
  try {
    const { handleMarketApi } = await import(
      '../../packages/marketdata/src/http.js'
    )
    const pathname = apiPath(req, '/api/market')
    const url = requestUrl(req, pathname)
    const result = await handleMarketApi(
      req.method ?? 'GET',
      pathname,
      url.searchParams,
    )
    sendJson(res, result.status, result.body, 'public, max-age=30')
  } catch (err) {
    sendError(res, err)
  }
}
