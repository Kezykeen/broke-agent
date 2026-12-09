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

/** Production x402 API — status + authenticated paidFetch settlement. */
export default async function handler(req: VercelReq, res: VercelRes) {
  try {
    const { handleX402Api } = await import('../../packages/server/src/x402.js')
    const pathname = apiPath(req, '/api/x402')
    const url = requestUrl(req, pathname)
    const result = await handleX402Api(
      req.method ?? 'GET',
      pathname,
      url.searchParams,
      bodyText(req),
      headerMap(req),
    )
    sendJson(res, result.status, result.body)
  } catch (err) {
    sendError(res, err)
  }
}
