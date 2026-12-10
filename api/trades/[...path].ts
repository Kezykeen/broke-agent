import {
  apiPath,
  bodyText,
  headerMap,
  requestUrl,
  sendError,
  sendJson,
  type VercelReq,
  type VercelRes,
} from '../_lib/respond.js'

/** Trade execution — POST /api/trades/execute */
export default async function handler(req: VercelReq, res: VercelRes) {
  try {
    const { handleTradesApi } = await import(
      '../../packages/server/src/trades.js'
    )
    const pathname = apiPath(req, '/api/trades')
    const url = requestUrl(req, pathname)
    const result = await handleTradesApi(
      req.method ?? 'GET',
      pathname,
      url.searchParams,
      bodyText(req),
      headerMap(req),
    )
    if (!result) {
      sendJson(res, 404, { error: `unknown trades route ${pathname}` })
      return
    }
    sendJson(res, result.status, result.body)
  } catch (err) {
    sendError(res, err)
  }
}
